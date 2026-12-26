import { expect, it } from "vitest";
import { extra } from "../../android/app/src/main/assets/extra.js";
const now = Date.parse("2026-12-25T00:00Z");
it("normalizes Japanese local times and escaped titles", () => {
  const page = '<div id="contest-table-upcoming"><table><tr><td><time>2026-12-26 15:00:00+0900</time></td><td><a href="/contests/abc">ABC &amp; DEF</a></td><td>02:00</td></tr></table>';
  const r = extra("ATCODER", page, now);
  expect(r.rows[0].name).toBe("ABC & DEF");
  expect(r.rows[0].endTime).toEqual("2026-12-26T08:00:00.000Z");
});
it("derives ongoing Kattis end times from duration", () => {
  const page = '<table id="table-contests-ongoing"><tr><td><a href="/contests/abc">Round</a></td><td data-col="start">2026-12-25 01:00:00 CET</td><td data-col="length">02:30:00</td></tr></table>';
  expect(extra("KATTIS", page, now).rows[0].endTime).toBe("2026-12-25T02:30:00.000Z");
});
it("ignores hidden HackerRank rounds and rejects incomplete feeds", () => {
  expect(extra("HACKERRANK",{models:[{visible:false}]}).rows).toHaveLength(0);
  expect(()=>extra("DMOJ",{data:{objects:[],has_more:true}})).toThrow();
  expect(()=>extra("ATCODER","<html>error</html>")).toThrow();
});
it("handles Kattis time-only starts across a local midnight and end-only past rounds", () => {
  const page = '<table id="table-contests-ongoing"><tr><td><a href="/contests/today">Today</a></td><td data-col="start">00:30:00 CET</td><td data-col="length">02:00:00</td></tr></table>' +
    '<table id="table-contests-past"><tr><td><a href="/contests/old">Old</a></td><td data-col="end">2026-12-24 20:00:00 CET</td><td data-col="length">01:00:00</td></tr></table>';
  const result = extra("KATTIS",page,Date.parse("2026-12-24T23:45:00Z"));
  expect(result.rows.map(c=>new Date(c.startTime).toISOString())).toEqual(["2026-12-24T23:30:00.000Z","2026-12-24T18:00:00.000Z"]);
});
