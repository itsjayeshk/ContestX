import { describe, expect, it } from "vitest";
import { addDays, contestDayKeys, minutesIntoDay, monthGrid, parseJumpDate, shiftMonth, startOfWeek, weekdayOf } from "@/lib/calendar";

describe("calendar math", () => {
  it("builds a Monday-first 6-week month grid", () => {
    const g = monthGrid(2026, 10);
    expect(g).toHaveLength(42);
    expect(g[0].key).toBe("2026-09-28");
    expect(g.find((d) => d.key === "2026-10-01")?.weekday).toBe(3);
    expect(g.filter((d) => d.inMonth)).toHaveLength(31);
  });
  it("does date arithmetic across month/year and DST boundaries", () => {
    expect(addDays("2026-12-31", 1)).toBe("2027-01-01");
    expect(addDays("2026-11-01", 1)).toBe("2026-11-02");
    expect(startOfWeek("2026-10-25")).toBe("2026-10-19");
    expect(weekdayOf("2026-10-26")).toBe(0);
    expect(shiftMonth(2026, 1, -1)).toEqual({ y: 2025, m: 12 });
  });
  it("navigates leap and non-leap February in both directions", () => {
    expect(addDays("2028-02-28", 1)).toBe("2028-02-29");
    expect(addDays("2028-02-29", 1)).toBe("2028-03-01");
    expect(addDays("2028-03-01", -1)).toBe("2028-02-29");
    expect(addDays("2028-02-29", -1)).toBe("2028-02-28");
    expect(addDays("2027-02-28", 1)).toBe("2027-03-01");
    expect(addDays("2027-03-01", -1)).toBe("2027-02-28");
  });
  it("includes leap day exactly once only in leap-year February grids", () => {
    const leap = monthGrid(2028, 2);
    const ordinary = monthGrid(2027, 2);
    expect(leap.filter((day) => day.key === "2028-02-29")).toHaveLength(1);
    expect(ordinary.filter((day) => day.key === "2027-02-29")).toHaveLength(0);
    expect(leap.filter((day) => day.inMonth)).toHaveLength(29);
    expect(ordinary.filter((day) => day.inMonth)).toHaveLength(28);
  });
  it("validates jump dates as calendar keys rather than timestamps", () => {
    expect(parseJumpDate("2028-02-29")).toBe("2028-02-29");
    expect(parseJumpDate(" 2026-12-31 ")).toBe("2026-12-31");
    expect(parseJumpDate("2027-01-01")).toBe("2027-01-01");
    expect(parseJumpDate("0096-02-29")).toBe("0096-02-29");
    expect(addDays("0099-12-31", 1)).toBe("0100-01-01");
    for (const invalid of ["", "2027-02-29", "2028-02-30", "2028-04-31", "2028-13-01", "2028-01-00", "2028-1-1", "2028-02-29T00:00:00Z", "0000-01-01"]) {
      expect(parseJumpDate(invalid)).toBeNull();
    }
    // A round starts on December 31 UTC, but on January 1 in the calendar.
    const [local] = contestDayKeys("2026-12-31T20:00:00Z", "2026-12-31T21:00:00Z", "Asia/Kolkata");
    expect(parseJumpDate("2027-01-01")).toBe(local);
  });
  it("places times and multi-day contests in the viewer's timezone", () => {
    expect(minutesIntoDay("2026-10-26T14:35:00Z", "Asia/Kolkata")).toBe(20 * 60 + 5);
    expect(contestDayKeys("2026-10-29T14:30:00Z", "2026-10-29T16:30:00Z", "Asia/Kolkata")).toEqual(["2026-10-29"]);
    expect(contestDayKeys("2026-10-29T17:30:00Z", "2026-10-31T19:00:00Z", "Asia/Kolkata")).toEqual(["2026-10-29", "2026-10-30", "2026-10-31", "2026-11-01"]);
  });
});
