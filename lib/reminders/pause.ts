import { formatInTimeZone, fromZonedTime } from "date-fns-tz";

export interface PauseWindowLike {
  id?: string;
  startsAt: Date;
  endsAt: Date;
  resumedAt: Date | null;
}

/**
 * Effective exclusive upper bound of a half-open pause window `[startsAt, effectiveEnd)`.
 * Early resume sets `resumedAt` so alerts after resume can fire while alerts missed
 * before resume remain inside the window.
 */
export function effectivePauseEnd(window: PauseWindowLike): Date {
  if (!window.resumedAt) return window.endsAt;
  return window.resumedAt.getTime() < window.endsAt.getTime() ? window.resumedAt : window.endsAt;
}

/** True when `instant` falls inside any pause window `[startsAt, effectiveEnd)`. */
export function isInPauseWindow(instant: Date, windows: readonly PauseWindowLike[]): boolean {
  const t = instant.getTime();
  return windows.some((w) => {
    const start = w.startsAt.getTime();
    const end = effectivePauseEnd(w).getTime();
    return start < end && t >= start && t < end;
  });
}

/** Returns the active pause window at `now` (latest effective end if overlapping), or null. */
export function findActivePauseWindow<T extends PauseWindowLike>(windows: readonly T[], now: Date): T | null {
  const t = now.getTime();
  let match: T | null = null;
  for (const w of windows) {
    const start = w.startsAt.getTime();
    const end = effectivePauseEnd(w).getTime();
    if (start < end && t >= start && t < end) {
      if (!match || end > effectivePauseEnd(match).getTime()) match = w;
    }
  }
  return match;
}

/** Returns future unresumed pause windows sorted by start time. */
export function getUpcomingPauseWindows<T extends PauseWindowLike>(windows: readonly T[], now: Date): T[] {
  const t = now.getTime();
  return windows
    .filter((w) => w.startsAt.getTime() > t && effectivePauseEnd(w).getTime() > w.startsAt.getTime())
    .sort((a, b) => a.startsAt.getTime() - b.startsAt.getTime());
}

/**
 * Determine which open pause windows should be clamped when resuming/canceling at `now`.
 * - With `windowId`: targets only that specific open window (preserving all other windows).
 * - Without `windowId`: targets only windows currently active at `now` (`startsAt <= now < effectiveEnd`),
 *   preserving unrelated future windows.
 */
export function selectPauseWindowsToResume<T extends PauseWindowLike & { id: string }>(
  windows: readonly T[],
  now: Date,
  windowId?: string,
): { window: T; clampedEnd: Date }[] {
  const t = now.getTime();
  return windows
    .filter((w) => {
      if (w.resumedAt !== null || w.endsAt.getTime() <= t) return false;
      if (windowId !== undefined) return w.id === windowId;
      return w.startsAt.getTime() <= t && effectivePauseEnd(w).getTime() > t;
    })
    .map((w) => ({
      window: w,
      clampedEnd: w.startsAt.getTime() > t ? w.startsAt : now,
    }));
}

/** Validate a UTC pause range; returns an error message or null when valid. */
export function validatePauseRange(startsAt: Date, endsAt: Date): string | null {
  if (Number.isNaN(startsAt.getTime()) || Number.isNaN(endsAt.getTime())) {
    return "Enter valid start and end times";
  }
  if (endsAt.getTime() <= startsAt.getTime()) {
    return "End time must be after start time";
  }
  return null;
}

const LOCAL_DATETIME_RE = /^(\d{4}-\d{2}-\d{2}T\d{2}:\d{2})(?::\d{2})?$/;

/** Error thrown when a wall-clock local date/time is invalid or skipped by a spring DST transition. */
export class InvalidLocalDateTimeError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "InvalidLocalDateTimeError";
  }
}

/**
 * Convert a wall-clock `YYYY-MM-DDTHH:mm` value interpreted in `timezone` into a UTC Date.
 * Uses `date-fns-tz` so DST offsets are resolved for the target date, and rejects nonexistent
 * local times skipped by a spring DST jump (where round-tripping yields a different wall clock).
 */
export function parseLocalDateTimeInTimezone(value: string, timezone: string): Date {
  const match = LOCAL_DATETIME_RE.exec(value.trim());
  if (!match) {
    throw new InvalidLocalDateTimeError("Enter a valid date and time");
  }
  const normalized = match[1];
  const parsed = fromZonedTime(value.trim(), timezone);
  if (Number.isNaN(parsed.getTime())) {
    throw new InvalidLocalDateTimeError("Enter a valid date and time");
  }
  if (formatLocalDateTimeInput(parsed, timezone) !== normalized) {
    const display = normalized.replace("T", " ");
    throw new InvalidLocalDateTimeError(
      `${display} does not exist in ${timezone} due to a daylight saving time change. Choose a time before or after the jump.`,
    );
  }
  return parsed;
}

/** Format a UTC instant as `YYYY-MM-DDTHH:mm` in `timezone` for `<input type="datetime-local">`. */
export function formatLocalDateTimeInput(date: Date, timezone: string): string {
  return formatInTimeZone(date, timezone, "yyyy-MM-dd'T'HH:mm");
}
