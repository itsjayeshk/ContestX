import { describe, expect, it } from "vitest";
import { DEFAULT_FILTERS, filterContests, nextContest, pickFeatured } from "@/lib/filter-contests";
import type { ContestDTO } from "@/types/contest";

const mk = (id: string, platform: ContestDTO["platform"], start: string, hours = 2, extra: Partial<ContestDTO> = {}): ContestDTO => ({
  id, platform, name: `Contest ${id}`, url: "https://x", startTime: start,
  endTime: new Date(new Date(start).getTime() + hours * 3600_000).toISOString(), durationSeconds: hours * 3600,
  division: null, kind: null, cancelled: false, scheduleChangedAt: null, previousStartTime: null, isSample: false, lastFetchedAt: start, ...extra,
});

const now = new Date("2026-10-25T10:00:00Z"); // 15:30 IST
const list = [
  mk("past", "CODEFORCES", "2026-10-20T10:00:00Z"),
  mk("live", "CODECHEF", "2026-10-25T09:00:00Z"),
  mk("tonight", "LEETCODE", "2026-10-25T16:00:00Z"), // 21:30 IST, today
  mk("after-midnight-ist", "CODEFORCES", "2026-10-25T19:00:00Z"), // 00:30 IST next day
  mk("in10d", "CODECHEF", "2026-11-04T10:00:00Z"),
  mk("cancelled", "LEETCODE", "2026-10-26T10:00:00Z", 2, { cancelled: true }),
];

describe("filterContests", () => {
  it("defaults to upcoming and ongoing, soonest first", () => {
    expect(filterContests(list, DEFAULT_FILTERS, now, "Asia/Kolkata").map((c) => c.id)).toEqual(["live", "tonight", "after-midnight-ist", "cancelled", "in10d"]);
  });
  it.each([
    ["soonest", ["atcoder-first", "cf-early", "leetcode", "cf-late"]],
    ["latest", ["cf-late", "leetcode", "cf-early", "atcoder-first"]],
    ["platform", ["leetcode", "cf-early", "cf-late", "atcoder-first"]],
  ] as const)("sorts upcoming contests by %s without mutating the input", (sort, expected) => {
    // Deliberately neither chronological nor in PLATFORMS order (which is not alphabetical).
    const rounds = [
      mk("cf-late", "CODEFORCES", "2026-10-26T18:00:00Z"),
      mk("leetcode", "LEETCODE", "2026-10-26T14:00:00Z"),
      mk("atcoder-first", "ATCODER", "2026-10-26T10:00:00Z"),
      mk("cf-early", "CODEFORCES", "2026-10-26T12:00:00Z"),
    ];
    const original = structuredClone(rounds);

    expect(filterContests(rounds, { ...DEFAULT_FILTERS, sort }, now, "UTC").map((c) => c.id)).toEqual(expected);
    expect(rounds).toEqual(original);
  });
  it("'today' respects the viewer's timezone", () => {
    const f = { ...DEFAULT_FILTERS, range: "today" as const };
    expect(filterContests(list, f, now, "Asia/Kolkata").map((c) => c.id)).toEqual(["live", "tonight"]);
    expect(filterContests(list, f, now, "UTC").map((c) => c.id)).toEqual(["live", "tonight", "after-midnight-ist"]);
  });
  it("filters by platform, range, search and phase", () => {
    expect(filterContests(list, { ...DEFAULT_FILTERS, platforms: ["CODECHEF"] }, now, "UTC").map((c) => c.id)).toEqual(["live", "in10d"]);
    expect(filterContests(list, { ...DEFAULT_FILTERS, range: "7d" }, now, "UTC").map((c) => c.id)).not.toContain("in10d");
    expect(filterContests(list, { ...DEFAULT_FILTERS, query: "TONIGHT" }, now, "UTC").map((c) => c.id)).toEqual(["tonight"]);
    expect(filterContests(list, { ...DEFAULT_FILTERS, phases: ["ended"] }, now, "UTC").map((c) => c.id)).toEqual(["past"]);
  });
  it("matches platform names in search only for selected platforms", () => {
    const round = mk("abc", "ATCODER", "2026-10-25T16:00:00Z");
    const filters = { ...DEFAULT_FILTERS, query: "  AtCoder  " };
    expect(filterContests([...list, round], filters, now, "UTC")).toEqual([round]);
    expect(filterContests([round], { ...filters, platforms: ["CODECHEF"] }, now, "UTC")).toEqual([]);
  });
  it("finds the next non-cancelled contest", () => {
    expect(nextContest(list, now)?.id).toBe("tonight");
    expect(nextContest(list, now, ["CODECHEF"])?.id).toBe("in10d");
    expect(nextContest([], now)).toBeNull();
  });
});

describe("pickFeatured", () => {
  it("features the live contest ending soonest, ignoring cancelled rounds", () => {
    const rounds = [
      mk("long", "CODECHEF", "2026-10-25T08:00:00Z", 5),
      mk("cancelled", "ATCODER", "2026-10-25T08:15:00Z", 2, { cancelled: true }),
      mk("short", "CODEFORCES", "2026-10-25T09:00:00Z"),
    ];
    expect(pickFeatured(rounds, now)?.id).toBe("short");
  });

  it("falls back to the next scheduled round when none are live", () => {
    expect(pickFeatured(list.filter((c) => c.id !== "live"), now)?.id).toBe("tonight");
  });

  it("returns null for an empty schedule", () => {
    expect(pickFeatured([], now)).toBeNull();
  });
});
