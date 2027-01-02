import type { Metadata } from "next";
import { PageHeader } from "@/components/layout/page-header";
import { AccountSettings, CalendarFeed, ReminderSettings } from "@/components/settings/settings-forms";
import { prisma } from "@/lib/db";
import { emailConfigured, env, pushConfigured } from "@/lib/env";
import { getViewer } from "@/lib/viewer";
import { GitHubLink } from "@/components/settings/github-link";

export const metadata: Metadata = { title: "Settings" };
export const dynamic = "force-dynamic";

export default async function SettingsPage() {
  const { user, timezone } = await getViewer("/settings");

  const [full, pref, pushCount] = await Promise.all([
    prisma.user.findUniqueOrThrow({ where: { id: user.id } }),
    prisma.reminderPreference.upsert({ where: { userId: user.id }, create: { userId: user.id }, update: {} }),
    prisma.pushSubscription.count({ where: { userId: user.id } }),
  ]);
  const queuedEmails = await prisma.scheduledReminder.count({
    where: { userId: user.id, channel: "EMAIL", status: "PENDING", contest: { startTime: { gt: new Date() } } },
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
      <GitHubLink initiallyLinked={!!full.githubId} />
      <CalendarFeed initialUrl={`${e.APP_URL.replace(/\/$/, "")}/api/calendar/feed/${full.calendarToken}.ics`} />
      <AccountSettings initial={{ name: full.name, email: full.email, timezone: full.timezone, codeforcesHandle: full.codeforcesHandle, leetcodeHandle: full.leetcodeHandle }} />
      <a className="my-8 text-sm text-red-400 underline" href="/delete-account">Delete my account</a>
    </div>
  );
}
