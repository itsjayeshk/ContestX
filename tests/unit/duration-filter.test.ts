import { describe, expect, it } from "vitest";
import { readFilters, serializeFilters } from "@/lib/contest-filter-params";
import { DEFAULT_FILTERS, filterContests } from "@/lib/filter-contests";
import type { ContestDTO } from "@/types/contest";

const now = new Date("2026-10-25T10:00:00Z");
const contest = (id: string, durationSeconds: number, platform: ContestDTO["platform"] = "CODEFORCES"): ContestDTO => ({
  id, platform, name: "Weekly & practice", durationSeconds,
  url: "https://example.test", startTime: "2026-10-25T12:00:00Z",
  endTime: new Date(Date.parse("2026-10-25T12:00:00Z") + durationSeconds * 1000).toISOString(),
  division: null, kind: null, cancelled: false, scheduleChangedAt: null,
  previousStartTime: null, isSample: true, lastFetchedAt: now.toISOString(),
});

describe("maximum duration", () => {
  it.each([["1h", 3600], ["2h", 7200], ["3h", 10800]] as const)(
    "includes the %s boundary and excludes a second over", (duration, seconds) => {
      const list = [contest("under", seconds - 1), contest("equal", seconds), contest("over", seconds + 1)];
      expect(filterContests(list, { ...DEFAULT_FILTERS, duration }, now, "UTC").map(c => c.id)).toEqual(["under", "equal"]);
    },
  );

  it("combines duration with platform and search and resets to any", () => {
    const list = [contest("match", 3600), contest("long", 3601), contest("other", 1200, "CODECHEF")];
    const filters = { ...DEFAULT_FILTERS, duration: "1h" as const, platforms: ["CODEFORCES" as const], query: "Weekly & practice" };
    expect(filterContests(list, filters, now, "UTC").map(c => c.id)).toEqual(["match"]);
    expect(filterContests(list, DEFAULT_FILTERS, now, "UTC")).toHaveLength(3);
  });

  it("round-trips duration with platform and search in a copied URL", () => {
    const filters = { ...DEFAULT_FILTERS, duration: "1h" as const, platforms: ["CODEFORCES" as const, "CODECHEF" as const], query: "Weekly & practice" };
    const url = serializeFilters(filters, "grid");
    expect(url.get("duration")).toBe("1h");
    expect(url.get("view")).toBe("grid");
    expect(readFilters(new URLSearchParams(url.toString()))).toEqual({ ...filters, savedOnly: false });
  });

  it.each(["", "0", "60", "4h", "1H", "1h,2h"])("defaults invalid duration %s to any", (value) => {
    expect(readFilters(new URLSearchParams({ duration: value })).duration).toBe("any");
  });

  it("removes duration from the URL when reset", () => {
    expect(serializeFilters(DEFAULT_FILTERS, "list").has("duration")).toBe(false);
  });
});
