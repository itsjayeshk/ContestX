import { platformName } from "@/lib/platforms";
import { formatDayLong, formatDuration, formatTime, zoneOffsetMinutes } from "@/lib/time";
import type { ContestDTO } from "@/types/contest";

// Deliberately select public fields only. Do not spread the signed-in DTO.
export type PosterContest = Pick<ContestDTO, "name" | "platform" | "startTime" | "durationSeconds" | "cancelled" | "isSample">;

export function posterDetails(contest: PosterContest, timezone: string) {
  const start = new Date(contest.startTime);
  const offset = zoneOffsetMinutes(timezone, start);
  const abs = Math.abs(offset);
  const utcOffset = `UTC${offset < 0 ? "-" : "+"}${String(Math.floor(abs / 60)).padStart(2, "0")}:${String(abs % 60).padStart(2, "0")}`;
  return {
    name: contest.name,
    platform: platformName(contest.platform),
    date: formatDayLong(start, timezone),
    time: `${formatTime(start, timezone)} · ${timezone} (${utcOffset})`,
    duration: formatDuration(contest.durationSeconds),
    status: [contest.cancelled && "CANCELLED", contest.isSample && "SAMPLE DATA"].filter(Boolean).join(" · "),
    attribution: "Shared via ContestX",
  };
}

export type PosterDetails = ReturnType<typeof posterDetails>;

export function posterText(details: PosterDetails): string {
  return [
    details.name,
    details.platform,
    details.status,
    `Date: ${details.date}`,
    `Start: ${details.time}`,
    `Duration: ${details.duration}`,
    details.attribution,
  ].filter(Boolean).join("\n");
}

/** Wrap measured text, including long unspaced titles and grapheme clusters. */
export function wrapPosterText(text: string, maxWidth: number, measure: (value: string) => number): string[] {
  const lines: string[] = [];
  let line = "";
  const segmenter = new Intl.Segmenter(undefined, { granularity: "grapheme" });
  for (const word of text.trim().split(/\s+/u)) {
    const candidate = line ? `${line} ${word}` : word;
    if (measure(candidate) <= maxWidth) {
      line = candidate;
      continue;
    }
    if (line) lines.push(line);
    line = "";
    for (const { segment } of segmenter.segment(word)) {
      if (line && measure(line + segment) > maxWidth) {
        lines.push(line);
        line = "";
      }
      line += segment;
    }
  }
  if (line) lines.push(line);
  return lines;
}

/** All pixels are drawn locally; no remote images, URLs or fonts are fetched. */
export function renderPoster(canvas: HTMLCanvasElement, details: PosterDetails): string {
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Canvas is not available");
  const width = 1080;
  const margin = 72;
  const maxWidth = width - 2 * margin;
  const blocks = [
    { text: details.platform.toUpperCase(), font: "600 32px sans-serif", color: "#9fded8", lineHeight: 42, gap: 24 },
    { text: details.status, font: "700 34px sans-serif", color: "#ffd18a", lineHeight: 44, gap: 22 },
    { text: details.name, font: "700 58px sans-serif", color: "#ffffff", lineHeight: 74, gap: 52 },
    { text: "DATE", font: "600 27px sans-serif", color: "#9fded8", lineHeight: 36, gap: 8 },
    { text: details.date, font: "500 42px sans-serif", color: "#ffffff", lineHeight: 56, gap: 36 },
    { text: "START", font: "600 27px sans-serif", color: "#9fded8", lineHeight: 36, gap: 8 },
    { text: details.time, font: "500 40px sans-serif", color: "#ffffff", lineHeight: 54, gap: 36 },
    { text: "DURATION", font: "600 27px sans-serif", color: "#9fded8", lineHeight: 36, gap: 8 },
    { text: details.duration, font: "500 42px sans-serif", color: "#ffffff", lineHeight: 56, gap: 44 },
    { text: details.attribution, font: "600 34px sans-serif", color: "#bcb4ff", lineHeight: 44, gap: 0 },
  ].filter((block) => block.text).map((block) => {
    ctx.font = block.font;
    return { ...block, lines: wrapPosterText(block.text, maxWidth, (text) => ctx.measureText(text).width) };
  });
  const height = 2 * margin + blocks.reduce((sum, b) => sum + b.lines.length * b.lineHeight + b.gap, 0);
  if (height > 8192) throw new Error("Poster is too long for image export");
  canvas.width = width;
  canvas.height = height;
  ctx.fillStyle = "#141b2e";
  ctx.fillRect(0, 0, width, height);
  ctx.fillStyle = "#9fded8";
  ctx.fillRect(0, 0, width, 12);
  ctx.textBaseline = "top";
  ctx.textAlign = "left";
  let y = margin;
  for (const block of blocks) {
    ctx.font = block.font;
    ctx.fillStyle = block.color;
    for (const line of block.lines) {
      ctx.fillText(line, margin, y);
      y += block.lineHeight;
    }
    y += block.gap;
  }
  const url = canvas.toDataURL("image/png");
  if (!url.startsWith("data:image/png;base64,")) throw new Error("PNG export is unavailable");
  return url;
}
