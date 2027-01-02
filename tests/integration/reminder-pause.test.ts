import { describe, expect, it } from "vitest";
import type { Channel } from "@/generated/prisma/client";
import type { Sender } from "@/lib/notify/types";
import { dispatchDue } from "@/lib/reminders/dispatch";
import { reconcileReminders } from "@/lib/reminders/reconcile";
import { syncProvider } from "@/lib/sync/sync-provider";
import { fakeProvider, makeUser, nc, testDb } from "./db";

const avail = { email: true, push: false };

function makeFakeSenders(failUserId: string) {
  const sent: { userId: string; channel: Channel; reminderId: string | null }[] = [];
  const make =
    (channel: Channel): Sender =>
    async (ctx) => {
      if (ctx.userId === failUserId) {
        return { ok: false, transient: true, error: "transient smtp failure" };
      }
      sent.push({ userId: ctx.userId, channel, reminderId: ctx.reminderId });
      return { ok: true, providerMessageId: `msg-${sent.length}` };
    };
  return { sent, senders: { EMAIL: make("EMAIL"), PUSH: make("PUSH"), IN_APP: make("IN_APP") } };
}

describe("reminder pause windows (PostgreSQL)", () => {
  it("skips a retry whose send time lands inside a pause without replaying it while delivering to another user", async () => {
    const pausedUser = await makeUser("paused@test.dev", { offsetsMinutes: [60], inAppEnabled: false });
    const activeUser = await makeUser("active@test.dev", { offsetsMinutes: [60], inAppEnabled: false });

    const createdAt = new Date("2027-01-10T09:00:00Z");
    await syncProvider(
      testDb,
      fakeProvider("CODEFORCES", () => [nc("pause-retry-1", "2027-01-10T10:59:00Z")]),
      { now: createdAt },
    );

    // Pause covers [10:00:00Z, 11:00:00Z) for pausedUser only.
    await testDb.reminderPauseWindow.create({
      data: {
        userId: pausedUser.id,
        startsAt: new Date("2027-01-10T10:00:00Z"),
        endsAt: new Date("2027-01-10T11:00:00Z"),
      },
    });

    await reconcileReminders(testDb, avail, { now: createdAt });
    const { sent, senders } = makeFakeSenders(pausedUser.id);

    // First attempt at 09:59:00Z: pausedUser fails transiently, activeUser succeeds.
    let now = new Date("2027-01-10T09:59:00Z");
    const first = await dispatchDue(testDb, {
      senders,
      workerId: "pw-worker",
      appUrl: "http://localhost:3000",
      retryBaseMs: 120_000,
      now: () => now,
    });
    expect(first.retried).toBe(1);
    expect(first.sent).toBe(1);
    expect(sent.map((s) => s.userId)).toEqual([activeUser.id]);

    // Retry fires at 10:01:00Z inside the pause window -> terminally SKIPPED.
    now = new Date("2027-01-10T10:01:00Z");
    const second = await dispatchDue(testDb, {
      senders,
      workerId: "pw-worker",
      appUrl: "http://localhost:3000",
      now: () => now,
    });
    expect(second.skipped).toBe(1);
    expect(second.sent).toBe(0);

    const pausedRow = await testDb.scheduledReminder.findFirstOrThrow({
      where: { userId: pausedUser.id, channel: "EMAIL" },
    });
    expect(pausedRow.status).toBe("SKIPPED");
    expect(pausedRow.nextAttemptAt).toBeNull();
    const skippedLog = await testDb.notificationDelivery.findFirst({
      where: { reminderId: pausedRow.id, status: "SKIPPED" },
    });
    expect(skippedLog).not.toBeNull();

    // After the pause would no longer suppress or right before contest start: never replayed.
    now = new Date("2027-01-10T10:58:00Z");
    await reconcileReminders(testDb, avail, { now });
    const third = await dispatchDue(testDb, {
      senders,
      workerId: "pw-worker",
      appUrl: "http://localhost:3000",
      now: () => now,
    });
    expect(third.claimed).toBe(0);
    expect(sent.map((s) => s.userId)).toEqual([activeUser.id]);
    const afterRow = await testDb.scheduledReminder.findUniqueOrThrow({ where: { id: pausedRow.id } });
    expect(afterRow.status).toBe("SKIPPED");
  });
});
