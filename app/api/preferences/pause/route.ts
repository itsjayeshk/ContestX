import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { HttpError, parseBody, requireUser, route } from "@/lib/http";
import { channelAvailability } from "@/lib/notify";
import { validatePauseRange } from "@/lib/reminders/pause";
import { reconcileReminders } from "@/lib/reminders/reconcile";
import { pauseRemindersSchema } from "@/lib/validation";

/** Schedule a new additive pause window without modifying preferences, bookmarks, or calendar feeds. */
export const POST = route(async (req) => {
  const user = await requireUser();
  const body = await parseBody(req, pauseRemindersSchema);
  const startsAt = new Date(body.startsAt);
  const endsAt = new Date(body.endsAt);
  const err = validatePauseRange(startsAt, endsAt);
  if (err) throw new HttpError(400, err);

  const now = new Date();
  if (endsAt.getTime() <= now.getTime()) {
    throw new HttpError(400, "Pause end time must be in the future");
  }

  const window = await prisma.reminderPauseWindow.create({
    data: { userId: user.id, startsAt, endsAt },
    select: { id: true, startsAt: true, endsAt: true, resumedAt: true },
  });

  const reconcile = await reconcileReminders(prisma, channelAvailability(), { now, userIds: [user.id] });
  const pending = await prisma.scheduledReminder.count({ where: { userId: user.id, status: "PENDING" } });
  return NextResponse.json({
    ok: true,
    window: {
      id: window.id,
      startsAt: window.startsAt.toISOString(),
      endsAt: window.endsAt.toISOString(),
      resumedAt: window.resumedAt?.toISOString() ?? null,
    },
    reconcile,
    pending,
  });
});

/**
 * Resume reminders early by setting `resumedAt` instead of deleting the pause row.
 * Active windows clamp to `[startsAt, now)` so alerts already missed before `now` stay
 * suppressed; future unstarted windows clamp to `[startsAt, startsAt)` (empty).
 */
export const DELETE = route(async () => {
  const user = await requireUser();
  const now = new Date();

  const openWindows = await prisma.reminderPauseWindow.findMany({
    where: { userId: user.id, resumedAt: null, endsAt: { gt: now } },
    select: { id: true, startsAt: true },
  });

  for (const w of openWindows) {
    const clampedEnd = w.startsAt.getTime() > now.getTime() ? w.startsAt : now;
    await prisma.reminderPauseWindow.update({
      where: { id: w.id },
      data: { resumedAt: clampedEnd },
    });
  }

  const reconcile = await reconcileReminders(prisma, channelAvailability(), { now, userIds: [user.id] });
  const pending = await prisma.scheduledReminder.count({ where: { userId: user.id, status: "PENDING" } });
  return NextResponse.json({ ok: true, resumedCount: openWindows.length, reconcile, pending });
});
