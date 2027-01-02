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

/**
 * Convert a wall-clock `YYYY-MM-DDTHH:mm` value interpreted in `timezone` into a UTC Date.
 * Uses `date-fns-tz` so DST offsets are resolved for the target date rather than today.
 */
export function parseLocalDateTimeInTimezone(value: string, timezone: string): Date {
  return fromZonedTime(value, timezone);
}

/** Format a UTC instant as `YYYY-MM-DDTHH:mm` in `timezone` for `<input type="datetime-local">`. */
export function formatLocalDateTimeInput(date: Date, timezone: string): string {
  return formatInTimeZone(date, timezone, "yyyy-MM-dd'T'HH:mm");
}
