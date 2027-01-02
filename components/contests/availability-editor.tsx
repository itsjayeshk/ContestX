"use client";
import { CalendarClock, Plus, X } from "lucide-react";
import { useId, useMemo, useRef, useState } from "react";
import { flushSync } from "react-dom";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty";
import { FieldError, Input, Label, Select } from "@/components/ui/field";
import { Switch } from "@/components/ui/switch";
import { useContests } from "@/components/providers/contests-provider";
import { WEEKDAYS, windowError, type Availability, type AvailabilityDay, type AvailabilityWindow } from "@/lib/availability";
import { cn } from "@/lib/cn";
import { listTimezones } from "@/lib/time";

const TOGGLE_ID = "availability-toggle";
const PANEL_ID = "availability";

interface EditorProps {
  value: Availability;
  /** Null resets everything. */
  onChange: (next: Availability | null) => void;
  /** How many contests the other filters leave, and how many of those fit. */
  total: number;
  fitting: number;
}

/** Button in the filter bar with the panel it opens, which takes the next full row. */
export function AvailabilityEditor(props: EditorProps) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button
        id={TOGGLE_ID}
        size="sm"
        aria-expanded={open}
        aria-controls={open ? PANEL_ID : undefined}
        onClick={() => setOpen(!open)}
        className={cn(props.value.enabled && "border-violet/50 bg-violet/15 hover:bg-violet/20")}
      >
        <CalendarClock aria-hidden />
        Weekly availability{props.value.enabled && ": on"}
      </Button>
      {open && <Panel {...props} />}
    </>
  );
}

function Panel({ value, onChange, total, fitting }: EditorProps) {
  const { timezone } = useContests();
  // Browsers may list a zone under another name, so the one of the page and the chosen one come first.
  const zones = useMemo(() => [...new Set([timezone, value.timezone, ...listTimezones()])], [timezone, value.timezone]);

  return (
    <section id={PANEL_ID} aria-label="Weekly availability" className="panel order-last mt-2 flex w-full flex-col gap-5 p-4 sm:p-5">
      <div className="flex items-start justify-between gap-6">
        <div>
          <label htmlFor="availability-enabled" className="text-sm text-ink">
            Only show contests that fit my week
          </label>
          <p id="availability-hint" className="mt-0.5 text-[13px] text-fog">
            A contest has to be inside your hours from start to end.
          </p>
        </div>
        <Switch
          id="availability-enabled"
          aria-describedby="availability-hint"
          checked={value.enabled}
          onCheckedChange={(enabled) => onChange({ ...value, enabled })}
        />
      </div>

      <div className="flex flex-col gap-2 sm:max-w-xs">
        <Label htmlFor="availability-timezone">Timezone of these hours</Label>
        <Select id="availability-timezone" value={value.timezone} onChange={(e) => onChange({ ...value, timezone: e.target.value })}>
          {zones.map((z) => (
            <option key={z} value={z}>
              {z.replace(/_/g, " ")}
            </option>
          ))}
        </Select>
      </div>

      <div className="grid gap-x-10 lg:grid-cols-2">
        {WEEKDAYS.map((name, i) => (
          <DayHours
            key={name}
            name={name}
            nextName={WEEKDAYS[(i + 1) % WEEKDAYS.length]}
            value={value.days[i]}
            onChange={(day) => onChange({ ...value, days: value.days.map((d, j) => (j === i ? day : d)) })}
          />
        ))}
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <p role="status" className="text-[13px] text-fog num">
          {value.enabled ? `Contests that fit your week: ${fitting} of ${total}.` : "Off. Your hours do not change the list."}
        </p>
        <Button size="sm" aria-describedby="availability-storage" onClick={() => onChange(null)}>
          Reset availability
        </Button>
        <p id="availability-storage" className="w-full text-[13px] text-fog">
          Your hours are saved in this browser and stay here after you sign out. On a shared computer, use Reset availability before you leave.
        </p>
      </div>
    </section>
  );
}

function DayHours({ name, nextName, value, onChange }: { name: string; nextName: string; value: AvailabilityDay; onChange: (day: AvailabilityDay) => void }) {
  const id = useId();
  const list = useRef<HTMLUListElement>(null);
  const addButton = useRef<HTMLButtonElement>(null);
  const setWindow = (index: number, patch: Partial<AvailabilityWindow>) =>
    onChange({ ...value, windows: value.windows.map((w, i) => (i === index ? { ...w, ...patch } : w)) });

  const add = () => {
    flushSync(() => onChange({ ...value, windows: [...value.windows, { start: "18:00", end: "22:00" }] }));
    list.current?.querySelector<HTMLInputElement>("li:last-child input")?.focus();
  };
  const remove = (index: number) => {
    // The button that has the focus goes away with its row.
    addButton.current?.focus();
    onChange({ ...value, windows: value.windows.filter((_, i) => i !== index) });
  };

  return (
    <fieldset className="min-w-0 border-t border-line py-3">
      <legend className="float-left text-sm leading-8 text-ink">{name}</legend>
      <div className="flex min-h-8 items-center justify-end gap-3">
        {!value.allDay && (
          <Button ref={addButton} size="sm" variant="ghost" onClick={add}>
            <Plus aria-hidden />
            <span>
              Add<span className="max-[359px]:sr-only"> hours</span>
            </span>
          </Button>
        )}
        <label htmlFor={`${id}-all-day`} className="whitespace-nowrap text-[13px] text-fog">
          All day
        </label>
        <Switch id={`${id}-all-day`} checked={value.allDay} onCheckedChange={(allDay) => onChange({ ...value, allDay })} />
      </div>
      {!value.allDay && value.windows.length > 0 && (
        <ul ref={list} className="mt-2 flex flex-col gap-3">
          {value.windows.map((w, i) => {
            const error = windowError(w);
            const note = error ? undefined : w.end === "00:00" ? "Ends at midnight." : w.end < w.start ? `Ends on ${nextName}.` : undefined;
            const noteId = `${id}-note-${i}`;
            return (
              <li key={i} className="relative">
                <div className="flex items-end gap-2">
                  {(["start", "end"] as const).map((field) => (
                    <label key={field} className="flex min-w-0 flex-1 flex-col gap-1 text-[13px] text-fog sm:max-w-36">
                      {field === "start" ? "From" : "To"}
                      <Input
                        type="time"
                        value={w[field]}
                        onChange={(e) => setWindow(i, { [field]: e.target.value })}
                        aria-invalid={error?.field === field}
                        aria-describedby={error ? (error.field === field ? noteId : undefined) : field === "end" && note ? noteId : undefined}
                        className="px-2 num"
                      />
                    </label>
                  ))}
                  <Button
                    size="icon"
                    variant="ghost"
                    onClick={() => remove(i)}
                    aria-label={`Remove hours ${i + 1} on ${name}`}
                    // On very narrow screens it moves up next to the labels, so that "06:00 PM" is not cut off.
                    className="mb-0.5 shrink-0 max-[359px]:absolute max-[359px]:-right-2.5 max-[359px]:-top-2.5"
                  >
                    <X aria-hidden />
                  </Button>
                </div>
                <div className="mt-1 empty:hidden">
                  <FieldError id={noteId}>{error?.message}</FieldError>
                  {note && (
                    <p id={noteId} className="text-[13px] text-fog">
                      {note}
                    </p>
                  )}
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </fieldset>
  );
}

/** Shown instead of the list when contests match the other filters but none of them fits. */
export function NothingFits({ onTurnOff }: { onTurnOff: () => void }) {
  return (
    <EmptyState icon={<CalendarClock />} title="Nothing fits your weekly availability">
      <div className="flex flex-col items-start gap-3">
        <span>Contests match the other filters, but none of them is inside your hours from start to end. Add more hours, or turn this filter off.</span>
        <Button
          size="sm"
          onClick={() => {
            // This button goes away with the empty state, so the focus moves to the one that opens the hours.
            document.getElementById(TOGGLE_ID)?.focus();
            onTurnOff();
          }}
        >
          Turn off availability
        </Button>
      </div>
    </EmptyState>
  );
}
