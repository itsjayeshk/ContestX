"use client";
import { Download, LayoutGrid, List, SearchX } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { useContests } from "@/components/providers/contests-provider";
import { Segmented } from "@/components/ui/chip";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty";
import { useNow } from "@/hooks/use-now";
import { contestsToCsv } from "@/lib/contests-csv";
import { DEFAULT_FILTERS, filterContests, type ContestFilters } from "@/lib/filter-contests";
import { readFilters, serializeFilters } from "@/lib/contest-filter-params";
import { ContestCard, ContestRow } from "./contest-card";
import { ContestFiltersBar } from "./contest-filters";

const PAGE = 24;

function writeFilters(f: ContestFilters, view: string) {
  const qs = serializeFilters(f, view).toString();
  window.history.replaceState(null, "", qs ? `?${qs}` : window.location.pathname);
}

function downloadCsv(csv: string) {
  // The byte order mark tells Excel the file is UTF-8, so non-English names stay readable.
  const href = URL.createObjectURL(new Blob(["\uFEFF", csv], { type: "text/csv;charset=utf-8" }));
  const link = document.createElement("a");
  link.href = href;
  link.download = "contestx-contests.csv";
  link.click();
  setTimeout(() => URL.revokeObjectURL(href), 0);
}

export function ContestExplorer({ initialParams }: { initialParams: Record<string, string> }) {
  const { contests, timezone, signedIn } = useContests();
  const now = useNow();
  const [filters, setFilters] = useState<ContestFilters>(() => readFilters(new URLSearchParams(initialParams)));
  const [view, setView] = useState<"list" | "grid">(initialParams.view === "grid" ? "grid" : "list");
  const [limit, setLimit] = useState(PAGE);

  useEffect(() => writeFilters(filters, view), [filters, view]);
  useEffect(() => setLimit(PAGE), [filters]);

  // Before hydration use the data's fetch time so server and client agree.
  const ref = now ?? new Date(contests[0]?.lastFetchedAt ?? 0);
  const results = useMemo(() => filterContests(contests, filters, ref, timezone), [contests, filters, ref.getTime() - (ref.getTime() % 60_000), timezone]); // eslint-disable-line react-hooks/exhaustive-deps
  const shown = results.slice(0, limit);

  return (
    <div className="flex flex-col gap-6">
      <ContestFiltersBar value={filters} onChange={setFilters} signedIn={signedIn} resultCount={results.length} />
      <div className="-mt-2 flex items-center justify-end gap-3">
        <Button size="sm" disabled={results.length === 0} onClick={() => downloadCsv(contestsToCsv(results))}>
          <Download aria-hidden />
          Export CSV
        </Button>
        <Segmented
          label="Layout"
          value={view}
          onChange={setView}
          options={[
            { value: "list", label: "List", icon: <List /> },
            { value: "grid", label: "Grid", icon: <LayoutGrid /> },
          ]}
        />
      </div>

      {results.length === 0 ? (
        <EmptyState icon={<SearchX />} title={contests.length === 0 ? "No contests yet" : "Nothing matches these filters"}>
          {contests.length === 0 ? (
            "Schedules appear here once the background worker has fetched them from LeetCode, Codeforces, CodeChef, AtCoder, DMOJ, HackerRank and Kattis."
          ) : (
            <div className="flex flex-col items-start gap-3">
              <span>Try a wider time range, another platform, or include past contests.</span>
              <Button size="sm" onClick={() => setFilters(DEFAULT_FILTERS)}>
                Reset filters
              </Button>
            </div>
          )}
        </EmptyState>
      ) : view === "grid" ? (
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {shown.map((c) => (
            <ContestCard key={c.id} contest={c} />
          ))}
        </div>
      ) : (
        <ul className="panel divide-y divide-line overflow-hidden" aria-label="Contests">
          {shown.map((c) => (
            <ContestRow key={c.id} contest={c} />
          ))}
        </ul>
      )}

      {results.length > limit && (
        <Button variant="secondary" className="self-center" onClick={() => setLimit((l) => l + PAGE)}>
          Show {Math.min(PAGE, results.length - limit)} more
        </Button>
      )}
    </div>
  );
}
