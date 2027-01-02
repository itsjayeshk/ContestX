import { describe, expect, it } from "vitest";
import { WEEKDAYS, emptyAvailability, fitsAvailability, openHours, parseAvailability, serializeAvailability, windowError, type Availability } from "@/lib/availability";

type Weekday = (typeof WEEKDAYS)[number];

/** hours("UTC", { Monday: ["18:00-22:00"], Sunday: "all day" }) */
const hours = (timezone: string, week: Partial<Record<Weekday, string[] | "all day">>): Availability => ({
  enabled: true,
  timezone,
  days: WEEKDAYS.map((name) => {
    const day = week[name] ?? [];
    return day === "all day"
      ? { allDay: true, windows: [] }
      : { allDay: false, windows: day.map((w) => ({ start: w.split("-")[0], end: w.split("-")[1] })) };
  }),
});
const everyDay = <T,>(value: T) => Object.fromEntries(WEEKDAYS.map((name) => [name, value])) as Record<Weekday, T>;
const fits = (start: string, end: string, a: Availability) => fitsAvailability({ startTime: start, endTime: end }, openHours(a));

/** Ranges in hours since Monday 00:00. */
const ranges = (a: Availability) => openHours(a).ranges.map((r) => r.map((ms) => ms / 3600_000));

describe("open hours", () => {
  it("puts the windows of a day in order and merges the ones that overlap or touch", () => {
    expect(ranges(hours("UTC", { Monday: ["19:00-21:00", "08:00-10:00", "18:00-20:00", "10:00-11:30", "08:30-09:00"] }))).toEqual([[8, 11.5], [18, 21]]);
  });

  it("runs overnight windows into the next day and Sunday night into Monday", () => {
    expect(ranges(hours("UTC", { Tuesday: ["22:00-02:00"] }))).toEqual([[46, 50]]);
    expect(ranges(hours("UTC", { Sunday: ["22:00-02:00"] }))).toEqual([[0, 2], [166, 168]]);
    expect(ranges(hours("UTC", { Sunday: ["22:00-02:00"], Monday: ["01:00-03:00"] }))).toEqual([[0, 3], [166, 168]]);
  });

  it("takes an end of 00:00 as midnight, also on Sunday", () => {
    expect(ranges(hours("UTC", { Monday: ["20:00-00:00"], Sunday: ["20:00-00:00"] }))).toEqual([[20, 24], [164, 168]]);
  });

  it("opens the whole day with all day, and nothing by default", () => {
    expect(ranges(hours("UTC", { Monday: "all day" }))).toEqual([[0, 24]]);
    expect(ranges(hours("UTC", everyDay("all day" as const)))).toEqual([[0, 168]]);
    expect(ranges(emptyAvailability("UTC"))).toEqual([]);
  });

  it("leaves out windows with an error and keeps the others", () => {
    expect(ranges(hours("UTC", { Monday: ["-10:00", "12:00-", "14:00-14:00", "18:00-20:00"] }))).toEqual([[18, 20]]);
  });
});

describe("window errors", () => {
  it.each([
    ["", "10:00", "start", "Enter a start time."],
    ["24:00", "10:00", "start", "Enter a start time."],
    ["10:00", "", "end", "Enter an end time."],
    ["10:00", "9:30", "end", "Enter an end time."],
    ["10:00", "10:00", "end", "Start and end are the same. For 24 hours, turn on All day."],
    ["00:00", "00:00", "end", "Start and end are the same. For 24 hours, turn on All day."],
  ])("names the field for %j to %j", (start, end, field, message) => {
    expect(windowError({ start, end })).toEqual({ field, message });
  });

  it("accepts daytime, overnight and midnight", () => {
    for (const [start, end] of [["09:00", "17:30"], ["22:00", "02:00"], ["18:00", "00:00"], ["00:00", "23:59"]]) expect(windowError({ start, end })).toBeNull();
  });
});

describe("fitsAvailability", () => {
  // 4 January 2027 is a Monday. India is five and a half hours ahead of UTC all year.
  const monday = hours("Asia/Kolkata", { Monday: ["18:00-20:00"] });

  it("needs the whole round inside, edges included", () => {
    expect(fits("2027-01-04T12:30:00Z", "2027-01-04T14:30:00Z", monday)).toBe(true); // 18:00 to 20:00
    expect(fits("2027-01-04T13:00:00Z", "2027-01-04T14:00:00Z", monday)).toBe(true);
    expect(fits("2027-01-04T12:29:59Z", "2027-01-04T14:30:00Z", monday)).toBe(false);
    expect(fits("2027-01-04T12:30:00Z", "2027-01-04T14:30:01Z", monday)).toBe(false);
    expect(fits("2027-01-04T10:00:00Z", "2027-01-04T18:00:00Z", monday)).toBe(false); // around the window
    expect(fits("2027-01-05T12:30:00Z", "2027-01-05T14:30:00Z", monday)).toBe(false); // Tuesday
  });

  it("goes by the timezone of the hours", () => {
    expect(fits("2027-01-04T18:00:00Z", "2027-01-04T20:00:00Z", monday)).toBe(false);
    expect(fits("2027-01-04T18:00:00Z", "2027-01-04T20:00:00Z", { ...monday, timezone: "UTC" })).toBe(true);
  });

  it("fits a round that ends exactly at midnight", () => {
    const evenings = hours("Asia/Kolkata", { Monday: ["20:00-00:00"], Sunday: ["20:00-00:00"] });
    expect(fits("2027-01-04T16:30:00Z", "2027-01-04T18:30:00Z", evenings)).toBe(true); // Monday 22:00 to 00:00
    expect(fits("2027-01-04T16:30:00Z", "2027-01-04T18:30:01Z", evenings)).toBe(false); // one second of Tuesday
    expect(fits("2027-01-03T16:30:00Z", "2027-01-03T18:30:00Z", evenings)).toBe(true); // Sunday, up to the end of the week
    expect(fits("2027-01-04T16:30:00Z", "2027-01-04T18:30:00Z", hours("Asia/Kolkata", { Monday: "all day" }))).toBe(true);
  });

  it("crosses windows that overlap or touch, but no gap", () => {
    const round = ["2027-01-04T18:00:00Z", "2027-01-04T22:00:00Z"] as const;
    expect(fits(...round, hours("UTC", { Monday: ["17:00-20:30", "20:00-23:00"] }))).toBe(true);
    expect(fits(...round, hours("UTC", { Monday: ["18:00-20:00", "20:00-22:00"] }))).toBe(true);
    expect(fits(...round, hours("UTC", { Monday: ["18:00-20:00", "20:01-22:00"] }))).toBe(false);
  });

  it("follows Sunday night into Monday", () => {
    const round = ["2027-01-03T23:00:00Z", "2027-01-04T01:00:00Z"] as const;
    expect(fits(...round, hours("UTC", { Sunday: ["22:00-01:00"] }))).toBe(true);
    expect(fits(...round, hours("UTC", { Sunday: ["22:00-00:59"] }))).toBe(false);
    expect(fits(...round, hours("UTC", { Sunday: "all day", Monday: ["00:00-01:00"] }))).toBe(true);
    expect(fits(...round, hours("UTC", { Sunday: "all day" }))).toBe(false);
  });

  it("fits a round of several days only into days that are open all along", () => {
    const round = ["2027-01-04T00:00:00Z", "2027-01-14T00:00:00Z"] as const;
    expect(fits(...round, hours("UTC", everyDay("all day" as const)))).toBe(true);
    expect(fits(...round, hours("UTC", { ...everyDay("all day" as const), Thursday: ["00:00-23:59"] }))).toBe(false);
  });

  it("never fits without hours", () => {
    expect(fits("2027-01-04T12:30:00Z", "2027-01-04T14:30:00Z", emptyAvailability("UTC"))).toBe(false);
  });
});

describe("clock changes", () => {
  const newYork = (week: Partial<Record<Weekday, string[]>>) => hours("America/New_York", week);

  it("does not need an hour that is skipped", () => {
    // New York, 14 March 2027: 02:00 becomes 03:00 at 07:00 UTC.
    const round = ["2027-03-14T06:30:00Z", "2027-03-14T08:00:00Z"] as const; // 01:30 to 04:00
    expect(fits(...round, newYork({ Sunday: ["01:00-02:00", "03:00-04:00"] }))).toBe(true);
    expect(fits(...round, newYork({ Sunday: ["01:00-02:00"] }))).toBe(false);
    expect(fits(...round, newYork({ Sunday: ["02:00-04:00"] }))).toBe(false);
    // One hour long on the clock, but it takes no time at all.
    expect(fits("2027-03-14T07:00:00Z", "2027-03-14T07:01:00Z", newYork({ Sunday: ["02:00-03:00"] }))).toBe(false);
  });

  it("counts an hour that is repeated both times", () => {
    // New York, 7 November 2027: 02:00 becomes 01:00 at 06:00 UTC, so 01:00 to 02:00 comes twice.
    const twice = ["2027-11-07T05:00:00Z", "2027-11-07T07:00:00Z"] as const;
    expect(fits(...twice, newYork({ Sunday: ["01:00-02:00"] }))).toBe(true);
    expect(fits(...twice, newYork({ Sunday: ["01:00-01:30"] }))).toBe(false);
    expect(fits("2027-11-07T06:00:00Z", "2027-11-07T06:30:00Z", newYork({ Sunday: ["01:00-01:30"] }))).toBe(true); // second time
    expect(fits("2027-11-07T05:00:00Z", "2027-11-07T07:01:00Z", newYork({ Sunday: ["01:00-02:00"] }))).toBe(false);
  });

  it("handles Lord Howe's 30-minute transition in both directions", () => {
    const island = (...windows: string[]) => hours("Australia/Lord_Howe", { Sunday: windows });
    // 3 October 2027: 02:00 becomes 02:30 at 15:30 UTC the day before.
    const skipped = ["2027-10-02T15:00:00Z", "2027-10-02T16:00:00Z"] as const; // 01:30 to 03:00
    expect(fits(...skipped, island("01:30-02:00", "02:30-03:00"))).toBe(true);
    expect(fits(...skipped, island("01:30-02:00", "02:31-03:00"))).toBe(false);
    // 4 April 2027: 02:00 becomes 01:30 at 15:00 UTC the day before.
    const repeated = ["2027-04-03T14:30:00Z", "2027-04-03T15:30:00Z"] as const; // 01:30 to 02:00, twice
    expect(fits(...repeated, island("01:30-02:00"))).toBe(true);
    expect(fits(...repeated, island("01:30-01:59"))).toBe(false);
    expect(fits("2027-04-03T14:30:00Z", "2027-04-03T15:31:00Z", island("01:30-02:00"))).toBe(false);
  });

  it("agrees with a check of every single minute", () => {
    let seed = 46;
    const random = (n: number) => (seed = (seed * 48_271) % 2_147_483_647) % n;
    const clocks = [
      ["America/New_York", "2027-03-14T07:00:00Z"],
      ["America/New_York", "2027-11-07T06:00:00Z"],
      ["Australia/Lord_Howe", "2027-04-03T15:00:00Z"],
      ["Australia/Lord_Howe", "2027-10-02T15:30:00Z"],
      ["Asia/Kolkata", "2027-01-03T18:30:00Z"],
    ].map(([timezone, change]) => ({
      timezone,
      change: Date.parse(change),
      format: new Intl.DateTimeFormat("en-US", { timeZone: timezone, weekday: "long", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }),
    }));
    const halfHour = () => `${String(random(24)).padStart(2, "0")}:${random(2) ? "30" : "00"}`;
    let fitting = 0;
    for (let i = 0; i < 500; i++) {
      const { timezone, change, format } = clocks[random(clocks.length)];
      const day = () => Array.from({ length: random(4) }, () => `${halfHour()}-${halfHour()}`);
      const a = hours(timezone, { Saturday: day(), Sunday: day(), Monday: day() });
      const start = change + (random(33) - 24) * 15 * 60_000;
      const end = start + (1 + random(16)) * 15 * 60_000;

      // Looks up what the clock shows in the windows as they were entered.
      const open = (at: number) => {
        const shown = Object.fromEntries(format.formatToParts(at).map((p) => [p.type, p.value]));
        const today = WEEKDAYS.indexOf(shown.weekday as Weekday);
        const time = `${shown.hour}:${shown.minute}`;
        return a.days[today].windows.some((w) => w.start <= time && (time < w.end || w.end < w.start)) || a.days[(today + 6) % 7].windows.some((w) => w.end < w.start && time < w.end);
      };
      let expected = true;
      for (let at = start; at < end && expected; at += 60_000) expected = open(at);

      const round = { startTime: new Date(start).toISOString(), endTime: new Date(end).toISOString() };
      expect(fitsAvailability(round, openHours(a)), JSON.stringify({ round, a })).toBe(expected);
      if (expected) fitting++;
    }
    expect(fitting).toBeGreaterThan(50);
  });
});

describe("saved availability", () => {
  const saved = hours("Australia/Lord_Howe", { Monday: ["18:00-20:00", "22:00-02:00"], Saturday: "all day" });
  const json = serializeAvailability(saved);

  it("comes back as it was saved, without windows that have an error", () => {
    expect(parseAvailability(json)).toEqual(saved);
    expect(parseAvailability(serializeAvailability(hours("UTC", { Monday: ["18:00-20:00", "-10:00", "12:00-12:00"] })))).toEqual(hours("UTC", { Monday: ["18:00-20:00"] }));
    expect(parseAvailability(serializeAvailability(emptyAvailability("UTC")))).toEqual(emptyAvailability("UTC"));
  });

  it("is ignored when it is missing, broken, from another version or in an unknown timezone", () => {
    const changed = (patch: object) => JSON.stringify({ ...JSON.parse(json), ...patch });
    const withWindow = (window: unknown) => changed({ days: [{ allDay: false, windows: [window] }, ...saved.days.slice(1)] });
    for (const text of [
      null, "", "{", "null", "[]", "1",
      changed({ version: 2 }), changed({ version: undefined }),
      changed({ timezone: "Mars/Base" }), changed({ timezone: null }),
      changed({ days: saved.days.slice(1) }), changed({ days: "holiday" }), changed({ days: Array(7).fill(null) }), changed({ days: Array(7).fill({ allDay: true }) }),
      withWindow(null), withWindow({ start: "18:00" }), withWindow({ start: 18, end: 20 }), withWindow({ start: "18:00", end: "25:00" }), withWindow({ start: "18:00", end: "18:00" }),
    ]) expect(parseAvailability(text), String(text)).toBeNull();
  });

  it("is off unless it was switched on", () => {
    expect(parseAvailability(JSON.stringify({ ...JSON.parse(json), enabled: "yes" }))).toEqual({ ...saved, enabled: false });
  });
});
