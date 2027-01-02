"use client";

import { memo, useEffect, useMemo, useRef, useState } from "react";
import { X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Select } from "@/components/ui/field";
import { canonicalTimezoneId, comparisonTimezoneOptions, dayKey, formatDayLong, formatDuration, formatNumericOffset, formatTime, isValidTimezone, loadComparisonTimezones, saveComparisonTimezones, timezoneIdentity } from "@/lib/time";
import type { ContestDTO } from "@/types/contest";

const STORAGE_KEY = "contestx:calendar:comparison-timezones:v1";
const MAX_COMPARISON_ZONES = 3;
let inMemoryComparisonZones: string[] = [];
let comparisonStorageDirty = false;

function displayZone(timezone: string) {
  return timezone.replace(/_/g, " ");
}

export const TimezoneComparison = memo(function TimezoneComparison({ contest, viewerTimezone }: { contest: ContestDTO; viewerTimezone: string }) {
  const [comparisonZones, setComparisonZones] = useState<string[]>([]);
  const [ready, setReady] = useState(false);
  const [shouldPersist, setShouldPersist] = useState(false);
  const timezoneSelect = useRef<HTMLSelectElement>(null);

  useEffect(() => {
    let zones: string[];
    if (comparisonStorageDirty) {
      zones = loadComparisonTimezones(() => JSON.stringify(inMemoryComparisonZones), viewerTimezone, MAX_COMPARISON_ZONES);
      setShouldPersist(true);
    } else {
      try {
        const saved = window.localStorage.getItem(STORAGE_KEY);
        zones = loadComparisonTimezones(() => saved, viewerTimezone, MAX_COMPARISON_ZONES);
        inMemoryComparisonZones = zones;
        setShouldPersist(false);
      } catch {
        zones = loadComparisonTimezones(() => JSON.stringify(inMemoryComparisonZones), viewerTimezone, MAX_COMPARISON_ZONES);
        setShouldPersist(false);
      }
    }
    setComparisonZones(zones);
    setReady(true);
  }, [viewerTimezone]);

  useEffect(() => {
    if (ready && shouldPersist) {
      inMemoryComparisonZones = [...comparisonZones];
      comparisonStorageDirty = !saveComparisonTimezones((value) => window.localStorage.setItem(STORAGE_KEY, value), comparisonZones);
    }
  }, [comparisonZones, ready, shouldPersist]);

  const options = useMemo(() => comparisonTimezoneOptions(viewerTimezone, comparisonZones), [comparisonZones, viewerTimezone]);
  const zones = [viewerTimezone, ...comparisonZones];
  const zoneKey = zones.join("|");

  const [pendingZone, setPendingZone] = useState("");

  function addZone() {
    const timezone = pendingZone;
    if (!timezone || !isValidTimezone(timezone) || zones.some((zone) => timezoneIdentity(zone) === timezoneIdentity(timezone)) || zones.length > MAX_COMPARISON_ZONES) return;
    const next = [...comparisonZones, canonicalTimezoneId(timezone)].slice(0, MAX_COMPARISON_ZONES);
    inMemoryComparisonZones = next;
    comparisonStorageDirty = true;
    setShouldPersist(true);
    setComparisonZones(next);
    setPendingZone("");
  }

  function removeZone(timezone: string) {
    const next = comparisonZones.filter((zone) => timezoneIdentity(zone) !== timezoneIdentity(timezone));
    inMemoryComparisonZones = next;
    comparisonStorageDirty = true;
    setShouldPersist(true);
    setComparisonZones(next);
    requestAnimationFrame(() => timezoneSelect.current?.focus());
  }

  const rows = useMemo(() => zoneKey.split("|").map((timezone) => {
    const start = new Date(contest.startTime);
    const end = new Date(contest.endTime);
    const startDate = formatDayLong(start, timezone);
    const endDate = formatDayLong(end, timezone);
    const startTime = formatTime(start, timezone);
    const endTime = formatTime(end, timezone);
    const startOffset = formatNumericOffset(timezone, start);
    const endOffset = formatNumericOffset(timezone, end);
    const elapsedSeconds = Math.max(0, Math.round((end.getTime() - start.getTime()) / 1000));
    return { timezone, startDate, endDate, startTime, endTime, startOffset, endOffset, elapsedSeconds, changedDay: dayKey(start, timezone) !== dayKey(end, timezone) };
  }), [contest.startTime, contest.endTime, zoneKey]);

  return (
    <section aria-labelledby="timezone-comparison-title" data-storage-ready={ready} className="flex flex-col gap-3 border-t border-line pt-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 id="timezone-comparison-title" className="heading text-base">Compare timezones</h3>
        <Select
          ref={timezoneSelect}
          id="comparison-timezone"
          value={pendingZone}
          onChange={(event) => setPendingZone(event.target.value)}
          className="h-9 w-full sm:w-auto sm:min-w-48"
          aria-label="Add a timezone to compare"
          aria-describedby="comparison-timezone-help"
          disabled={comparisonZones.length >= MAX_COMPARISON_ZONES}
        >
          <option value="">Choose timezone…</option>
          {comparisonZones.length < MAX_COMPARISON_ZONES && options.map((timezone) => <option key={timezone} value={timezone}>{displayZone(timezone)}</option>)}
        </Select>
        <Button
          type="button"
          variant="secondary"
          size="sm"
          aria-disabled={!pendingZone || comparisonZones.length >= MAX_COMPARISON_ZONES}
          onClick={addZone}
        >
          {comparisonZones.length >= MAX_COMPARISON_ZONES ? "Maximum three added" : "Add timezone"}
        </Button>
      </div>
      <p id="comparison-timezone-help" className="text-xs text-fog">Compare the contest’s local start and end times. Your account timezone and reminders are unaffected.</p>
      <div className="flex flex-col gap-2">
        {rows.map(({ timezone, startDate, endDate, startTime, endTime, startOffset, endOffset, elapsedSeconds, changedDay }, index) => (
          <article key={timezone} className="rounded-[var(--radius-control)] border border-line bg-white/[0.02] p-3" aria-label={displayZone(timezone) + " contest times"}>
            <div className="mb-2 flex items-center justify-between gap-2">
              <h4 className="min-w-0 truncate text-sm font-medium text-ink">{displayZone(timezone)}</h4>
              {index > 0 && (
                <Button type="button" variant="ghost" size="icon" className="size-8 shrink-0" aria-label={"Remove " + displayZone(timezone)} onClick={() => removeZone(timezone)}>
                  <X className="size-4" />
                </Button>
              )}
            </div>
            <dl className="grid grid-cols-2 gap-3 text-xs">
              <div className="min-w-0">
                <dt className="text-fog">Starts</dt>
                <dd className="mt-0.5 break-words text-ink-2">{startDate}</dd>
                <dd className="num mt-1 text-sm text-ink">{startTime} <span className="text-xs text-fog">{startOffset}</span></dd>
              </div>
              <div className="min-w-0">
                <dt className="text-fog">Ends</dt>
                <dd className="mt-0.5 break-words text-ink-2">{endDate}</dd>
                <dd className="num mt-1 text-sm text-ink">{endTime} <span className="text-xs text-fog">{endOffset}</span></dd>
              </div>
            </dl>
            <p className="mt-2 text-xs text-fog">Elapsed duration {formatDuration(elapsedSeconds)}</p>
            {changedDay && <p className="mt-2 text-xs text-fog">The contest ends on a different local date.</p>}
            <p className="sr-only">
              {displayZone(timezone)}: starts {startDate} at {startTime} {startOffset}; ends {endDate} at {endTime} {endOffset}; elapsed duration {formatDuration(elapsedSeconds)}
              {changedDay ? ", on a different local calendar day" : ""}.
            </p>
          </article>
        ))}
      </div>
      {comparisonZones.length === MAX_COMPARISON_ZONES && <p className="text-xs text-fog">You can compare up to three additional timezones.</p>}
    </section>
  );
});
