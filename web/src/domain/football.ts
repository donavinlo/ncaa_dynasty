import type { ClassYear } from "./types";

/** Class for next season, or null if the player is out of eligibility.
 * FR -> SO -> JR -> SR -> (gone). Redshirting adds "RS " once and keeps the same base class. */
export function nextClassYear(classYear: ClassYear, redshirting: boolean): ClassYear | null {
  const isRs = classYear.startsWith("RS ");
  const base = classYear.replace(/^RS /, "");
  if (redshirting && !isRs) return `RS ${base}` as ClassYear;
  const order = ["FR", "SO", "JR", "SR"];
  const i = order.indexOf(base);
  if (i < 0) throw new Error(`Unknown class year: ${classYear}`);
  if (i === order.length - 1) return null;
  return (isRs ? `RS ${order[i + 1]}` : order[i + 1]) as ClassYear;
}

/** "31:24" -> 1884 seconds. Blank -> null. */
export function parseMmss(text: string | null | undefined): number | null {
  if (text == null || !text.trim()) return null;
  const m = /^(\d+):(\d+)$/.exec(text.trim());
  if (!m) throw new Error(`Time must look like MM:SS, got "${text}"`);
  const [minutes, seconds] = [Number(m[1]), Number(m[2])];
  if (seconds >= 60) throw new Error(`Seconds must be < 60, got "${text}"`);
  return minutes * 60 + seconds;
}

export function formatMmss(seconds: number | null | undefined): string {
  if (seconds == null || Number.isNaN(seconds)) return "";
  const s = Math.trunc(seconds);
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
}

/** NCAA passer efficiency rating, rounded to 0.1. Null with no attempts. */
export function passerRating(cmp: number, att: number, yds: number, td: number, ints: number): number | null {
  if (!att) return null;
  return Math.round(((8.4 * yds + 330 * td + 100 * cmp - 200 * ints) / att) * 10) / 10;
}

/** Bucket a national rank (1 = best) for split analysis. */
export function rankBucket(rank: number | null | undefined): string {
  if (rank == null) return "Unknown";
  if (rank <= 25) return "1-25";
  if (rank <= 50) return "26-50";
  if (rank <= 100) return "51-100";
  return "101+";
}

export function overallBucket(ovr: number | null | undefined): string {
  if (ovr == null) return "Unknown";
  if (ovr >= 90) return "90+";
  if (ovr >= 85) return "85-89";
  if (ovr >= 80) return "80-84";
  return "<80";
}
