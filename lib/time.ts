import type { ContestPhase } from "@/types/contest";

export const DEFAULT_TIMEZONE = "Asia/Kolkata";

const FORMATTER_CACHE_LIMIT = 128;
const formatterCache = new Map<string, Intl.DateTimeFormat>();

function cachedFormatter(locale: string, options: Intl.DateTimeFormatOptions): Intl.DateTimeFormat {
  const key = JSON.stringify([locale, options]);
  const cached = formatterCache.get(key);
  if (cached) {
    formatterCache.delete(key);
    formatterCache.set(key, cached);
    return cached;
  }
  const formatter = new Intl.DateTimeFormat(locale, options);
  formatterCache.set(key, formatter);
  if (formatterCache.size > FORMATTER_CACHE_LIMIT) {
    const oldest = formatterCache.keys().next().value;
    if (oldest !== undefined) formatterCache.delete(oldest);
  }
  return formatter;
}

const TIMEZONE_LINKS: Record<string, string> = {
  "Asia/Calcutta": "Asia/Kolkata",
  "Asia/Katmandu": "Asia/Kathmandu",
  "Europe/Kiev": "Europe/Kyiv",
  "US/Eastern": "America/New_York",
  "US/Central": "America/Chicago",
  "US/Mountain": "America/Denver",
  "US/Pacific": "America/Los_Angeles",
  "US/Alaska": "America/Anchorage",
  "US/Hawaii": "Pacific/Honolulu",
  "US/Arizona": "America/Phoenix",
  "Canada/Eastern": "America/Toronto",
  "Canada/Pacific": "America/Vancouver",
  "Brazil/East": "America/Sao_Paulo",
  "Australia/NSW": "Australia/Sydney",
  NZ: "Pacific/Auckland",
  "Asia/Chongqing": "Asia/Shanghai",
  "Asia/Chungking": "Asia/Shanghai",
  "Asia/Saigon": "Asia/Ho_Chi_Minh",
  "Asia/Rangoon": "Asia/Yangon",
  "Etc/GMT": "UTC",
  "Etc/UTC": "UTC",
  GMT: "UTC",
  UCT: "UTC",
  "Etc/UCT": "UTC",
  "Etc/Universal": "UTC",
  Universal: "UTC",
  Zulu: "UTC",
  "Etc/Zulu": "UTC",
};

/** Normalize the known IANA links below when Intl preserves an input identifier. */
export function normalizeTimezoneIdentifier(identifier: string): string {
  return TIMEZONE_LINKS[identifier] ?? identifier;
}

/** Identity used only for equality checks, including known links. */
export function timezoneIdentity(tz: string): string {
  return normalizeTimezoneIdentifier(cachedFormatter("en-US", { timeZone: tz }).resolvedOptions().timeZone);
}

/** Return a runtime-supported ID, falling back to Intl's resolved ID for older ICU data. */
export function runtimeTimezoneId(resolved: string, isSupported: (timezone: string) => boolean = isValidTimezone): string {
  const normalized = normalizeTimezoneIdentifier(resolved);
  return isSupported(normalized) ? normalized : resolved;
}

/** Canonical runtime ID suitable for formatting and persistence. */
export function canonicalTimezoneId(tz: string): string {
  const resolved = cachedFormatter("en-US", { timeZone: tz }).resolvedOptions().timeZone;
  return runtimeTimezoneId(resolved);
}

export function isValidTimezone(tz: string): boolean {
  try {
    cachedFormatter("en-US", { timeZone: tz });
    return true;
  } catch {
    return false;
  }
}

const FALLBACK_TIMEZONES = [
  "UTC",
  "Asia/Kolkata",
  "Asia/Kathmandu",
  "Asia/Katmandu",
  "Asia/Dubai",
  "Asia/Tokyo",
  "Asia/Shanghai",
  "Asia/Singapore",
  "Europe/London",
  "Europe/Paris",
  "Europe/Kyiv",
  "Europe/Kiev",
  "America/New_York",
  "America/Chicago",
  "America/Denver",
  "America/Los_Angeles",
  "America/St_Johns",
  "America/Toronto",
  "America/Sao_Paulo",
  "Australia/Adelaide",
  "Australia/Sydney",
  "Pacific/Auckland",
  "Pacific/Chatham",
];

export function listTimezones(
  supportedValuesOf: ((key: string) => string[]) | null | undefined = (Intl as unknown as { supportedValuesOf?: (key: string) => string[] }).supportedValuesOf,
): string[] {
  const intl = Intl as unknown as { supportedValuesOf?: (k: string) => string[] };
  let zones: string[] | undefined;
  try {
    zones = supportedValuesOf?.call(intl, "timeZone");
  } catch {
    zones = undefined;
  }
  zones ??= FALLBACK_TIMEZONES;
  return zones.includes("UTC") ? zones : ["UTC", ...zones];
}

export function comparisonTimezoneOptions(viewerTimezone: string, selectedZones: string[], candidates = listTimezones()): string[] {
  const seen = new Set([timezoneIdentity(viewerTimezone), ...selectedZones.map(timezoneIdentity)]);
  const options: string[] = [];
  for (const candidate of candidates) {
    if (!isValidTimezone(candidate)) continue;
    const identity = timezoneIdentity(candidate);
    if (seen.has(identity)) continue;
    seen.add(identity);
    const timezone = canonicalTimezoneId(candidate);
    options.push(timezone);
  }
  return options;
}

/** Read saved comparison zones, ignoring stale, duplicate, and viewer-zone entries. */
export function parseComparisonTimezones(value: string | null, viewerTimezone: string, limit = 3): string[] {
  if (!value || limit <= 0) return [];
  try {
    const parsed: unknown = JSON.parse(value);
    if (!Array.isArray(parsed)) return [];
    const zones: string[] = [];
    const seen = new Set([timezoneIdentity(viewerTimezone)]);
    for (const zone of parsed) {
      if (typeof zone !== "string" || !isValidTimezone(zone)) continue;
      const identity = timezoneIdentity(zone);
      if (seen.has(identity)) continue;
      seen.add(identity);
      zones.push(canonicalTimezoneId(zone));
      if (zones.length >= limit) break;
    }
    return zones;
  } catch {
    return [];
  }
}

export function loadComparisonTimezones(readValue: () => string | null, viewerTimezone: string, limit = 3): string[] {
  try {
    return parseComparisonTimezones(readValue(), viewerTimezone, limit);
  } catch {
    return [];
  }
}

export function saveComparisonTimezones(writeValue: (value: string) => void, zones: string[]): boolean {
  try {
    writeValue(JSON.stringify(zones));
    return true;
  } catch {
    return false;
  }
}

export function contestPhase(start: Date | string, end: Date | string, now: Date = new Date()): ContestPhase {
  const s = new Date(start).getTime();
  const e = new Date(end).getTime();
  const n = now.getTime();
  if (n < s) return "upcoming";
  if (n < e) return "ongoing";
  return "ended";
}

export interface Countdown {
  totalMs: number;
  days: number;
  hours: number;
  minutes: number;
  seconds: number;
}

export function countdown(target: Date | string, now: Date = new Date()): Countdown {
  const totalMs = Math.max(0, new Date(target).getTime() - now.getTime());
  const totalSec = Math.floor(totalMs / 1000);
  return {
    totalMs,
    days: Math.floor(totalSec / 86400),
    hours: Math.floor((totalSec % 86400) / 3600),
    minutes: Math.floor((totalSec % 3600) / 60),
    seconds: totalSec % 60,
  };
}

export function formatDuration(seconds: number): string {
  const d = Math.floor(seconds / 86400);
  const h = Math.floor((seconds % 86400) / 3600);
  const m = Math.floor((seconds % 3600) / 60);
  if (d > 0) return h > 0 ? `${d}d ${h}h` : `${d}d`;
  if (h > 0) return m > 0 ? `${h}h ${m}m` : `${h}h`;
  return `${m}m`;
}

export function formatCountdownShort(target: Date | string, now: Date = new Date()): string {
  const c = countdown(target, now);
  if (c.totalMs <= 0) return "now";
  if (c.days > 0) return `in ${c.days}d ${c.hours}h`;
  if (c.hours > 0) return `in ${c.hours}h ${c.minutes}m`;
  if (c.minutes > 0) return `in ${c.minutes}m`;
  return `in ${c.seconds}s`;
}

export function formatDateTime(d: Date | string, tz: string, opts: Intl.DateTimeFormatOptions = {}): string {
  return cachedFormatter("en-IN", {
    timeZone: tz,
    weekday: "short",
    day: "numeric",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
    ...opts,
  }).format(new Date(d));
}

export function formatTime(d: Date | string, tz: string): string {
  return cachedFormatter("en-IN", { timeZone: tz, hour: "2-digit", minute: "2-digit", hour12: false }).format(new Date(d));
}

export function formatDayLong(d: Date | string, tz: string): string {
  return cachedFormatter("en-IN", { timeZone: tz, weekday: "long", day: "numeric", month: "long", year: "numeric" }).format(new Date(d));
}

/** Minutes the zone is ahead of UTC at a given instant (DST-aware). */
export function zoneOffsetMinutes(tz: string, at: Date = new Date()): number {
  return zoneOffsets(tz)(at);
}

/** zoneOffsetMinutes for many instants in one zone. Creating the formatter is the slow part, so it is kept. */
export function zoneOffsets(tz: string): (at: Date) => number {
  const format = cachedFormatter("en-US", {
    timeZone: tz, hourCycle: "h23", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", second: "2-digit",
  });
  return (at) => {
    const parts = format.formatToParts(at);
    const n = (t: string) => Number(parts.find((p) => p.type === t)?.value);
    const wall = Date.UTC(n("year"), n("month") - 1, n("day"), n("hour"), n("minute"), n("second"));
    return Math.round((wall - Math.floor(at.getTime() / 1000) * 1000) / 60_000);
  };
}

const NAMED_ZONES: Record<string, string> = { "Asia/Kolkata": "IST", "Asia/Calcutta": "IST", UTC: "UTC", "Etc/UTC": "UTC" };

/**
 * Short zone label such as "IST" or "UTC-4". Computed by hand rather than from Intl's
 * timeZoneName, because server and browser ICU data disagree on those names.
 */
export function zoneLabel(tz: string, at: Date = new Date()): string {
  if (NAMED_ZONES[tz]) return NAMED_ZONES[tz];
  const off = zoneOffsetMinutes(tz, at);
  const sign = off < 0 ? "-" : "+";
  const a = Math.abs(off);
  return `UTC${sign}${Math.floor(a / 60)}${a % 60 ? `:${String(a % 60).padStart(2, "0")}` : ""}`;
}

/** Numeric UTC offset for a timezone at a specific instant, including DST. */
export function formatNumericOffset(tz: string, at: Date = new Date()): string {
  const offset = zoneOffsetMinutes(tz, at);
  const sign = offset < 0 ? "-" : "+";
  const absolute = Math.abs(offset);
  return `UTC${sign}${String(Math.floor(absolute / 60)).padStart(2, "0")}:${String(absolute % 60).padStart(2, "0")}`;
}

/** Calendar-day key (YYYY-MM-DD) of an instant in a timezone. Handles DST because Intl does. */
export function dayKey(d: Date | string, tz: string): string {
  const parts = cachedFormatter("en-CA", { timeZone: tz, year: "numeric", month: "2-digit", day: "2-digit" }).formatToParts(new Date(d));
  const get = (t: string) => parts.find((p) => p.type === t)?.value ?? "";
  return `${get("year")}-${get("month")}-${get("day")}`;
}

export function formatOffset(minutes: number): string {
  if (minutes >= 1440 && minutes % 1440 === 0) return `${minutes / 1440}d`;
  if (minutes >= 60 && minutes % 60 === 0) return `${minutes / 60}h`;
  return `${minutes}m`;
}

export function relativeAgo(d: Date | string | null, now: Date = new Date()): string {
  if (!d) return "never";
  const diff = Math.round((now.getTime() - new Date(d).getTime()) / 1000);
  if (diff < 45) return "just now";
  if (diff < 3600) return `${Math.round(diff / 60)} min ago`;
  if (diff < 86400) return `${Math.round(diff / 3600)} h ago`;
  return `${Math.round(diff / 86400)} d ago`;
}

export function greeting(tz: string, now: Date = new Date()): string {
  const h = Number(cachedFormatter("en-US", { timeZone: tz, hour: "numeric", hour12: false }).format(now)) % 24;
  if (h < 5) return "Still up";
  if (h < 12) return "Good morning";
  if (h < 17) return "Good afternoon";
  return "Good evening";
}
