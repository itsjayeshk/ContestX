import type { PrismaClient } from "@/generated/prisma/client";
import { selectPauseWindowsToResume } from "./pause";

export interface ResumePauseResult {
  resumedCount: number;
  updatedIds: string[];
  notFound: boolean;
}

/**
 * Clamp pause windows in the database without deleting rows:
 * - When `windowId` is provided, only that open window owned by `userId` is clamped.
 * - Otherwise, only windows active at `now` are clamped; future scheduled pauses stay open.
 */
export async function resumePauseWindows(
  db: Pick<PrismaClient, "reminderPauseWindow">,
  userId: string,
  now: Date,
  windowId?: string,
): Promise<ResumePauseResult> {
  const openWindows = await db.reminderPauseWindow.findMany({
    where: {
      userId,
      resumedAt: null,
      endsAt: { gt: now },
      ...(windowId !== undefined ? { id: windowId } : { startsAt: { lte: now } }),
    },
    select: { id: true, startsAt: true, endsAt: true, resumedAt: true },
  });

  const targets = selectPauseWindowsToResume(openWindows, now, windowId);
  if (windowId !== undefined && targets.length === 0) {
    return { resumedCount: 0, updatedIds: [], notFound: true };
  }

  const updatedIds: string[] = [];
  for (const { window, clampedEnd } of targets) {
    await db.reminderPauseWindow.update({
      where: { id: window.id },
      data: { resumedAt: clampedEnd },
    });
    updatedIds.push(window.id);
  }

  return { resumedCount: updatedIds.length, updatedIds, notFound: false };
}
