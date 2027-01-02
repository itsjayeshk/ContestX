import { ArrowUpRight, X } from "lucide-react";
import { cn } from "@/lib/cn";
import { formatDateTime, formatDuration, zoneLabel } from "@/lib/time";
import type { ContestDTO } from "@/types/contest";
import { SampleBadge } from "./contest-card";
import { PlatformMark } from "./platform-mark";
import { StatusPill } from "./status-pill";

interface ComparisonProps {
  contests: ContestDTO[];
  timezone: string;
  onRemove: (id: string) => void;
}

export function ContestComparison({ contests, timezone, onRemove }: ComparisonProps) {
  function localTime(value: string) {
    return (
      <time dateTime={value}>
        {formatDateTime(value, timezone)} <span className="text-fog">{zoneLabel(timezone, new Date(value))}</span>
      </time>
    );
  }

  return (
    <div className={cn("grid gap-3 pt-2", contests.length === 2 ? "sm:grid-cols-2" : "md:grid-cols-3")}>
      {contests.map((contest) => (
        <article
          key={contest.id}
          aria-label={contest.name}
          className="grid min-w-0 gap-3 rounded-xl border border-line bg-white/[0.02] p-4 sm:row-span-4 sm:grid-rows-subgrid"
        >
          <div className="flex items-start justify-between gap-1">
            <div className="flex flex-wrap items-center gap-2">
              <PlatformMark platform={contest.platform} size="sm" withName />
              <StatusPill contest={contest} />
              {contest.isSample && <SampleBadge />}
            </div>
            <button
              type="button"
              aria-label={`Remove ${contest.name} from comparison`}
              className="-mr-2 -mt-1 grid size-9 shrink-0 place-items-center rounded-lg text-fog hover:bg-white/[0.05] hover:text-ink"
              onClick={() => onRemove(contest.id)}
            >
              <X aria-hidden className="size-4" />
            </button>
          </div>
          <h3 className="heading text-base text-ink [overflow-wrap:anywhere]">{contest.name}</h3>
          <dl className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-3 gap-y-2 border-t border-line pt-3 text-[13px] text-fog">
            <dt>Starts</dt>
            <dd className="num text-ink-2">{localTime(contest.startTime)}</dd>
            <dt>Ends</dt>
            <dd className="num text-ink-2">{localTime(contest.endTime)}</dd>
            <dt>Duration</dt>
            <dd className="num text-ink-2">{formatDuration(contest.durationSeconds)}</dd>
          </dl>
          <a
            href={contest.url}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex min-h-9 w-fit items-center gap-1 text-sm font-medium text-violet-soft hover:underline"
          >
            Open contest<span className="sr-only"> {contest.name} in a new tab</span>
            <ArrowUpRight aria-hidden className="size-4" />
          </a>
        </article>
      ))}
    </div>
  );
}
