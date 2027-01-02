import { describe, expect, it } from "vitest";
import { updateBookmark } from "@/lib/bookmark-revision";
import { makeUser, testDb } from "./db";

async function contest() {
  return testDb.contest.create({ data: {
    platform: "CODEFORCES", providerContestId: "test", name: "Test",
    url: "https://codeforces.com/contest/1", source: "test",
    startTime: new Date("2027-01-01T00:00:00Z"), endTime: new Date("2027-01-01T01:00:00Z"),
    durationSeconds: 3600,
  } });
}

describe("bookmark revisions", () => {
  it("preserves deletion revisions and gives web edits precedence", async () => {
    const user = await makeUser();
    const c = await contest();
    const change = (on: boolean, version?: number, op?: string) =>
      testDb.$transaction(tx => updateBookmark(tx, user.id, c.id, on, version, op));
    expect(await change(true)).toMatchObject({ status: 200, version: 1 });
    expect(await change(false)).toMatchObject({ status: 200, version: 2 });
    expect(await change(true, 0, "a".repeat(32))).toMatchObject({ status: 409, version: 2, bookmarked: false });
    expect(await testDb.contestBookmark.count()).toBe(0);
  });

  it("recognizes retries but rejects them after a web edit", async () => {
    const user = await makeUser();
    const c = await contest();
    const change = (on: boolean, version?: number, op?: string) =>
      testDb.$transaction(tx => updateBookmark(tx, user.id, c.id, on, version, op));
    const op = "b".repeat(32);
    expect(await change(true, 0, op)).toMatchObject({ status: 200, version: 1 });
    expect(await change(true, 0, op)).toMatchObject({ status: 200, version: 1 });
    await change(false);
    expect(await change(true, 0, op)).toMatchObject({ status: 409, version: 2, bookmarked: false });
  });

  it("serializes concurrent edits and keeps accounts independent", async () => {
    const a = await makeUser("a@test.dev"), b = await makeUser("b@test.dev");
    const c = await contest();
    const results = await Promise.all(["a", "b"].map(ch =>
      testDb.$transaction(tx => updateBookmark(tx, a.id, c.id, true, 0, ch.repeat(32)))));
    expect(results.map(r => r.status).sort()).toEqual([200, 409]);
    expect(await testDb.$transaction(tx => updateBookmark(tx, b.id, c.id, true, 0, "c".repeat(32))))
      .toMatchObject({ status: 200, version: 1 });
    expect(await testDb.$transaction(tx => updateBookmark(tx, a.id, "missing", true, 0)))
      .toEqual({ status: 404 });
  });
});
