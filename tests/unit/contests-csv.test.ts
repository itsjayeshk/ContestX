import { describe, expect, it } from "vitest";
import { contestsToCsv } from "@/lib/contests-csv";
import { DEFAULT_FILTERS, filterContests } from "@/lib/filter-contests";
import type { ContestDTO } from "@/types/contest";

const HEADER = "Platform,Name,Start (UTC),End (UTC),URL\r\n";

const mk = (name: string, start = "2026-10-26T10:00:00.000Z", extra: Partial<ContestDTO> = {}): ContestDTO => ({
  id: name, platform: "CODEFORCES", name, url: "https://codeforces.com/contests/1", startTime: start,
  endTime: new Date(new Date(start).getTime() + 7200_000).toISOString(), durationSeconds: 7200,
  division: null, kind: null, cancelled: false, scheduleChangedAt: null, previousStartTime: null, isSample: false, lastFetchedAt: start, ...extra,
});

const row = (name: string) => `Codeforces,${name},2026-10-26T10:00:00.000Z,2026-10-26T12:00:00.000Z,https://codeforces.com/contests/1\r\n`;

describe("contestsToCsv", () => {
  it("writes platform, name, UTC start and end, and URL", () => {
    expect(contestsToCsv([mk("Round 1")])).toBe(HEADER + row("Round 1"));
    expect(contestsToCsv([mk("Round 1", "2026-10-26T15:30:00+05:30")])).toBe(HEADER + row("Round 1"));
  });
  it("writes only the header for an empty list", () => {
    expect(contestsToCsv([])).toBe(HEADER);
  });
  it.each([
    ["Div. 1, Div. 2", '"Div. 1, Div. 2"'],
    ['The "Final" Round', '"The ""Final"" Round"'],
    ["Round\n2", '"Round\n2"'],
    ["Round\r\n2", '"Round\r\n2"'],
  ])("quotes %j", (name, expected) => {
    expect(contestsToCsv([mk(name)])).toBe(HEADER + row(expected));
  });
  it.each([
    ["=1+1", "'=1+1"],
    ["+1", "'+1"],
    ["-1", "'-1"],
    ["@SUM(A1)", "'@SUM(A1)"],
    ["\t=1+1", "'\t=1+1"],
    ["\r=1+1", "\"'\r=1+1\""],
    ['=HYPERLINK("https://x","Win")', `"'=HYPERLINK(""https://x"",""Win"")"`],
    ["Round = 5", "Round = 5"],
  ])("keeps %j from running as a formula", (name, expected) => {
    expect(contestsToCsv([mk(name)])).toBe(HEADER + row(expected));
  });
  it("leaves out saved and reminder state", () => {
    const reminder = { active: true, reason: "on" as const, offsetsMinutes: [60], overridden: false, pendingCount: 1 };
    expect(contestsToCsv([mk("Round 1", undefined, { bookmarked: true, reminder })])).toBe(HEADER + row("Round 1"));
  });
  it("exports every filtered match in the chosen order, not just the first page", () => {
    const start = (i: number) => new Date(Date.UTC(2026, 9, 26, i)).toISOString();
    const list = [...Array.from({ length: 30 }, (_, i) => mk(`Round ${i}`, start(i))), mk("Weekly", start(1), { platform: "LEETCODE" })];
    const matches = filterContests(list, { ...DEFAULT_FILTERS, platforms: ["CODEFORCES"], sort: "latest" }, new Date("2026-10-25T10:00:00Z"), "UTC");
    const names = contestsToCsv(matches).trimEnd().split("\r\n").slice(1).map((line) => line.split(",")[1]);
    expect(names).toEqual(Array.from({ length: 30 }, (_, i) => `Round ${29 - i}`));
  });
});
