import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { HttpError, parseBody, requireUser, route } from "@/lib/http";
import { channelAvailability } from "@/lib/notify";
import { validatePauseRange } from "@/lib/reminders/pause";
import { resumePauseWindows } from "@/lib/reminders/pause-service";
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
 * - With `?id=<windowId>`: clamps only that specific open pause window (preserving all others).
 * - Without `?id`: clamps only currently active windows `[startsAt, now)` so alerts already
 *   missed before `now` stay suppressed while unrelated future scheduled pauses stay untouched.
 */
export const DELETE = route(async (req) => {
  const user = await requireUser();
  const now = new Date();
  const rawId = new URL(req.url).searchParams.get("id");
  const windowId = rawId === null ? undefined : rawId.trim();
  if (windowId !== undefined && (!windowId || windowId.length > 100)) {
    throw new HttpError(400, "Invalid pause window id");
  }

  const result = await resumePauseWindows(prisma, user.id, now, windowId);
  if (result.notFound) {
    throw new HttpError(404, "Pause window not found");
  }

  const reconcile = await reconcileReminders(prisma, channelAvailability(), { now, userIds: [user.id] });
  const pending = await prisma.scheduledReminder.count({ where: { userId: user.id, status: "PENDING" } });
  return NextResponse.json({
    ok: true,
    resumedCount: result.resumedCount,
    updatedIds: result.updatedIds,
    reconcile,
    pending,
  });
});
