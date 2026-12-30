import { describe, expect, it, vi } from "vitest";
import { posterDetails, posterText, renderPoster, wrapPosterText } from "@/lib/contest-poster";

const contest = {
  name: "Synthetic round · 日本語",
  platform: "ATCODER" as const,
  startTime: "2027-01-02T01:30:00Z",
  durationSeconds: 9000,
  cancelled: false,
  isSample: true,
};

describe("contest poster", () => {
  it("uses the local date and UTC offset at the advertised start, not the device clock", () => {
    const d = posterDetails(contest, "America/New_York");
    expect(d.date).toMatch(/1 January 2027/);
    expect(d.time).toBe("20:30 · America/New_York (UTC-05:00)");
    expect(posterText(d)).toContain(d.time);
    expect(posterText(d)).toContain("2h 30m");
    expect(posterText(d)).toContain("Shared via ContestX");
    expect(posterDetails({ ...contest, startTime: "2027-07-03T01:30:00Z" }, "America/New_York").time).toBe("21:30 · America/New_York (UTC-04:00)");
    expect(posterDetails(contest, "Asia/Kolkata").time).toContain("UTC+05:30");
  });

  it("identifies cancelled and sample rounds and excludes personalized data", () => {
    const extended = { ...contest, cancelled: true, reminder: { secret: "PRIVATE_REMINDER" }, email: "PRIVATE_EMAIL", url: "PRIVATE_URL", notes: "PRIVATE_NOTE", bookmarked: true };
    const d = posterDetails(extended, "UTC");
    expect(d.status).toBe("CANCELLED · SAMPLE DATA");
    expect(posterText(d)).not.toContain("PRIVATE_");
    expect(JSON.stringify(d)).not.toContain("PRIVATE_");
  });

  it("wraps long non-Latin words without breaking grapheme clusters", () => {
    const title = "日本語👩🏽‍💻日本語";
    const measure = (v: string) => Array.from(new Intl.Segmenter(undefined, { granularity: "grapheme" }).segment(v)).length;
    const lines = wrapPosterText(title, 4, measure);
    expect(lines.join("")).toBe(title);
    expect(lines.every(line => measure(line) <= 4)).toBe(true);
    expect(lines.some(line => line.includes("👩🏽‍💻"))).toBe(true);
  });

  it("renders the same date, time and public details as the text", () => {
    const details = posterDetails(contest, "America/New_York");
    const fillText = vi.fn();
    const ctx = { measureText: (s: string) => ({ width: s.length * 10 }), fillText, fillRect: vi.fn() };
    const canvas = { getContext: () => ctx, width: 0, height: 0, toDataURL: () => "data:image/png;base64,abc" };
    expect(renderPoster(canvas as unknown as HTMLCanvasElement, details)).toBe("data:image/png;base64,abc");
    const drawn = fillText.mock.calls.map(call => call[0]).join(" ");
    for (const value of Object.values(details).filter(Boolean)) {
      expect(drawn.toLowerCase()).toContain(value.toLowerCase());
      expect(posterText(details)).toContain(value);
    }
    expect(canvas.width).toBe(1080);
    expect(canvas.height).toBeGreaterThan(800);
  });

  it("reports unavailable canvases and unavailable PNG encoding", () => {
    const d = posterDetails(contest, "UTC");
    expect(() => renderPoster({ getContext: () => null } as unknown as HTMLCanvasElement, d)).toThrow("Canvas is not available");
    const ctx = { measureText: (v: string) => ({ width: v.length }), fillRect: vi.fn(), fillText: vi.fn() };
    const canvas = { getContext: () => ctx, toDataURL: () => "data:," };
    expect(() => renderPoster(canvas as unknown as HTMLCanvasElement, d)).toThrow("PNG export is unavailable");
  });
});
