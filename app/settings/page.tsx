import type { Metadata } from "next";
import { PageHeader } from "@/components/layout/page-header";
import { AccountSettings, CalendarFeed, ReminderSettings } from "@/components/settings/settings-forms";
import { PauseReminders } from "@/components/settings/pause-reminders";
import { prisma } from "@/lib/db";
import { emailConfigured, env, pushConfigured } from "@/lib/env";
import { findActivePauseWindow, getUpcomingPauseWindows } from "@/lib/reminders/pause";
import { getViewer } from "@/lib/viewer";
import { GitHubLink } from "@/components/settings/github-link";

export const metadata: Metadata = { title: "Settings" };
export const dynamic = "force-dynamic";

export default async function SettingsPage() {
  const { user, timezone } = await getViewer("/settings");

  const now = new Date();
  const [full, pref, pushCount, pauseWindows] = await Promise.all([
    prisma.user.findUniqueOrThrow({ where: { id: user.id } }),
    prisma.reminderPreference.upsert({ where: { userId: user.id }, create: { userId: user.id }, update: {} }),
    prisma.pushSubscription.count({ where: { userId: user.id } }),
    prisma.reminderPauseWindow.findMany({
      where: { userId: user.id, endsAt: { gt: now } },
      orderBy: { startsAt: "asc" },
      select: { id: true, startsAt: true, endsAt: true, resumedAt: true },
    }),
  ]);
  const activePause = findActivePauseWindow(pauseWindows, now);
  const upcomingPauses = getUpcomingPauseWindows(pauseWindows, now);
  const toDTO = (w: { id: string; startsAt: Date; endsAt: Date; resumedAt: Date | null }) => ({
    id: w.id,
    startsAt: w.startsAt.toISOString(),
    endsAt: w.endsAt.toISOString(),
    resumedAt: w.resumedAt?.toISOString() ?? null,
  });
  const queuedEmails = await prisma.scheduledReminder.count({
    where: { userId: user.id, channel: "EMAIL", status: "PENDING", contest: { startTime: { gt: now } } },
  });
  const e = env();

  return (
    <div className="mx-auto flex max-w-7xl flex-col px-4 py-10 sm:px-6">
      <div className="pb-10">
        <PageHeader title="Settings">Set this up once. New contests pick up these choices automatically.</PageHeader>
      </div>
      <ReminderSettings
        initial={{
          enabled: pref.enabled,
          scope: pref.scope,
          offsetsMinutes: pref.offsetsMinutes,
          platforms: pref.platforms,
          emailEnabled: pref.emailEnabled,
          pushEnabled: pref.pushEnabled,
          inAppEnabled: pref.inAppEnabled,
        }}
        caps={{ queuedEmails, emailConfigured: emailConfigured(), pushConfigured: pushConfigured(), vapidPublicKey: e.NEXT_PUBLIC_VAPID_PUBLIC_KEY ?? null, pushSubscriptions: pushCount, email: full.email }}
      />
      <PauseReminders
        timezone={timezone}
        activeWindow={activePause ? toDTO(activePause) : null}
        upcomingWindows={upcomingPauses.map(toDTO)}
        nowIso={now.toISOString()}
      />
      <GitHubLink initiallyLinked={!!full.githubId} />
      <CalendarFeed initialUrl={`${e.APP_URL.replace(/\/$/, "")}/api/calendar/feed/${full.calendarToken}.ics`} />
      <AccountSettings initial={{ name: full.name, email: full.email, timezone: full.timezone, codeforcesHandle: full.codeforcesHandle, leetcodeHandle: full.leetcodeHandle }} />
      <a className="my-8 text-sm text-red-400 underline" href="/delete-account">Delete my account</a>
    </div>
  );
}
