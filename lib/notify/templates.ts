import { platformName } from "@/lib/platforms";
import { formatDateTime, formatDuration, formatOffset, zoneLabel } from "@/lib/time";
import type { PlatformId } from "@/types/contest";
import type { NotificationMessage } from "./types";

const escape = (s: string) =>
  s.replace(/[&<>"']/g, (ch) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[ch]!);

export interface ReminderTemplateInput {
  contestName: string;
  platform: PlatformId;
  startTime: Date;
  durationSeconds: number;
  url: string;
  offsetMinutes: number;
  timezone: string;
  now: Date;
  previousStartTime?: Date | null;
  appUrl: string;
}

export function reminderMessage(i: ReminderTemplateInput): NotificationMessage {
  const minutesLeft = Math.max(1, Math.round((i.startTime.getTime() - i.now.getTime()) / 60_000));
  const when = formatDateTime(i.startTime, i.timezone);
  const zone = zoneLabel(i.timezone, i.startTime);
  const left = minutesLeft >= 90 ? formatOffset(Math.round(minutesLeft / 60) * 60) : `${minutesLeft}m`;
  const pname = platformName(i.platform);
  const title = `${i.contestName} starts in ${left}`;
  const moved = i.previousStartTime
    ? ` Schedule changed: it was planned for ${formatDateTime(i.previousStartTime, i.timezone)} ${zone}.`
    : "";
  const body = `${pname}, ${when} ${zone}, ${formatDuration(i.durationSeconds)}.${moved}`;
  const settingsUrl = `${i.appUrl.replace(/\/$/, "")}/settings`;

  const text = [
    title,
    "",
    `Platform: ${pname}`,
    `Starts: ${when} ${zone}`,
    `Duration: ${formatDuration(i.durationSeconds)}`,
    moved ? moved.trim() : "",
    "",
    `Open the contest: ${i.url}`,
    "",
    `You get this because reminders are on in ContestX. Change them at ${settingsUrl}`,
  ]
    .filter((l, idx, arr) => !(l === "" && arr[idx - 1] === ""))
    .join("\n");

  const html = `<!doctype html><html><body>
<p>ContestX reminder</p>
<p><strong>${escape(title)}</strong></p>
<p>Platform: ${escape(pname)}<br>
Starts: ${escape(when)} ${escape(zone)}<br>
Duration: ${escape(formatDuration(i.durationSeconds))}</p>
${moved ? `<p>${escape(moved.trim())}</p>` : ""}
<p><a href="${escape(i.url)}">Open contest</a></p>
<p>You receive this reminder because you enabled it in ContestX.
<a href="${escape(settingsUrl)}">Change reminder settings</a></p>
</body></html>`;

  return { title, body, url: i.url, subject: title, text, html };
}

export function testMessage(channel: "email" | "push", appUrl: string): NotificationMessage {
  const title = channel === "email" ? "ContestX test email" : "ContestX test notification";
  const body = "This is a one-time test. To receive contest alerts, enable automatic reminders and your preferred channel, then save your settings.";
  return {
    title,
    body,
    subject: title,
    url: `${appUrl.replace(/\/$/, "")}/settings`,
    text: `${title}\n\n${body}`,
    html: `<p style="font-family:sans-serif">${escape(body)}</p>`,
  };
}
