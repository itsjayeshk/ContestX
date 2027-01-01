import { describe, expect, it } from "vitest";
import { canonicalTimezoneId, comparisonTimezoneOptions, contestPhase, countdown, dayKey, formatDuration, formatNumericOffset, formatTime, isValidTimezone, listTimezones, loadComparisonTimezones, normalizeTimezoneIdentifier, parseComparisonTimezones, runtimeTimezoneId, saveComparisonTimezones, zoneOffsetMinutes } from "@/lib/time";
import { reminderMessage } from "@/lib/notify/templates";

describe("time helpers", () => {
  it("computes contest phase", () => {
    const s = "2026-10-26T14:35:00Z";
    const e = "2026-10-26T16:35:00Z";
    expect(contestPhase(s, e, new Date("2026-10-26T14:00:00Z"))).toBe("upcoming");
    expect(contestPhase(s, e, new Date("2026-10-26T15:00:00Z"))).toBe("ongoing");
    expect(contestPhase(s, e, new Date("2026-10-26T16:35:00Z"))).toBe("ended");
  });

  it("counts down and never goes negative", () => {
    const c = countdown("2026-10-27T01:01:01Z", new Date("2026-10-26T00:00:00Z"));
    expect(c).toMatchObject({ days: 1, hours: 1, minutes: 1, seconds: 1 });
    expect(countdown("2020-01-01T00:00:00Z").totalMs).toBe(0);
  });

  it("formats durations", () => {
    expect(formatDuration(5400)).toBe("1h 30m");
    expect(formatDuration(7200)).toBe("2h");
    expect(formatDuration(86400 * 10)).toBe("10d");
  });

  it("renders Asia/Kolkata correctly", () => {
    expect(formatTime("2026-10-26T14:35:00Z", "Asia/Kolkata")).toBe("20:05");
    expect(isValidTimezone("Asia/Kolkata")).toBe(true);
    expect(isValidTimezone("Mars/Base")).toBe(false);
  });

  it("handles a DST transition: same UTC instant, correct local wall time", () => {
    // US clocks fall back on 2026-11-01 at 02:00 local.
    expect(formatTime("2026-11-01T05:30:00Z", "America/New_York")).toBe("01:30"); // EDT
    expect(formatTime("2026-11-01T06:30:00Z", "America/New_York")).toBe("01:30"); // EST, an hour later
    expect(dayKey("2026-11-01T03:59:00Z", "America/New_York")).toBe("2026-10-31");
  });

  it("formats both sides of a spring DST transition using the offset at each instant", () => {
    const start = new Date("2026-03-08T06:30:00Z");
    const end = new Date("2026-03-08T07:30:00Z");
    expect(formatTime(start, "America/New_York")).toBe("01:30");
    expect(formatTime(end, "America/New_York")).toBe("03:30");
    expect(zoneOffsetMinutes("America/New_York", start)).toBe(-300);
    expect(zoneOffsetMinutes("America/New_York", end)).toBe(-240);
    expect(formatNumericOffset("America/New_York", start)).toBe("UTC-05:00");
    expect(formatNumericOffset("America/New_York", end)).toBe("UTC-04:00");
    expect(dayKey(start, "America/New_York")).toBe("2026-03-08");
    expect(dayKey(end, "America/New_York")).toBe("2026-03-08");
  });

  it("formats quarter-hour and half-hour zones", () => {
    const instant = "2026-10-26T00:00:00Z";
    expect(formatTime(instant, "Asia/Kolkata")).toBe("05:30");
    expect(formatTime(instant, "Asia/Kathmandu")).toBe("05:45");
    expect(zoneOffsetMinutes("Asia/Kolkata", new Date(instant))).toBe(330);
    expect(zoneOffsetMinutes("Asia/Kathmandu", new Date(instant))).toBe(345);
    expect(formatNumericOffset("Asia/Kolkata", new Date(instant))).toBe("UTC+05:30");
    expect(formatNumericOffset("Asia/Kathmandu", new Date(instant))).toBe("UTC+05:45");
  });

  it("shows an overnight contest's different local end date", () => {
    const start = "2026-10-26T17:30:00Z";
    const end = "2026-10-26T18:30:00Z";
    expect(formatTime(start, "Asia/Kolkata")).toBe("23:00");
    expect(formatTime(end, "Asia/Kolkata")).toBe("00:00");
    expect(dayKey(start, "Asia/Kolkata")).toBe("2026-10-26");
    expect(dayKey(end, "Asia/Kolkata")).toBe("2026-10-27");
    expect(dayKey(start, "America/Los_Angeles")).toBe("2026-10-26");
    expect(dayKey(end, "America/Los_Angeles")).toBe("2026-10-26");
  });

  it("deduplicates runtime timezone aliases for the viewer and saved choices", () => {
    expect(canonicalTimezoneId("Asia/Kolkata")).toBe(canonicalTimezoneId("Asia/Calcutta"));
    expect(canonicalTimezoneId("US/Eastern")).toBe(canonicalTimezoneId("America/New_York"));
    expect(parseComparisonTimezones(JSON.stringify(["Asia/Calcutta", "Asia/Kathmandu", "Asia/Kolkata"]), "Asia/Kolkata")).toEqual([canonicalTimezoneId("Asia/Kathmandu")]);
    expect(parseComparisonTimezones(JSON.stringify(["Asia/Kolkata"]), "Asia/Calcutta")).toEqual([]);
    expect(parseComparisonTimezones(JSON.stringify(["US/Eastern"]), "America/New_York")).toEqual([]);
  });

  it("normalizes additional links when resolvedOptions preserves the supplied identifier", () => {
    // Pass the identifiers returned by resolvedOptions in an engine that preserves aliases.
    expect(normalizeTimezoneIdentifier("Asia/Katmandu")).toBe(normalizeTimezoneIdentifier("Asia/Kathmandu"));
    expect(normalizeTimezoneIdentifier("Europe/Kiev")).toBe(normalizeTimezoneIdentifier("Europe/Kyiv"));
  });

  it("keeps the accepted old ID when an older ICU rejects its renamed target", () => {
    const oldRuntimeSupport = (timezone: string) => timezone === "Europe/Kiev";
    expect(runtimeTimezoneId("Europe/Kiev", oldRuntimeSupport)).toBe("Europe/Kiev");
    expect(isValidTimezone(canonicalTimezoneId("Europe/Kiev"))).toBe(true);
  });

  it("offers three unique choices without Intl.supportedValuesOf", () => {
    const fallback = listTimezones(null);
    expect(fallback).toContain("Asia/Kolkata");
    expect(fallback).toContain("Asia/Kathmandu");
    expect(fallback).toContain("America/St_Johns");
    expect(fallback).toContain("Pacific/Chatham");

    const options = comparisonTimezoneOptions("Asia/Kolkata", [], fallback);
    const firstThree = options.slice(0, 3);
    expect(firstThree).toHaveLength(3);
    expect(new Set(firstThree.map(canonicalTimezoneId)).size).toBe(3);
    expect(firstThree.every(isValidTimezone)).toBe(true);
  });

  it("validates and limits persisted comparison timezone choices", () => {
    const stored = JSON.stringify(["Asia/Kolkata", "Mars/Base", "Asia/Kathmandu", "Asia/Kathmandu", "Europe/London", "America/New_York"]);
    expect(parseComparisonTimezones(stored, "Asia/Kolkata", 3)).toEqual([canonicalTimezoneId("Asia/Kathmandu"), "Europe/London", "America/New_York"]);
    expect(parseComparisonTimezones("{", "Asia/Kolkata")).toEqual([]);
    expect(parseComparisonTimezones(JSON.stringify(["Asia/Kathmandu"]), "Asia/Kathmandu")).toEqual([]);
  });

  it("falls back to in-memory comparison choices when storage reads or writes throw", () => {
    const load = loadComparisonTimezones(() => { throw new Error("storage blocked"); }, "Asia/Kolkata");
    expect(load).toEqual([]);

    let attemptedWrite = "";
    const saved = saveComparisonTimezones((value) => {
      attemptedWrite = value;
      throw new Error("storage quota");
    }, ["Asia/Kathmandu"]);
    expect(saved).toBe(false);
    expect(attemptedWrite).toBe(JSON.stringify(["Asia/Kathmandu"]));
  });

  it("builds reminder copy that mentions a schedule change", () => {
    const m = reminderMessage({
      contestName: "Weekly Contest 474",
      platform: "LEETCODE",
      startTime: new Date("2026-11-01T02:30:00Z"),
      durationSeconds: 5400,
      url: "https://leetcode.com/contest/weekly-contest-474/",
      offsetMinutes: 60,
      timezone: "Asia/Kolkata",
      now: new Date("2026-11-01T01:30:00Z"),
      previousStartTime: new Date("2026-11-01T02:00:00Z"),
      appUrl: "http://localhost:3000",
    });
    expect(m.title).toBe("Weekly Contest 474 starts in 60m");
    expect(m.body).toContain("Schedule changed");
    expect(m.html).not.toContain("<script");
  });
});

import { zoneLabel } from "@/lib/time";
describe("zone labels", () => {
  it("are deterministic and DST-aware", () => {
    expect(zoneLabel("Asia/Kolkata")).toBe("IST");
    expect(zoneOffsetMinutes("America/New_York", new Date("2026-10-31T12:00:00Z"))).toBe(-240);
    expect(zoneLabel("America/New_York", new Date("2026-11-02T12:00:00Z"))).toBe("UTC-5");
    expect(zoneLabel("Asia/Kathmandu", new Date("2026-11-02T12:00:00Z"))).toBe("UTC+5:45");
  });
});
