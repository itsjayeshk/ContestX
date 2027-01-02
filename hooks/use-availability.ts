"use client";
import { useEffect, useMemo, useState } from "react";
import { emptyAvailability, parseAvailability, serializeAvailability, type Availability } from "@/lib/availability";

/** Every account has its own hours, so the next one that signs in on this device does not get them. */
const keyOf = (accountId: string) => `contestx.availability.${accountId}`;

/** Also for a deleted account, because nobody could reset its hours after that. */
export function forgetAvailability(accountId: string) {
  try {
    window.localStorage.removeItem(keyOf(accountId));
  } catch {}
}

/**
 * The weekly availability of an account in this browser, kept in localStorage and nowhere else. Setting null resets it.
 * It is read after the first render, which has to match the server. Without storage, for example when it is
 * blocked or full, the hours last until the page is closed.
 */
export function useAvailability(accountId: string, timezone: string): [Availability, (next: Availability | null) => void] {
  const [saved, setSaved] = useState<Availability | null>(null);

  useEffect(() => {
    try {
      setSaved(parseAvailability(window.localStorage.getItem(keyOf(accountId))));
    } catch {}
  }, [accountId]);

  const save = (next: Availability | null) => {
    setSaved(next);
    // Removed first, so that old hours do not come back when the new ones cannot be saved.
    forgetAvailability(accountId);
    if (!next) return;
    try {
      window.localStorage.setItem(keyOf(accountId), serializeAvailability(next));
    } catch {}
  };

  // As long as nothing is set, the timezone of the page is the one to start with.
  const availability = useMemo(() => saved ?? emptyAvailability(timezone), [saved, timezone]);
  return [availability, save];
}
