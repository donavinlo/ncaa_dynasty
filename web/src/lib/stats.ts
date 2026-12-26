// Player stat totals (season, career) and rate stats, from box score rows.
import { passerRating } from "../domain";
import type { StatCategory } from "../domain";
import type { Column } from "../components/DataTable";
import type { LogRow } from "./games";

export interface StatColumnView { name: string; label: string; digits: number }

const ratio = (a: number, b: number, scale = 1) => (b > 0 ? Math.round((a / b) * scale * 10) / 10 : null);

/** Rate stats per category: label, decimals, and how to compute them from totals. */
const DERIVED: Record<string, { name: string; label: string; f: (s: Record<string, number>) => number | null }[]> = {
  passing: [
    { name: "cmp_pct", label: "Cmp %", f: (s) => ratio(s.completions, s.attempts, 100) },
    { name: "yds_per_att", label: "Y/A", f: (s) => ratio(s.yards, s.attempts) },
    { name: "passer_rating", label: "Rating", f: (s) => passerRating(s.completions, s.attempts, s.yards, s.touchdowns, s.interceptions) },
  ],
  rushing: [{ name: "yds_per_carry", label: "YPC", f: (s) => ratio(s.yards, s.attempts) }],
  receiving: [{ name: "yds_per_rec", label: "Y/Rec", f: (s) => ratio(s.yards, s.receptions) }],
  kicking: [
    { name: "fg_pct", label: "FG %", f: (s) => ratio(s.fg_made, s.fg_attempts, 100) },
    { name: "xp_pct", label: "XP %", f: (s) => ratio(s.xp_made, s.xp_attempts, 100) },
  ],
  punting: [{ name: "punt_avg", label: "Avg", f: (s) => ratio(s.punt_yards, s.punts) }],
  returns: [
    { name: "kr_avg", label: "KR avg", f: (s) => ratio(s.kick_return_yards, s.kick_returns) },
    { name: "pr_avg", label: "PR avg", f: (s) => ratio(s.punt_return_yards, s.punt_returns) },
  ],
};

/** Every column to show for a category: the entered ones, then the rate stats. */
export function statColumns(cat: StatCategory): StatColumnView[] {
  return [
    ...cat.columns.map((c) => ({ name: c.name, label: c.label, digits: c.isFloat ? 1 : 0 })),
    ...(DERIVED[cat.key] ?? []).map((d) => ({ name: d.name, label: d.label, digits: 1 })),
  ];
}

export function withDerived(cat: StatCategory, stats: Record<string, number>): Record<string, number | null> {
  const out: Record<string, number | null> = { ...stats };
  for (const d of DERIVED[cat.key] ?? []) out[d.name] = d.f(stats);
  return out;
}

export interface StatLine {
  key: string;
  player_id: number;
  player: string;
  /** Season rows: the year. Career rows: "2026-2029". Game rows: "2026 W3". */
  when: string;
  year: number;
  season_id?: number;
  week?: number;
  opponent?: string;
  games: number;
  seasons?: number;
  stats: Record<string, number | null>;
}

function total(cat: StatCategory, rows: LogRow[]): Record<string, number> {
  const out: Record<string, number> = {};
  for (const c of cat.columns) {
    const values = rows.map((r) => r.stats[c.name] ?? 0);
    const v = c.agg === "max" ? Math.max(...values) : values.reduce((a, b) => a + b, 0);
    out[c.name] = c.isFloat ? Math.round(v * 10) / 10 : v;
  }
  return out;
}

/** One line per game, per player-season, or per player career. */
export function statLines(cat: StatCategory, rows: LogRow[], level: "game" | "season" | "career"): StatLine[] {
  if (level === "game") {
    return rows.map((r) => ({
      key: `${r.player_id}-${r.game_id}`, player_id: r.player_id, player: r.player, when: `${r.year} W${r.week}`,
      year: r.year, season_id: r.season_id, week: r.week, opponent: r.opponent, games: 1, stats: withDerived(cat, r.stats),
    }));
  }
  const groups = new Map<string, LogRow[]>();
  for (const r of rows) {
    const key = level === "season" ? `${r.player_id}-${r.season_id}` : String(r.player_id);
    groups.set(key, [...(groups.get(key) ?? []), r]);
  }
  return [...groups].map(([key, g]) => {
    const years = [...new Set(g.map((r) => r.year))].sort();
    const first = g[0];
    return {
      key, player_id: first.player_id, player: first.player, year: years[years.length - 1],
      when: level === "season" ? String(first.year) : years.length > 1 ? `${years[0]}-${years[years.length - 1]}` : String(years[0]),
      season_id: level === "season" ? first.season_id : undefined,
      games: new Set(g.map((r) => r.game_id)).size, seasons: level === "career" ? years.length : undefined,
      stats: withDerived(cat, total(cat, g)),
    };
  });
}

/** Highest first, blanks last; ties broken by fewer games (the better rate). */
export function topBy(lines: StatLine[], stat: string, n: number): StatLine[] {
  return [...lines]
    .sort((a, b) => (b.stats[stat] ?? -Infinity) - (a.stats[stat] ?? -Infinity) || a.games - b.games)
    .slice(0, n);
}

/** Table columns for stat lines: the given leading columns, then every stat (rate stats included). */
export function statTableColumns(cat: StatCategory, lead: Column<StatLine>[]): Column<StatLine>[] {
  return [...lead, ...statColumns(cat).map((c) => ({ key: c.name, label: c.label, digits: c.digits, value: (r: StatLine) => r.stats[c.name] }))];
}
