import { describe, expect, it } from "vitest";
import type { Channel, PrismaClient } from "@/generated/prisma/client";
import {
  InvalidLocalDateTimeError,
  effectivePauseEnd,
  findActivePauseWindow,
  getUpcomingPauseWindows,
  isInPauseWindow,
  parseLocalDateTimeInTimezone,
  selectPauseWindowsToResume,
  validatePauseRange,
  type PauseWindowLike,
} from "@/lib/reminders/pause";
import { resumePauseWindows } from "@/lib/reminders/pause-service";
import { dispatchDue } from "@/lib/reminders/dispatch";
import { reconcileReminders } from "@/lib/reminders/reconcile";
import type { Sender } from "@/lib/notify/types";

interface FakeUser {
  id: string;
  email: string;
  timezone: string;
  reminderPreference: {
    enabled: boolean;
    scope: "ALL_QUALIFYING" | "BOOKMARKED_ONLY";
    offsetsMinutes: number[];
    platforms: ("CODEFORCES" | "LEETCODE")[];
    emailEnabled: boolean;
    pushEnabled: boolean;
    inAppEnabled: boolean;
  };
}

interface FakeContest {
  id: string;
  platform: "CODEFORCES" | "LEETCODE";
  name: string;
  url: string;
  startTime: Date;
  durationSeconds: number;
  state: "SCHEDULED" | "CANCELLED";
  scheduleVersion: number;
  scheduleChangedAt: Date | null;
  previousStartTime: Date | null;
}

interface FakeReminder {
  id: string;
  userId: string;
  contestId: string;
  offsetMinutes: number;
  channel: Channel;
  scheduleVersion: number;
  fireAt: Date;
  status: "PENDING" | "PROCESSING" | "SENT" | "FAILED" | "SKIPPED" | "CANCELLED";
  attempts: number;
  nextAttemptAt: Date | null;
  lockedAt: Date | null;
  lockedBy: string | null;
  lastError: string | null;
  sentAt: Date | null;
}

interface FakePauseWindow extends PauseWindowLike {
  id: string;
  userId: string;
  createdAt: Date;
}

function createFakeDb(users: FakeUser[], contests: FakeContest[]) {
  let seq = 1;
  const reminders: FakeReminder[] = [];
  const pauseWindows: FakePauseWindow[] = [];
  const deliveries: { reminderId: string; userId: string; channel: Channel; status: string; error: string | null }[] = [];

  const matchesKey = (a: FakeReminder, b: { userId: string; contestId: string; offsetMinutes: number; channel: Channel; scheduleVersion: number }) =>
    a.userId === b.userId &&
    a.contestId === b.contestId &&
    a.offsetMinutes === b.offsetMinutes &&
    a.channel === b.channel &&
    a.scheduleVersion === b.scheduleVersion;

  const db = {
    contest: {
      findMany: async ({ where }: { where: { state: string; startTime: { gt: Date } } }) =>
        contests.filter((c) => c.state === where.state && c.startTime.getTime() > where.startTime.gt.getTime()),
    },
    user: {
      findMany: async ({ where }: { where: { id?: { in: string[] } } }) =>
        users
          .filter((u) => !where.id?.in || where.id.in.includes(u.id))
          .map((u) => ({
            ...u,
            pauseWindows: pauseWindows.filter((w) => w.userId === u.id),
            bookmarks: [],
            contestPreferences: [],
            _count: { pushSubscriptions: 0 },
          })),
    },
    reminderPauseWindow: {
      findMany: async ({
        where,
      }: {
        where: {
          userId: string;
          id?: string;
          resumedAt?: null;
          startsAt?: { lte?: Date };
          endsAt?: { gt?: Date };
        };
      }) =>
        pauseWindows.filter((w) => {
          if (w.userId !== where.userId) return false;
          if (where.id !== undefined && w.id !== where.id) return false;
          if (where.resumedAt === null && w.resumedAt !== null) return false;
          if (where.startsAt?.lte && w.startsAt.getTime() > where.startsAt.lte.getTime()) return false;
          if (where.endsAt?.gt && w.endsAt.getTime() <= where.endsAt.gt.getTime()) return false;
          return true;
        }),
      update: async ({ where, data }: { where: { id: string }; data: { resumedAt?: Date | null } }) => {
        const row = pauseWindows.find((w) => w.id === where.id);
        if (!row) throw new Error(`PauseWindow ${where.id} not found`);
        Object.assign(row, data);
        return row;
      },
      create: ({ data }: { data: { userId: string; startsAt: Date; endsAt: Date; resumedAt?: Date | null } }) => {
        const row: FakePauseWindow = {
          id: `pw-${seq++}`,
          userId: data.userId,
          startsAt: data.startsAt,
          endsAt: data.endsAt,
          resumedAt: data.resumedAt ?? null,
          createdAt: new Date(),
        };
        pauseWindows.push(row);
        return row;
      },
    },
    scheduledReminder: {
      findMany: async ({ where }: { where: { userId: string; contestId: { in: string[] } } }) =>
        reminders.filter((r) => r.userId === where.userId && where.contestId.in.includes(r.contestId)),
      findUnique: async ({ where }: { where: { id: string } }) => {
        const r = reminders.find((item) => item.id === where.id);
        if (!r) return null;
        return {
          ...r,
          contest: contests.find((c) => c.id === r.contestId)!,
          user: users.find((u) => u.id === r.userId)!,
        };
      },
      createMany: async ({ data }: { data: Omit<FakeReminder, "id" | "status" | "attempts" | "nextAttemptAt" | "lockedAt" | "lockedBy" | "lastError" | "sentAt">[] }) => {
        let count = 0;
        for (const item of data) {
          if (reminders.some((r) => matchesKey(r, item))) continue;
          reminders.push({
            ...item,
            id: `r-${seq++}`,
            status: "PENDING",
            attempts: 0,
            nextAttemptAt: null,
            lockedAt: null,
            lockedBy: null,
            lastError: null,
            sentAt: null,
          });
          count++;
        }
        return { count };
      },
      updateMany: async ({
        where,
        data,
      }: {
        where: { id: string | { in: string[] }; status?: string; lockedBy?: string };
        data: Partial<FakeReminder>;
      }) => {
        const ids = typeof where.id === "string" ? [where.id] : where.id.in;
        let count = 0;
        for (const r of reminders) {
          if (!ids.includes(r.id)) continue;
          if (where.status && r.status !== where.status) continue;
          if (where.lockedBy && r.lockedBy !== where.lockedBy) continue;
          Object.assign(r, data);
          count++;
        }
        return { count };
      },
    },
    userContestPreference: {
      findUnique: async () => null,
    },
    notificationDelivery: {
      findFirst: async ({ where }: { where: { reminderId: string; status: string } }) =>
        deliveries.find((d) => d.reminderId === where.reminderId && d.status === where.status) ?? null,
      create: async ({ data }: { data: { reminderId: string; userId: string; channel: Channel; status: string; error: string | null } }) => {
        deliveries.push(data);
        return data;
      },
    },
    $queryRaw: async (_strings: TemplateStringsArray, now: Date, workerId: string, _now2: Date, _now3: Date, _now4: Date, staleBefore: Date, batchSize: number) => {
      const claimed: { id: string; attempts: number }[] = [];
      for (const r of reminders) {
        if (claimed.length >= batchSize) break;
        const duePending = r.status === "PENDING" && r.fireAt.getTime() <= now.getTime() && (!r.nextAttemptAt || r.nextAttemptAt.getTime() <= now.getTime());
        const staleProcessing = r.status === "PROCESSING" && !!r.lockedAt && r.lockedAt.getTime() < staleBefore.getTime();
        if (!duePending && !staleProcessing) continue;
        r.status = "PROCESSING";
        r.lockedAt = now;
        r.lockedBy = workerId;
        r.attempts += 1;
        claimed.push({ id: r.id, attempts: r.attempts });
      }
      return claimed;
    },
    $executeRaw: async () => 0,
  };

  return { db: db as unknown as PrismaClient, reminders, pauseWindows, deliveries };
}

function makeFakeSenders() {
  const sent: { channel: Channel; reminderId: string | null; userId: string }[] = [];
  const make =
    (channel: Channel): Sender =>
    async (ctx) => {
      sent.push({ channel, reminderId: ctx.reminderId, userId: ctx.userId });
      return { ok: true, providerMessageId: `msg-${sent.length}` };
    };
  return { sent, senders: { EMAIL: make("EMAIL"), PUSH: make("PUSH"), IN_APP: make("IN_APP") } };
}

function makeUser(id: string, offsetsMinutes: number[]): FakeUser {
  return {
    id,
    email: `${id}@example.com`,
    timezone: "UTC",
    reminderPreference: {
      enabled: true,
      scope: "ALL_QUALIFYING",
      offsetsMinutes,
      platforms: ["CODEFORCES"],
      emailEnabled: true,
      pushEnabled: false,
      inAppEnabled: true,
    },
  };
}

function makeContest(id: string, startIso: string): FakeContest {
  return {
    id,
    platform: "CODEFORCES",
    name: `Round ${id}`,
    url: `https://codeforces.com/contest/${id}`,
    startTime: new Date(startIso),
    durationSeconds: 7200,
    state: "SCHEDULED",
    scheduleVersion: 0,
    scheduleChangedAt: null,
    previousStartTime: null,
  };
}

describe("pause window helpers and DST conversion", () => {
  it("treats [startsAt, effectiveEnd) as half-open", () => {
    const w: PauseWindowLike = {
      startsAt: new Date("2027-01-10T10:00:00Z"),
      endsAt: new Date("2027-01-10T12:00:00Z"),
      resumedAt: null,
    };
    expect(isInPauseWindow(new Date("2027-01-10T09:59:59.999Z"), [w])).toBe(false);
    expect(isInPauseWindow(new Date("2027-01-10T10:00:00.000Z"), [w])).toBe(true);
    expect(isInPauseWindow(new Date("2027-01-10T11:59:59.999Z"), [w])).toBe(true);
    expect(isInPauseWindow(new Date("2027-01-10T12:00:00.000Z"), [w])).toBe(false);
  });

  it("clamps effectiveEnd on early resume and detects active/upcoming windows", () => {
    const w: PauseWindowLike = {
      startsAt: new Date("2027-01-10T10:00:00Z"),
      endsAt: new Date("2027-01-10T12:00:00Z"),
      resumedAt: new Date("2027-01-10T10:30:00Z"),
    };
    expect(effectivePauseEnd(w).toISOString()).toBe("2027-01-10T10:30:00.000Z");
    expect(isInPauseWindow(new Date("2027-01-10T10:29:30Z"), [w])).toBe(true);
    expect(isInPauseWindow(new Date("2027-01-10T10:30:30Z"), [w])).toBe(false);
    expect(findActivePauseWindow([w], new Date("2027-01-10T10:30:00Z"))).toBeNull();
    expect(getUpcomingPauseWindows([w], new Date("2027-01-10T09:00:00Z"))).toHaveLength(1);
    expect(validatePauseRange(w.endsAt, w.startsAt)).toMatch(/after start time/);
  });

  it("converts wall-clock times accurately across US DST transitions and rejects nonexistent spring-gap times", () => {
    // Winter (EST, UTC-5) vs summer (EDT, UTC-4) in America/New_York
    expect(parseLocalDateTimeInTimezone("2027-01-15T09:00", "America/New_York").toISOString()).toBe("2027-01-15T14:00:00.000Z");
    expect(parseLocalDateTimeInTimezone("2027-07-15T09:00", "America/New_York").toISOString()).toBe("2027-07-15T13:00:00.000Z");

    // Adjacent valid times on spring-forward day (2027-03-14: 01:59 EST -> 03:00 EDT)
    expect(parseLocalDateTimeInTimezone("2027-03-14T01:59", "America/New_York").toISOString()).toBe("2027-03-14T06:59:00.000Z");
    expect(parseLocalDateTimeInTimezone("2027-03-14T03:00", "America/New_York").toISOString()).toBe("2027-03-14T07:00:00.000Z");

    // Nonexistent local times skipped during spring DST jump must be rejected instead of silently shifted
    expect(() => parseLocalDateTimeInTimezone("2027-03-14T02:30", "America/New_York")).toThrow(InvalidLocalDateTimeError);
    expect(() => parseLocalDateTimeInTimezone("2027-03-14T02:30", "America/New_York")).toThrow(/does not exist in America\/New_York/);
    expect(() => parseLocalDateTimeInTimezone("2027-03-28T01:30", "Europe/London")).toThrow(InvalidLocalDateTimeError);

    // Ambiguous fall-back time (2027-11-07T01:30 in America/New_York) still exists and is accepted
    expect(() => parseLocalDateTimeInTimezone("2027-11-07T01:30", "America/New_York")).not.toThrow();

    // Malformed local datetime strings are rejected
    expect(() => parseLocalDateTimeInTimezone("not-a-date", "UTC")).toThrow(InvalidLocalDateTimeError);
  });

  it("scopes resume selection to active windows or a targeted window ID", () => {
    const now = new Date("2027-01-10T10:30:00Z");
    const active = {
      id: "pw-today",
      startsAt: new Date("2027-01-10T10:00:00Z"),
      endsAt: new Date("2027-01-10T18:00:00Z"),
      resumedAt: null,
    };
    const nextWeek = {
      id: "pw-next-week",
      startsAt: new Date("2027-01-17T00:00:00Z"),
      endsAt: new Date("2027-01-18T00:00:00Z"),
      resumedAt: null,
    };
    expect(selectPauseWindowsToResume([active, nextWeek], now).map((t) => ({ id: t.window.id, end: t.clampedEnd.toISOString() }))).toEqual([
      { id: "pw-today", end: "2027-01-10T10:30:00.000Z" },
    ]);
    expect(selectPauseWindowsToResume([active, nextWeek], now, "pw-next-week").map((t) => ({ id: t.window.id, end: t.clampedEnd.toISOString() }))).toEqual([
      { id: "pw-next-week", end: "2027-01-17T00:00:00.000Z" },
    ]);
  });
});

describe("pause window reconciliation and fake-channel dispatch", () => {
  const avail = { email: true, push: false };

  it("suppresses alert 30s before early resume across repeated reconciles while delivering alert 30s after resume", async () => {
    const user = makeUser("u1", [60]);
    // Contest A fires at 10:29:30Z (30s before early resume at 10:30:00Z)
    // Contest B fires at 10:30:30Z (30s after early resume at 10:30:00Z)
    const contestA = makeContest("A", "2027-01-10T11:29:30Z");
    const contestB = makeContest("B", "2027-01-10T11:30:30Z");
    const { db, reminders, pauseWindows } = createFakeDb([user], [contestA, contestB]);
    const { sent, senders } = makeFakeSenders();

    // Pause [10:00, 12:00) active before alerts exist; then early resume at 10:30:00Z
    pauseWindows.push({
      id: "pw-1",
      userId: user.id,
      startsAt: new Date("2027-01-10T10:00:00Z"),
      endsAt: new Date("2027-01-10T12:00:00Z"),
      resumedAt: new Date("2027-01-10T10:30:00Z"),
      createdAt: new Date("2027-01-10T09:50:00Z"),
    });

    await reconcileReminders(db, avail, { now: new Date("2027-01-10T10:30:00Z") });
    await reconcileReminders(db, avail, { now: new Date("2027-01-10T10:30:40Z") });
    expect(reminders.filter((r) => r.contestId === "A")).toHaveLength(0);
    expect(reminders.filter((r) => r.contestId === "B" && r.status === "PENDING")).toHaveLength(2);

    await dispatchDue(db, { senders, workerId: "w1", appUrl: "http://localhost:3000", now: () => new Date("2027-01-10T10:30:40Z") });
    expect(sent.map((s) => reminders.find((r) => r.id === s.reminderId)?.contestId)).toEqual(["B", "B"]);
  });

  it("revives and delivers an alert queued for later in the pause when resumed before it is due", async () => {
    const user = makeUser("u1", [60]);
    const contest = makeContest("later", "2027-01-10T12:00:00Z"); // fires at 11:00Z
    const { db, reminders, pauseWindows } = createFakeDb([user], [contest]);
    const { sent, senders } = makeFakeSenders();

    // Pre-schedule before the pause
    await reconcileReminders(db, avail, { now: new Date("2027-01-10T09:00:00Z") });
    expect(reminders.filter((r) => r.status === "PENDING")).toHaveLength(2);

    // Pause [10:00, 12:00) at 10:05Z -> future rows become CANCELLED (not terminal SKIPPED)
    pauseWindows.push({
      id: "pw-1",
      userId: user.id,
      startsAt: new Date("2027-01-10T10:00:00Z"),
      endsAt: new Date("2027-01-10T12:00:00Z"),
      resumedAt: null,
      createdAt: new Date("2027-01-10T10:05:00Z"),
    });
    await reconcileReminders(db, avail, { now: new Date("2027-01-10T10:05:00Z") });
    expect(reminders.every((r) => r.status === "CANCELLED")).toBe(true);

    // Resume early at 10:30Z (before 11:00Z fireAt) -> rows revive and fire on time
    pauseWindows[0].resumedAt = new Date("2027-01-10T10:30:00Z");
    await reconcileReminders(db, avail, { now: new Date("2027-01-10T10:30:00Z") });
    expect(reminders.every((r) => r.status === "PENDING")).toBe(true);

    await dispatchDue(db, { senders, workerId: "w1", appUrl: "http://localhost:3000", now: () => new Date("2027-01-10T11:00:05Z") });
    expect(sent).toHaveLength(2);
  });

  it("keeps an alert missed during the first pause suppressed (even without a row) and skips a delayed PROCESSING retry after an immediate second pause", async () => {
    const user = makeUser("u1", [60]);
    const otherUser = makeUser("u2", [60]);
    const missedContest = makeContest("missed", "2027-01-10T11:24:00Z"); // fires at 10:24Z (1m10s before 10:25:10Z -> inside CREATE_GRACE_MS)
    const retryContest = makeContest("retry", "2027-01-10T11:20:00Z"); // fires at 10:20Z
    const { db, reminders, pauseWindows, deliveries } = createFakeDb([user, otherUser], [missedContest, retryContest]);
    const { sent, senders } = makeFakeSenders();

    // Pause 1: [10:00, 12:00), resumed early at 10:25Z
    pauseWindows.push({
      id: "pw-1",
      userId: user.id,
      startsAt: new Date("2027-01-10T10:00:00Z"),
      endsAt: new Date("2027-01-10T12:00:00Z"),
      resumedAt: new Date("2027-01-10T10:25:00Z"),
      createdAt: new Date("2027-01-10T09:55:00Z"),
    });
    // Pause 2 scheduled immediately after resuming: [10:40, 13:00)
    pauseWindows.push({
      id: "pw-2",
      userId: user.id,
      startsAt: new Date("2027-01-10T10:40:00Z"),
      endsAt: new Date("2027-01-10T13:00:00Z"),
      resumedAt: null,
      createdAt: new Date("2027-01-10T10:25:05Z"),
    });

    // Simulate a delayed retry row that was already claimed into PROCESSING during Pause 1
    // (stale lock > 5 min so the next worker reclaims it after Pause 2 is saved).
    reminders.push({
      id: "r-retry-u1",
      userId: user.id,
      contestId: retryContest.id,
      offsetMinutes: 60,
      channel: "EMAIL",
      scheduleVersion: 0,
      fireAt: new Date("2027-01-10T10:20:00Z"),
      status: "PROCESSING",
      attempts: 1,
      nextAttemptAt: new Date("2027-01-10T10:26:00Z"),
      lockedAt: new Date("2027-01-10T10:20:05Z"),
      lockedBy: "w-crashed",
      lastError: "transient outage",
      sentAt: null,
    });

    // Reconcile immediately after the second pause — `missed` has NO row for u1,
    // yet must remain suppressed for u1 while u2 (unpaused) gets scheduled normally.
    await reconcileReminders(db, avail, { now: new Date("2027-01-10T10:25:10Z") });
    expect(reminders.filter((r) => r.userId === user.id && r.contestId === missedContest.id)).toHaveLength(0);
    expect(reminders.filter((r) => r.userId === otherUser.id && r.contestId === missedContest.id)).toHaveLength(2);

    // Delayed retry fires after the second pause is saved — still sees pw-1 and skips terminally
    const summary = await dispatchDue(db, {
      senders,
      workerId: "w-delayed",
      appUrl: "http://localhost:3000",
      now: () => new Date("2027-01-10T10:26:05Z"),
    });
    expect(summary.skipped).toBeGreaterThanOrEqual(1);
    const retryRow = reminders.find((r) => r.id === "r-retry-u1")!;
    expect(retryRow.status).toBe("SKIPPED");
    expect(deliveries.some((d) => d.reminderId === "r-retry-u1" && d.status === "SKIPPED")).toBe(true);
    expect(sent.some((s) => s.reminderId === "r-retry-u1")).toBe(false);
    // Multi-user isolation: u2 still received its alerts!
    expect(sent.some((s) => s.userId === otherUser.id)).toBe(true);
  });

  it("preserves next week's scheduled pause when resuming today's active pause, and cancels only the selected window ID", async () => {
    const user = makeUser("u1", [60]);
    const otherUser = makeUser("u2", [60]);
    const betweenContest = makeContest("between", "2027-01-12T13:00:00Z"); // fires 12:00Z (after today's resume)
    const nextWeekContest = makeContest("next-week", "2027-01-17T13:00:00Z"); // fires 12:00Z (inside next week's pause)
    const { db, reminders, pauseWindows } = createFakeDb([user, otherUser], [betweenContest, nextWeekContest]);

    pauseWindows.push(
      {
        id: "pw-today",
        userId: user.id,
        startsAt: new Date("2027-01-10T10:00:00Z"),
        endsAt: new Date("2027-01-10T18:00:00Z"),
        resumedAt: null,
        createdAt: new Date("2027-01-10T09:50:00Z"),
      },
      {
        id: "pw-next-week",
        userId: user.id,
        startsAt: new Date("2027-01-17T00:00:00Z"),
        endsAt: new Date("2027-01-18T00:00:00Z"),
        resumedAt: null,
        createdAt: new Date("2027-01-10T09:55:00Z"),
      },
      {
        id: "pw-later",
        userId: user.id,
        startsAt: new Date("2027-01-24T00:00:00Z"),
        endsAt: new Date("2027-01-25T00:00:00Z"),
        resumedAt: null,
        createdAt: new Date("2027-01-10T09:56:00Z"),
      },
      {
        id: "pw-other-user",
        userId: otherUser.id,
        startsAt: new Date("2027-01-10T10:00:00Z"),
        endsAt: new Date("2027-01-10T18:00:00Z"),
        resumedAt: null,
        createdAt: new Date("2027-01-10T09:57:00Z"),
      },
    );

    const now = new Date("2027-01-10T10:30:00Z");

    // Step 1: Resume now (no windowId) clamps only today's active pause
    const resumeRes = await resumePauseWindows(db, user.id, now);
    expect(resumeRes).toEqual({ resumedCount: 1, updatedIds: ["pw-today"], notFound: false });
    expect(pauseWindows.find((w) => w.id === "pw-today")!.resumedAt?.toISOString()).toBe("2027-01-10T10:30:00.000Z");
    expect(pauseWindows.find((w) => w.id === "pw-next-week")!.resumedAt).toBeNull();
    expect(pauseWindows.find((w) => w.id === "pw-later")!.resumedAt).toBeNull();
    expect(pauseWindows.find((w) => w.id === "pw-other-user")!.resumedAt).toBeNull();

    // Reconcile schedules alerts after today's resume while keeping next week's contest suppressed
    await reconcileReminders(db, avail, { now });
    expect(reminders.filter((r) => r.userId === user.id && r.contestId === "between" && r.status === "PENDING")).toHaveLength(2);
    expect(reminders.filter((r) => r.userId === user.id && r.contestId === "next-week")).toHaveLength(0);

    // Step 2: Targeted cancel of another user's window or missing ID returns notFound
    expect(await resumePauseWindows(db, user.id, now, "pw-other-user")).toEqual({
      resumedCount: 0,
      updatedIds: [],
      notFound: true,
    });

    // Step 3: Targeted cancel of next week's window clamps only pw-next-week to its start
    const cancelRes = await resumePauseWindows(db, user.id, now, "pw-next-week");
    expect(cancelRes).toEqual({ resumedCount: 1, updatedIds: ["pw-next-week"], notFound: false });
    expect(pauseWindows.find((w) => w.id === "pw-next-week")!.resumedAt?.toISOString()).toBe("2027-01-17T00:00:00.000Z");
    expect(pauseWindows.find((w) => w.id === "pw-later")!.resumedAt).toBeNull();

    // Reconcile now schedules next week's contest for u1
    await reconcileReminders(db, avail, { now });
    expect(reminders.filter((r) => r.userId === user.id && r.contestId === "next-week" && r.status === "PENDING")).toHaveLength(2);
  });

  it("skips a retry whose actual send time falls inside a pause (09:59 due -> 10:01 retry during 10:00-11:00) without replaying it later", async () => {
    const pausedUser = makeUser("u-paused", [60]);
    const activeUser = makeUser("u-active", [60]);
    pausedUser.reminderPreference.inAppEnabled = false;
    activeUser.reminderPreference.inAppEnabled = false;
    const contest = makeContest("edge", "2027-01-10T10:59:00Z"); // fires at 09:59:00Z
    const { db, reminders, pauseWindows, deliveries } = createFakeDb([pausedUser, activeUser], [contest]);

    pauseWindows.push({
      id: "pw-10-11",
      userId: pausedUser.id,
      startsAt: new Date("2027-01-10T10:00:00Z"),
      endsAt: new Date("2027-01-10T11:00:00Z"),
      resumedAt: null,
      createdAt: new Date("2027-01-10T09:00:00Z"),
    });

    await reconcileReminders(db, avail, { now: new Date("2027-01-10T09:00:00Z") });
    const sentUsers: string[] = [];
    const senders: Record<Channel, Sender> = {
      EMAIL: async (ctx) => {
        if (ctx.userId === pausedUser.id) {
          return { ok: false, transient: true, error: "smtp timeout" };
        }
        sentUsers.push(ctx.userId);
        return { ok: true, providerMessageId: "ok-1" };
      },
      PUSH: async () => ({ ok: true }),
      IN_APP: async () => ({ ok: true }),
    };

    // Attempt 1 at 09:59:00Z: paused user fails transiently, active user receives email.
    let now = new Date("2027-01-10T09:59:00Z");
    const first = await dispatchDue(db, {
      senders,
      workerId: "w1",
      appUrl: "http://localhost:3000",
      retryBaseMs: 120_000,
      now: () => now,
    });
    expect(first.retried).toBe(1);
    expect(first.sent).toBe(1);
    expect(sentUsers).toEqual([activeUser.id]);

    // Retry fires at 10:01:00Z (inside 10:00-11:00 pause) -> terminally SKIPPED.
    now = new Date("2027-01-10T10:01:00Z");
    const second = await dispatchDue(db, {
      senders,
      workerId: "w1",
      appUrl: "http://localhost:3000",
      now: () => now,
    });
    expect(second.skipped).toBe(1);
    expect(second.sent).toBe(0);
    const pausedRow = reminders.find((r) => r.userId === pausedUser.id)!;
    expect(pausedRow.status).toBe("SKIPPED");
    expect(pausedRow.nextAttemptAt).toBeNull();
    expect(deliveries.some((d) => d.reminderId === pausedRow.id && d.status === "SKIPPED")).toBe(true);

    // After the pause ends (10:58:00Z, before contest start): never replayed or revived.
    now = new Date("2027-01-10T10:58:00Z");
    await reconcileReminders(db, avail, { now });
    const third = await dispatchDue(db, {
      senders,
      workerId: "w1",
      appUrl: "http://localhost:3000",
      now: () => now,
    });
    expect(third.claimed).toBe(0);
    expect(pausedRow.status).toBe("SKIPPED");
    expect(sentUsers).toEqual([activeUser.id]);
  });
});
