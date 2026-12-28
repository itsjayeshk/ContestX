"use client";
import { useEffect, useMemo, useState } from "react";
import { emptyAvailability, parseAvailability, serializeAvailability, type Availability } from "@/lib/availability";

const KEY = "contestx.availability";

/**
 * The weekly availability of this browser, kept in localStorage and nowhere else. Setting null resets it.
 * It is read after the first render, which has to match the server. Without storage, for example when it is
 * blocked or full, the hours last until the page is closed.
 */
export function useAvailability(timezone: string): [Availability, (next: Availability | null) => void] {
  const [saved, setSaved] = useState<Availability | null>(null);

  useEffect(() => {
    try {
      setSaved(parseAvailability(window.localStorage.getItem(KEY)));
    } catch {}
  }, []);

  const save = (next: Availability | null) => {
    setSaved(next);
    try {
      // Removed first, so that old hours do not come back when the new ones cannot be saved.
      window.localStorage.removeItem(KEY);
      if (next) window.localStorage.setItem(KEY, serializeAvailability(next));
    } catch {}
  };

  // As long as nothing is set, the timezone of the page is the one to start with.
  const availability = useMemo(() => saved ?? emptyAvailability(timezone), [saved, timezone]);
  return [availability, save];
}
