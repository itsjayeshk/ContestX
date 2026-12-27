import { platformName } from "@/lib/platforms";
import type { ContestDTO } from "@/types/contest";

const HEADER = ["Platform", "Name", "Start (UTC)", "End (UTC)", "URL"];

function cell(value: string): string {
  // Spreadsheets run cells that start with these characters as formulas; a leading ' makes them plain text.
  const safe = /^[=+\-@\t\r\n]/.test(value) ? `'${value}` : value;
  return /[",\r\n]/.test(safe) ? `"${safe.replaceAll('"', '""')}"` : safe;
}

/** CSV of the public contest fields, in the order given. Saved and reminder state is left out. */
export function contestsToCsv(list: ContestDTO[]): string {
  const rows = list.map((c) => [platformName(c.platform), c.name, new Date(c.startTime).toISOString(), new Date(c.endTime).toISOString(), c.url]);
  return [HEADER, ...rows].map((row) => row.map(cell).join(",") + "\r\n").join("");
}
