// Game entry rules that don't need the database, so they can be unit tested:
// labels, cleaning rows before a save, and the archetype matchup board.
import { CATEGORIES, GAME_TYPES, OPP_PLAYER_STATS, OPP_ROLES, findArchetype, matchupNotes, positionFamily } from "../domain";
import type { ArchetypeRef, OppRole, StatCategory } from "../domain";
import type { RosterRow } from "./types";

export interface Game {
  game_id: number;
  season_id: number;
  week: number;
  opponent_team_id: number;
  location: "home" | "away" | "neutral";
  game_type: (typeof GAME_TYPES)[number];
  is_conference_game: boolean;
  is_rivalry_game: boolean;
  weather: string | null;
  my_score: number | null;
  opp_score: number | null;
  overtimes: number;
  my_rank: number | null;
  notes: string | null;
}
/** A game as listed: with the opponent's name and AP rank going in (saved with the scouting). */
export type GameRow = Game & { opponent: string; opp_rank: number | null };
export type GameInput = Omit<Game, "game_id" | "season_id">;

/** A game with everything entered for it, for analysis: scouting (sc), both box scores and key players. */
export type GameFull = GameRow & {
  year: number;
  sc: Record<string, unknown>;
  my: Record<string, number | null>;
  opp: Record<string, number | null>;
  keyPlayers: OppKeyPlayer[];
};

/** One player's line in one game for one stat category. */
export interface LogRow {
  player_id: number;
  player: string;
  game_id: number;
  season_id: number;
  year: number;
  week: number;
  opponent: string;
  stats: Record<string, number>;
}

/** A row of an editable grid: any column, value or blank. */
export type EditRow = Record<string, string | number | null | undefined>;

export type OppKeyPlayer = { role: OppRole["key"]; slot: number; name: string; position: string | null;
  class_year: string | null; overall: number | null; archetype: string | null } & Record<string, unknown>;

export function result(g: Pick<Game, "my_score" | "opp_score">): "W" | "L" | "T" | null {
  if (g.my_score == null || g.opp_score == null) return null;
  return g.my_score > g.opp_score ? "W" : g.my_score < g.opp_score ? "L" : "T";
}

const AT = { home: "vs", away: "@", neutral: "vs (N)" } as const;

export function gameLabel(g: GameRow): string {
  const r = result(g);
  const score = r ? `${r} ${g.my_score}-${g.opp_score}${g.overtimes ? ` (${g.overtimes}OT)` : ""}` : "not played";
  const rank = g.opp_rank ? `#${g.opp_rank} ` : "";
  return `Week ${g.week}: ${AT[g.location]} ${rank}${g.opponent} · ${score}`;
}

export function nextWeek(games: Pick<Game, "week">[]): number {
  return games.length ? Math.min(Math.max(...games.map((g) => g.week)) + 1, 25) : 1;
}

export const roleByKey = (key: string): OppRole => {
  const role = OPP_ROLES.find((r) => r.key === key);
  if (!role) throw new Error(`Unknown role ${key}`);
  return role;
};

export const categoryByKey = (key: string): StatCategory => {
  const cat = CATEGORIES.find((c) => c.key === key);
  if (!cat) throw new Error(`Unknown stat category ${key}`);
  return cat;
};

const blank = (v: unknown) => v === null || v === undefined || (typeof v === "string" && v.trim() === "");
const text = (v: unknown) => (blank(v) ? null : String(v).trim());

function toNumber(v: unknown, isFloat: boolean, label: string): number | null {
  if (blank(v)) return null;
  const n = Number(v);
  if (!Number.isFinite(n)) throw new Error(`${label}: "${v}" isn't a number.`);
  return isFloat ? n : Math.round(n);
}

const oppStatIsFloat = (col: string) => OPP_PLAYER_STATS.find((s) => s.name === col)?.isFloat ?? false;

/** Clean one role's key-player rows for replace_opp_key_players. Array order becomes the slot. */
export function prepareKeyPlayers(role: OppRole, rows: EditRow[]): Record<string, unknown>[] {
  const statCols = [...role.seasonCols, ...role.gameCols];
  const out: Record<string, unknown>[] = [];
  for (const r of rows) {
    const name = text(r.name);
    const hasData = !blank(r.overall) || !blank(r.archetype) || statCols.some((c) => !blank(r[c]));
    if (!name) {
      if (hasData) throw new Error(`${role.label}: every row with numbers needs a name.`);
      continue;
    }
    const row: Record<string, unknown> = {
      name, position: text(r.position), class_year: text(r.class_year),
      overall: toNumber(r.overall, false, `${name} OVR`), archetype: text(r.archetype),
    };
    for (const c of statCols) row[c] = toNumber(r[c], oppStatIsFloat(c), `${name} ${c}`);
    out.push(row);
  }
  return out;
}

/** Column pairs where the first can't be more than the second (completions ≤ attempts, ...). */
const MADE_OF = [["completions", "attempts"], ["fg_made", "fg_attempts"], ["xp_made", "xp_attempts"]] as const;

/** Clean one category's box score for replace_player_game_stats: blanks count as 0. */
export function preparePlayerStats(cat: StatCategory, rows: EditRow[], idFor: (label: string) => number | undefined) {
  const seen = new Set<number>();
  const out: Record<string, number>[] = [];
  for (const r of rows) {
    const label = text(r.player);
    if (!label) {
      if (cat.columns.some((c) => !blank(r[c.name]))) throw new Error(`${cat.label}: pick a player for every row with numbers.`);
      continue;
    }
    const playerId = idFor(label);
    if (playerId === undefined) throw new Error(`${cat.label}: "${label}" isn't on the roster.`);
    if (seen.has(playerId)) throw new Error(`${label} appears twice in ${cat.label}. Combine the rows into one.`);
    seen.add(playerId);
    const row: Record<string, number> = { player_id: playerId };
    for (const c of cat.columns) {
      const n = toNumber(r[c.name], c.isFloat, `${label} ${c.label}`) ?? 0;
      if (n < 0 && !/yards|long/.test(c.name)) throw new Error(`${label}: ${c.label} can't be negative.`);
      row[c.name] = n;
    }
    // The database also checks these; saying it here names the player and the columns.
    for (const [made, tried] of MADE_OF) {
      if (made in row && row[made] > row[tried]) {
        const lab = (n: string) => cat.columns.find((c) => c.name === n)?.label ?? n;
        throw new Error(`${label}: ${lab(made)} (${row[made]}) is more than ${lab(tried)} (${row[tried]}).`);
      }
    }
    out.push(row);
  }
  return out;
}

export const playerLabel = (p: Pick<RosterRow, "first_name" | "last_name" | "position" | "jersey">) =>
  `${p.first_name} ${p.last_name} · ${p.position}${p.jersey != null ? ` #${p.jersey}` : ""}`;

// --- Archetype matchup board --------------------------------------------------
export interface BoardNote {
  headline: string;
  why: string;
  counters: string;
  yourCounters: string[];
  heBeats: string;
  yourAtRisk: string[];
}
export interface BoardEntry { player: OppKeyPlayer; notes: BoardNote[] }

const refLabel = (r: ArchetypeRef) => `${r[0]} ${r[1]}`;

/** For each opponent key player with an archetype: who on your roster counters him, and who he beats. */
export function matchupBoard(keyPlayers: OppKeyPlayer[], roster: RosterRow[]): BoardEntry[] {
  const byArch = new Map<string, string[]>();
  const best = [...roster].sort((a, b) => (b.overall ?? -1) - (a.overall ?? -1));
  for (const p of best) {
    const family = positionFamily(p.position);
    if (!family || !p.archetype || !findArchetype(p.position, p.archetype)) continue;
    const key = `${family} ${p.archetype}`;
    byArch.set(key, [...(byArch.get(key) ?? []), `${p.first_name} ${p.last_name}${p.overall != null ? ` (${p.overall})` : ""}`]);
  }
  const players = (refs: ArchetypeRef[]) => [...new Set(refs.flatMap((r) => byArch.get(refLabel(r)) ?? []))];
  return keyPlayers
    .map((kp) => ({
      player: kp,
      notes: matchupNotes(kp.position, kp.archetype).map((n) => ({
        headline: n.headline, why: n.why,
        counters: n.counters.map(refLabel).join(", "), yourCounters: players(n.counters),
        heBeats: n.beatenByHim.map(refLabel).join(", "), yourAtRisk: players(n.beatenByHim),
      })),
    }))
    .filter((e) => e.notes.length > 0);
}
