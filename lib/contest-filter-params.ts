import { DEFAULT_FILTERS, type ContestFilters, type DurationFilter } from "@/lib/filter-contests";
import { PLATFORMS, type ContestPhase, type PlatformId } from "@/types/contest";

export function readFilters(sp: URLSearchParams): ContestFilters {
  const platforms = sp.get("platform")?.split(",").filter((p): p is PlatformId => (PLATFORMS as readonly string[]).includes(p)) ?? [];
  const phases = sp.get("status")?.split(",").filter((p): p is ContestPhase => ["upcoming", "ongoing", "ended"].includes(p)) ?? [];
  const duration = sp.get("duration");
  return {
    platforms: platforms.length ? platforms : DEFAULT_FILTERS.platforms,
    phases: phases.length ? phases : DEFAULT_FILTERS.phases,
    range: (["any", "today", "7d", "30d"].includes(sp.get("range") ?? "") ? sp.get("range") : "any") as ContestFilters["range"],
    duration: (["1h", "2h", "3h"].includes(duration ?? "") ? duration : "any") as DurationFilter,
    query: sp.get("q") ?? "",
    sort: (["soonest", "latest", "platform"].includes(sp.get("sort") ?? "") ? sp.get("sort") : "soonest") as ContestFilters["sort"],
    savedOnly: sp.get("saved") === "1",
  };
}

/** Shared serialization for the explorer URL and filtered-link sharing. */
export function serializeFilters(f: ContestFilters, view: string): URLSearchParams {
  const sp = new URLSearchParams();
  if (f.platforms.length !== PLATFORMS.length) sp.set("platform", f.platforms.join(","));
  if (f.phases.join() !== DEFAULT_FILTERS.phases.join()) sp.set("status", f.phases.join(","));
  if (f.range !== "any") sp.set("range", f.range);
  if (f.duration !== "any") sp.set("duration", f.duration);
  if (f.query) sp.set("q", f.query);
  if (f.sort !== "soonest") sp.set("sort", f.sort);
  if (f.savedOnly) sp.set("saved", "1");
  if (view !== "list") sp.set("view", view);
  return sp;
}
