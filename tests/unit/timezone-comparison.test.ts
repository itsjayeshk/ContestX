// @vitest-environment jsdom

import { afterEach, describe, expect, it } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import { createElement } from "react";
import { TimezoneComparison } from "@/components/calendar/timezone-comparison";
import type { ContestDTO } from "@/types/contest";

afterEach(() => {
  cleanup();
  window.localStorage.clear();
});

describe("timezone comparison rendering", () => {
  it("shows both repeated fall-back times, their instant-specific offsets, and one elapsed hour", () => {
    const contest: ContestDTO = {
      id: "dst-fall-back",
      platform: "CODEFORCES",
      name: "Fall-back fixture",
      url: "https://codeforces.com/contests",
      startTime: "2026-11-01T05:30:00Z",
      endTime: "2026-11-01T06:30:00Z",
      durationSeconds: 3600,
      division: null,
      kind: null,
      cancelled: false,
      scheduleChangedAt: null,
      previousStartTime: null,
      isSample: true,
      lastFetchedAt: "2026-01-01T00:00:00Z",
    };

    render(createElement(TimezoneComparison, { contest, viewerTimezone: "America/New_York" }));
    const row = screen.getByRole("article", { name: "America/New York contest times" });

    expect(row.textContent).toMatch(/01:30\s+UTC-04:00/);
    expect(row.textContent).toMatch(/01:30\s+UTC-05:00/);
    expect(row.textContent).toContain("Elapsed duration 1h");
    expect(new Date(contest.endTime).getTime() - new Date(contest.startTime).getTime()).toBe(3_600_000);
  });
});
