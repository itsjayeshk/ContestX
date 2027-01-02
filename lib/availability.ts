import { isValidTimezone, zoneOffsets } from "@/lib/time";
import type { ContestDTO } from "@/types/contest";

export const WEEKDAYS = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"] as const;

/** Local times as "HH:MM". An end before the start is on the next day, and an end of 00:00 is midnight. */
export interface AvailabilityWindow {
  start: string;
  end: string;
}

export interface AvailabilityDay {
  allDay: boolean;
  windows: AvailabilityWindow[];
}

export interface Availability {
  enabled: boolean;
  timezone: string;
  /** One entry per weekday, Monday first. */
  days: AvailabilityDay[];
}

/** An availability prepared for checking many rounds. */
export interface OpenHours {
  /** Open [from, to) ranges in milliseconds since Monday 00:00, sorted and without overlaps. */
  ranges: [from: number, to: number][];
  offsetAt: (at: Date) => number;
}

/** Version of the saved format. */
const VERSION = 1;
const MINUTE = 60_000;
const DAY = 86_400_000;
const WEEK = 7 * DAY;
const CLOCK_TIME = /^([01]\d|2[0-3]):[0-5]\d$/;
const FROM_MIDNIGHT_TO_MIDNIGHT: AvailabilityWindow = { start: "00:00", end: "00:00" };

export function emptyAvailability(timezone: string): Availability {
  return { enabled: false, timezone, days: WEEKDAYS.map(() => ({ allDay: false, windows: [] })) };
}

/** What has to be corrected in a window and in which field, or null when it can be used. */
export function windowError({ start, end }: AvailabilityWindow): { field: keyof AvailabilityWindow; message: string } | null {
  if (!CLOCK_TIME.test(start)) return { field: "start", message: "Enter a start time." };
  if (!CLOCK_TIME.test(end)) return { field: "end", message: "Enter an end time." };
  // The same time twice could mean no time at all or 24 hours.
  if (start === end) return { field: "end", message: "Start and end are the same. For 24 hours, turn on All day." };
  return null;
}

/** The text to save. Windows with an error are left out, they can never be used. */
export function serializeAvailability({ enabled, timezone, days }: Availability): string {
  const usable = days.map(({ allDay, windows }) => ({ allDay, windows: windows.filter((w) => !windowError(w)) }));
  return JSON.stringify({ version: VERSION, enabled, timezone, days: usable });
}

/** Reads a saved availability. Null for anything else: nothing saved, broken data, another version or an unknown timezone. */
export function parseAvailability(json: string | null): Availability | null {
  try {
    const { version, enabled, timezone, days } = JSON.parse(json ?? "") as Availability & { version: number };
    if (version !== VERSION || !isValidTimezone(String(timezone)) || days.length !== WEEKDAYS.length) return null;
    const saved: Availability = {
      enabled: enabled === true,
      timezone: String(timezone),
      days: days.map(({ allDay, windows }) => ({
        allDay: allDay === true,
        windows: windows.map(({ start, end }) => ({ start: String(start), end: String(end) })),
      })),
    };
    return saved.days.some((d) => d.windows.some((w) => windowError(w))) ? null : saved;
  } catch {
    return null;
  }
}

const sinceMidnight = (time: string) => (Number(time.slice(0, 2)) * 60 + Number(time.slice(3))) * MINUTE;

/** Puts all usable windows on one line from Monday to Sunday and merges the ones that overlap or touch. */
export function openHours({ timezone, days }: Availability): OpenHours {
  const open: OpenHours["ranges"] = [];
  days.forEach(({ allDay, windows }, day) => {
    for (const { start, end } of allDay ? [FROM_MIDNIGHT_TO_MIDNIGHT] : windows.filter((w) => !windowError(w))) {
      const from = day * DAY + sinceMidnight(start);
      const to = day * DAY + sinceMidnight(end) + (end <= start ? DAY : 0);
      open.push([from, Math.min(to, WEEK)]);
      // Sunday night continues on Monday.
      if (to > WEEK) open.push([0, to - WEEK]);
    }
  });
  const ranges: OpenHours["ranges"] = [];
  for (const [from, to] of open.sort((a, b) => a[0] - b[0])) {
    const last = ranges.at(-1);
    if (last && from <= last[1]) last[1] = Math.max(last[1], to);
    else ranges.push([from, to]);
  }
  return { ranges, offsetAt: zoneOffsets(timezone) };
}

/** The first moment with another UTC offset than `from` has. At `to` it has already changed. */
function clockChange(offsetAt: OpenHours["offsetAt"], from: number, to: number): number {
  const before = offsetAt(new Date(from));
  while (to - from > 1) {
    const middle = Math.floor((from + to) / 2);
    if (offsetAt(new Date(middle)) === before) from = middle;
    else to = middle;
  }
  return to;
}

/**
 * Is the local clock inside the open hours during the whole round? The walk goes from range to range and only
 * turns UTC into local time, never back, so no clock change is ambiguous: a skipped hour never comes up, a
 * repeated one comes up twice.
 */
export function fitsAvailability(round: Pick<ContestDTO, "startTime" | "endTime">, { ranges, offsetAt }: OpenHours): boolean {
  const end = Date.parse(round.endTime);
  let at = Date.parse(round.startTime);
  do {
    const offset = offsetAt(new Date(at));
    // 1 January 1970 was a Thursday, three days after Monday.
    const inWeek = (at + offset * MINUTE + 3 * DAY) % WEEK;
    const range = ranges.find(([from, to]) => from <= inWeek && inWeek < to);
    if (!range) return false;
    const next = Math.min(end, at + range[1] - inWeek);
    at = offsetAt(new Date(next)) === offset ? next : clockChange(offsetAt, at, next);
  } while (at < end);
  return true;
}
