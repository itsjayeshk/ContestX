"use client";
import { CalendarOff, Loader2, Play } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { FieldError, Input, Label } from "@/components/ui/field";
import { api } from "@/lib/api-client";
import { formatLocalDateTimeInput, parseLocalDateTimeInTimezone, validatePauseRange } from "@/lib/reminders/pause";
import { formatInTimeZone } from "date-fns-tz";

export interface PauseWindowDTO {
  id: string;
  startsAt: string;
  endsAt: string;
  resumedAt: string | null;
}

interface Props {
  timezone: string;
  activeWindow: PauseWindowDTO | null;
  upcomingWindows: PauseWindowDTO[];
  nowIso: string;
}

function formatReadable(iso: string, timezone: string): string {
  return formatInTimeZone(new Date(iso), timezone, "MMM d, yyyy 'at' HH:mm zzz");
}

export function PauseReminders({ timezone, activeWindow, upcomingWindows, nowIso }: Props) {
  const router = useRouter();
  const initialStart = new Date(nowIso);
  const initialEnd = new Date(initialStart.getTime() + 24 * 60 * 60 * 1000);

  const [startsInput, setStartsInput] = useState(() => formatLocalDateTimeInput(initialStart, timezone));
  const [endsInput, setEndsInput] = useState(() => formatLocalDateTimeInput(initialEnd, timezone));
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  const handlePause = (e: React.FormEvent) => {
    e.preventDefault();
    if (!startsInput || !endsInput) {
      setError("Pick both a start and end time");
      return;
    }
    const startsAt = parseLocalDateTimeInTimezone(startsInput, timezone);
    const endsAt = parseLocalDateTimeInTimezone(endsInput, timezone);
    const invalid = validatePauseRange(startsAt, endsAt);
    if (invalid) {
      setError(invalid);
      return;
    }
    setError(null);
    startTransition(async () => {
      try {
        await api("/api/preferences/pause", {
          method: "POST",
          json: { startsAt: startsAt.toISOString(), endsAt: endsAt.toISOString() },
        });
        toast.success("Reminders paused", {
          description: `Paused until ${formatReadable(endsAt.toISOString(), timezone)}. Your preferences and calendar feed are unchanged.`,
        });
        router.refresh();
      } catch (err) {
        setError(err instanceof Error ? err.message : "Could not pause reminders");
      }
    });
  };

  const handleResume = () => {
    setError(null);
    startTransition(async () => {
      try {
        const res = await api<{ pending: number }>("/api/preferences/pause", { method: "DELETE" });
        toast.success("Reminders resumed", {
          description: `Missed alerts will not be replayed. ${res.pending} upcoming reminder${res.pending === 1 ? "" : "s"} active.`,
        });
        router.refresh();
      } catch (err) {
        setError(err instanceof Error ? err.message : "Could not resume reminders");
      }
    });
  };

  return (
    <section
      id="pause"
      aria-labelledby="pause-title"
      className="grid scroll-mt-24 gap-6 border-t border-line py-10 lg:grid-cols-[18rem_1fr]"
    >
      <div>
        <h2 id="pause-title" className="heading text-lg">
          Pause reminders
        </h2>
        <p className="mt-2 text-sm leading-relaxed text-fog">
          Take a break for exams or travel without turning off your channels, offsets, bookmarks, or calendar feed. Times use your saved timezone ({timezone}).
        </p>
      </div>

      <div className="flex max-w-2xl flex-col gap-5">
        {activeWindow && (
          <div
            role="status"
            className="flex flex-col gap-3 rounded-[10px] border border-amber-400/40 bg-amber-400/[0.08] p-4 sm:flex-row sm:items-center sm:justify-between"
          >
            <div className="flex items-start gap-3">
              <CalendarOff className="mt-0.5 size-4 shrink-0 text-amber-300" aria-hidden />
              <div className="text-sm">
                <p className="font-medium text-ink">Reminders are paused</p>
                <p className="mt-0.5 text-[13px] text-fog">
                  Until {formatReadable(activeWindow.resumedAt ?? activeWindow.endsAt, timezone)}. Alerts missed during this window will not be replayed.
                </p>
              </div>
            </div>
            <Button type="button" variant="secondary" size="sm" onClick={handleResume} disabled={pending} className="shrink-0">
              {pending ? <Loader2 className="size-3.5 animate-spin" /> : <Play className="size-3.5" />}
              Resume now
            </Button>
          </div>
        )}

        {upcomingWindows.length > 0 && (
          <div className="flex flex-col gap-2 rounded-[10px] border border-line p-4">
            <p className="text-sm font-medium text-ink">Upcoming pause{upcomingWindows.length === 1 ? "" : "s"}</p>
            <ul className="flex flex-col gap-1.5 text-[13px] text-fog">
              {upcomingWindows.map((w) => (
                <li key={w.id}>
                  {formatReadable(w.startsAt, timezone)} &ndash; {formatReadable(w.endsAt, timezone)}
                </li>
              ))}
            </ul>
            {!activeWindow && (
              <div className="pt-1">
                <Button type="button" variant="ghost" size="sm" onClick={handleResume} disabled={pending}>
                  Cancel upcoming pause{upcomingWindows.length === 1 ? "" : "s"}
                </Button>
              </div>
            )}
          </div>
        )}

        <form onSubmit={handlePause} className="flex flex-col gap-4 rounded-[10px] border border-line p-4">
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="pause-starts">Pause from</Label>
              <Input
                id="pause-starts"
                type="datetime-local"
                value={startsInput}
                onChange={(e) => setStartsInput(e.target.value)}
                required
              />
            </div>
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="pause-ends">Pause until</Label>
              <Input
                id="pause-ends"
                type="datetime-local"
                value={endsInput}
                onChange={(e) => setEndsInput(e.target.value)}
                required
              />
            </div>
          </div>
          {error && <FieldError>{error}</FieldError>}
          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className="text-xs text-fog">Half-open range: alerts at or after the end time fire normally.</p>
            <Button type="submit" disabled={pending}>
              {pending && <Loader2 className="size-3.5 animate-spin" />}
              Schedule pause
            </Button>
          </div>
        </form>
      </div>
    </section>
  );
}
