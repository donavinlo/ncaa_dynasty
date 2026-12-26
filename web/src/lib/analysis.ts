// Season, opponent and development analysis. Pure functions over what the api reads, so they're unit tested.
import {
  CLASS_YEARS, DEV_TRAITS, GAME_TYPES, GAME_TYPE_LABELS, POSITION_GROUPS, RATING_PHASES, WEATHER, archetypeLabel,
  overallBucket, rankBucket,
} from "../domain";
import type { RatingRow } from "./api";
import { result } from "./games";
import type { GameFull, OppKeyPlayer } from "./games";
import type { RosterRow } from "./types";

const num = (v: unknown): number | null => (typeof v === "number" && Number.isFinite(v) ? v : null);
const avg = (xs: (number | null)[]) => {
  const v = xs.filter((x): x is number => x !== null);
  return v.length ? Math.round((v.reduce((a, b) => a + b, 0) / v.length) * 10) / 10 : null;
};

export const played = (games: GameFull[]) => games.filter((g) => result(g) !== null);
export const margin = (g: GameFull) => (g.my_score ?? 0) - (g.opp_score ?? 0);
const turnovers = (side: Record<string, number | null>) =>
  side.interceptions_thrown == null && side.fumbles_lost == null ? null
    : (side.interceptions_thrown ?? 0) + (side.fumbles_lost ?? 0);
/** Takeaways minus giveaways. */
export function turnoverMargin(g: GameFull): number | null {
  const mine = turnovers(g.my);
  const theirs = turnovers(g.opp);
  return mine === null || theirs === null ? null : theirs - mine;
}

export function record(games: GameFull[]) {
  const done = played(games);
  const conf = done.filter((g) => g.is_conference_game);
  const count = (gs: GameFull[], r: string) => gs.filter((g) => result(g) === r).length;
  return {
    wins: count(done, "W"), losses: count(done, "L"), ties: count(done, "T"),
    confWins: count(conf, "W"), confLosses: count(conf, "L"),
    ppg: avg(done.map((g) => g.my_score)), papg: avg(done.map((g) => g.opp_score)),
  };
}

// --- Opponent splits -------------------------------------------------------------
export interface Split { label: string; value: (g: GameFull) => string; order?: readonly string[] }

const RANK_ORDER = ["1-25", "26-50", "51-100", "101+", "Unknown"];
const OVR_ORDER = ["90+", "85-89", "80-84", "<80", "Unknown"];
const rankSplit = (label: string, col: string): Split =>
  ({ label, value: (g) => rankBucket(num(g.sc[col])), order: RANK_ORDER });
const ovrSplit = (label: string, f: (g: GameFull) => number | null): Split =>
  ({ label, value: (g) => overallBucket(f(g)), order: OVR_ORDER });
const leaderOvr = (role: string) => (g: GameFull) => g.keyPlayers.find((k) => k.role === role && k.slot === 1)?.overall ?? null;
const yesNo = (b: boolean) => (b ? "Yes" : "No");

export const SPLITS: Split[] = [
  { label: "Opponent offensive style", value: (g) => (g.sc.opp_offense_style as string) || "Unknown" },
  { label: "Opponent defensive style", value: (g) => (g.sc.opp_defense_style as string) || "Unknown" },
  { label: "Opponent ranked?", value: (g) => (g.opp_rank ? "Ranked" : "Unranked"), order: ["Ranked", "Unranked"] },
  rankSplit("Opponent pass defense rank", "opp_def_pass_rank"),
  rankSplit("Opponent rush defense rank", "opp_def_rush_rank"),
  rankSplit("Opponent total defense rank", "opp_def_total_rank"),
  rankSplit("Opponent pass offense rank", "opp_off_pass_rank"),
  rankSplit("Opponent rush offense rank", "opp_off_rush_rank"),
  rankSplit("Opponent SOS rank", "opp_sos_rank"),
  ovrSplit("Opponent defense OVR", (g) => num(g.sc.opp_defense_overall)),
  ovrSplit("Opponent offense OVR", (g) => num(g.sc.opp_offense_overall)),
  ovrSplit("Opponent QB OVR", leaderOvr("passer")),
  ovrSplit("Opponent top rusher OVR", leaderOvr("rusher")),
  { label: "Rivalry game", value: (g) => yesNo(g.is_rivalry_game), order: ["Yes", "No"] },
  { label: "Conference game", value: (g) => yesNo(g.is_conference_game), order: ["Yes", "No"] },
  { label: "Weather", value: (g) => g.weather ?? "Not recorded", order: [...WEATHER, "Not recorded"] },
  { label: "Location", value: (g) => g.location, order: ["home", "away", "neutral"] },
  { label: "Game type", value: (g) => GAME_TYPE_LABELS[g.game_type], order: GAME_TYPES.map((t) => GAME_TYPE_LABELS[t]) },
  { label: "Regular season or postseason", value: (g) => (g.game_type === "regular" ? "Regular season" : "Postseason"),
    order: ["Regular season", "Postseason"] },
  { label: "Season", value: (g) => String(g.year) },
];

export interface SplitRow {
  key: string; games: number; wins: number; losses: number; winPct: number;
  ptsFor: number | null; ptsAgainst: number | null; avgMargin: number | null;
  myPass: number | null; myRush: number | null; oppPass: number | null; oppRush: number | null; toMargin: number | null;
}

export function splitSummary(games: GameFull[], split: Split): SplitRow[] {
  const groups = new Map<string, GameFull[]>();
  for (const g of played(games)) groups.set(split.value(g), [...(groups.get(split.value(g)) ?? []), g]);
  const rows = [...groups].map(([key, gs]) => {
    const wins = gs.filter((g) => result(g) === "W").length;
    return {
      key, games: gs.length, wins, losses: gs.filter((g) => result(g) === "L").length,
      winPct: Math.round((wins / gs.length) * 1000) / 10,
      ptsFor: avg(gs.map((g) => g.my_score)), ptsAgainst: avg(gs.map((g) => g.opp_score)), avgMargin: avg(gs.map(margin)),
      myPass: avg(gs.map((g) => g.my.pass_yards ?? null)), myRush: avg(gs.map((g) => g.my.rush_yards ?? null)),
      oppPass: avg(gs.map((g) => g.opp.pass_yards ?? null)), oppRush: avg(gs.map((g) => g.opp.rush_yards ?? null)),
      toMargin: avg(gs.map(turnoverMargin)),
    };
  });
  const rank = (k: string) => {
    const i = split.order?.indexOf(k) ?? -1;
    return i === -1 ? Number.MAX_SAFE_INTEGER : i;
  };
  return rows.sort((a, b) => rank(a.key) - rank(b.key) || a.key.localeCompare(b.key, undefined, { numeric: true }));
}

// --- Did we slow down their best players? --------------------------------------------
export interface Threat {
  role: "passer" | "rusher" | "receiver"; name: string; overall: number | null;
  ypgEntering: number | null; vsUs: number | null; source: "player" | "team" | null; diff: number | null;
}

/** Their #1 passer, rusher and receiver: yards per game entering vs yards against us. Without the player's own
 * vs-us line, the passer and rusher fall back to their team's passing or rushing yards against us. */
export function threats(g: GameFull): Threat[] {
  const teamGames = (num(g.sc.opp_wins) ?? 0) + (num(g.sc.opp_losses) ?? 0);
  const out: Threat[] = [];
  for (const [role, teamCol] of [["passer", "pass_yards"], ["rusher", "rush_yards"], ["receiver", null]] as const) {
    const k = g.keyPlayers.find((p) => p.role === role && p.slot === 1);
    if (!k) continue;
    const gp = num(k.games) || teamGames || null;
    const ypg = num(k.yards) !== null && gp ? Math.round(((k.yards as number) / gp) * 10) / 10 : null;
    let vs = num(k.vs_yards);
    let source: Threat["source"] = vs !== null ? "player" : null;
    if (vs === null && teamCol && g.opp[teamCol] != null) {
      vs = g.opp[teamCol];
      source = "team";
    }
    out.push({ role, name: k.name, overall: k.overall, ypgEntering: ypg, vsUs: vs, source,
      diff: vs !== null && ypg !== null ? Math.round((vs - ypg) * 10) / 10 : null });
  }
  return out;
}

export interface KeyPlayerResult extends OppKeyPlayer { year: number; week: number; opponent: string; result: string | null;
  ypg: number | null; vsDiff: number | null }

/** Every opponent key player with his game's context, yards per game entering and vs-us difference. */
export function keyPlayerResults(games: GameFull[]): KeyPlayerResult[] {
  return games.flatMap((g) => g.keyPlayers.map((k) => {
    const gp = num(k.games);
    const ypg = num(k.yards) !== null && gp ? Math.round(((k.yards as number) / gp) * 10) / 10 : null;
    const vs = num(k.vs_yards);
    return { ...k, year: g.year, week: g.week, opponent: g.opponent, result: result(g), ypg,
      vsDiff: vs !== null && ypg !== null ? Math.round((vs - ypg) * 10) / 10 : null };
  }));
}

/** How their key players did against you, by archetype. */
export function resultsByArchetype(rows: KeyPlayerResult[]) {
  const groups = new Map<string, KeyPlayerResult[]>();
  for (const r of rows) {
    const label = archetypeLabel(r.position, r.archetype);
    if (label) groups.set(label, [...(groups.get(label) ?? []), r]);
  }
  return [...groups].map(([archetype, rs]) => {
    const decided = rs.filter((r) => r.result);
    return {
      archetype, players: rs.length,
      winPct: decided.length ? Math.round((decided.filter((r) => r.result === "W").length / decided.length) * 1000) / 10 : null,
      avgVsYards: avg(rs.map((r) => num(r.vs_yards))), avgVsDiff: avg(rs.map((r) => r.vsDiff)),
    };
  }).sort((a, b) => b.players - a.players || a.archetype.localeCompare(b.archetype));
}

// --- Team records ---------------------------------------------------------------------
export const TEAM_RECORDS: { title: string; value: (g: GameFull) => number | null; lowest?: boolean }[] = [
  { title: "Most points scored", value: (g) => g.my_score },
  { title: "Biggest win margin", value: margin },
  { title: "Most total yards", value: (g) => g.my.total_yards ?? null },
  { title: "Most rushing yards", value: (g) => g.my.rush_yards ?? null },
  { title: "Most passing yards", value: (g) => g.my.pass_yards ?? null },
  { title: "Fewest points allowed", value: (g) => g.opp_score, lowest: true },
  { title: "Fewest yards allowed", value: (g) => g.opp.total_yards ?? null, lowest: true },
];

export function teamRecord(games: GameFull[], rec: (typeof TEAM_RECORDS)[number], n = 3) {
  return played(games)
    .filter((g) => rec.value(g) !== null)
    .sort((a, b) => (rec.lowest ? rec.value(a)! - rec.value(b)! : rec.value(b)! - rec.value(a)!) || a.year - b.year || a.week - b.week)
    .slice(0, n);
}

// --- Development ----------------------------------------------------------------------
export interface ProgressionRow {
  player_id: number; player: string; year: number; season_id: number; position: string; positionGroup: string;
  class_year: string; dev_trait: string | null; archetype: string | null; archetypeLabel: string | null;
  recruit_stars: number | null; seasonNumber: number;
  ovrPre: number | null; ovrMid: number | null; ovrPost: number | null;
  startOvr: number | null; endOvr: number | null; inSeasonGain: number | null; yoyChange: number | null; careerGain: number | null;
}

/**
 * One row per player-season. start = preseason snapshot, else the roster OVR; end = the latest snapshot that season
 * (post > mid > pre), else the roster OVR. yoy compares start with the previous season's start.
 */
export function ovrProgression(roster: RosterRow[], overall: RatingRow[]): ProgressionRow[] {
  const snap = new Map(overall.map((r) => [`${r.player_id}-${r.season_id}-${r.phase}`, r.value]));
  const byPlayer = new Map<number, RosterRow[]>();
  for (const r of roster) byPlayer.set(r.player_id, [...(byPlayer.get(r.player_id) ?? []), r]);
  const out: ProgressionRow[] = [];
  for (const seasons of byPlayer.values()) {
    seasons.sort((a, b) => a.year - b.year);
    let prevStart: number | null = null;
    let firstStart: number | null = null;
    seasons.forEach((r, i) => {
      const [pre, mid, post] = RATING_PHASES.map((p) => snap.get(`${r.player_id}-${r.season_id}-${p}`) ?? null);
      const startOvr = pre ?? r.overall;
      const endOvr = post ?? mid ?? pre ?? r.overall;
      if (i === 0) firstStart = startOvr;
      out.push({
        player_id: r.player_id, player: `${r.first_name} ${r.last_name}`, year: r.year, season_id: r.season_id,
        position: r.position, positionGroup: POSITION_GROUPS[r.position], class_year: r.class_year, dev_trait: r.dev_trait,
        archetype: r.archetype, archetypeLabel: archetypeLabel(r.position, r.archetype), recruit_stars: r.recruit_stars,
        seasonNumber: i + 1, ovrPre: pre, ovrMid: mid, ovrPost: post, startOvr, endOvr,
        inSeasonGain: startOvr !== null && endOvr !== null ? endOvr - startOvr : null,
        yoyChange: i > 0 && startOvr !== null && prevStart !== null ? startOvr - prevStart : null,
        careerGain: endOvr !== null && firstStart !== null ? endOvr - firstStart : null,
      });
      prevStart = startOvr;
    });
  }
  return out;
}

export const DEVELOPMENT_DIMS: { label: string; value: (r: ProgressionRow) => string; order?: readonly string[] }[] = [
  { label: "Dev trait", value: (r) => r.dev_trait ?? "Unknown", order: [...DEV_TRAITS, "Unknown"] },
  { label: "Class", value: (r) => r.class_year, order: CLASS_YEARS },
  { label: "Position group", value: (r) => r.positionGroup },
  { label: "Archetype", value: (r) => r.archetypeLabel ?? "Unknown" },
  { label: "Recruit stars", value: (r) => (r.recruit_stars ? `${r.recruit_stars}★` : "Unknown") },
  { label: "Season on roster", value: (r) => String(r.seasonNumber) },
  { label: "Year", value: (r) => String(r.year) },
];

export function development(rows: ProgressionRow[], dim: (typeof DEVELOPMENT_DIMS)[number], metric: "inSeasonGain" | "yoyChange") {
  const groups = new Map<string, number[]>();
  for (const r of rows) {
    const v = r[metric];
    if (v !== null) groups.set(dim.value(r), [...(groups.get(dim.value(r)) ?? []), v]);
  }
  const rank = (k: string) => {
    const i = dim.order?.indexOf(k) ?? -1;
    return i === -1 ? Number.MAX_SAFE_INTEGER : i;
  };
  return [...groups].map(([key, vs]) => ({ key, avg: avg(vs) ?? 0, n: vs.length }))
    .sort((a, b) => rank(a.key) - rank(b.key) || a.key.localeCompare(b.key, undefined, { numeric: true }));
}

// --- Data checks ---------------------------------------------------------------------------
export interface Issue { severity: "error" | "warning" | "info"; check: string; week: number; detail: string }

/** Problems worth fixing in one season's games. Passing and rushing logs come from api.gameLog. */
export function dataChecks(games: GameFull[], passing: { game_id: number; player_id: number; player: string; stats: Record<string, number> }[],
  rushing: typeof passing, roster: RosterRow[]): Issue[] {
  const issues: Issue[] = [];
  const sum = (rows: typeof passing, gameId: number, col: string) =>
    rows.filter((r) => r.game_id === gameId).reduce((a, r) => a + (r.stats[col] ?? 0), 0);
  const has = (rows: typeof passing, gameId: number) => rows.some((r) => r.game_id === gameId);
  const onRoster = new Set(roster.map((r) => `${r.player_id}-${r.season_id}`));
  for (const g of games) {
    const add = (severity: Issue["severity"], check: string, detail: string) => issues.push({ severity, check, week: g.week, detail });
    if (g.my.pass_yards != null && has(passing, g.game_id) && g.my.pass_yards !== sum(passing, g.game_id, "yards")) {
      add("warning", "Team pass yards ≠ sum of player passing yards", `team ${g.my.pass_yards} vs players ${sum(passing, g.game_id, "yards")}`);
    }
    if (g.my.rush_yards != null && has(rushing, g.game_id) && g.my.rush_yards !== sum(rushing, g.game_id, "yards")) {
      add("warning", "Team rush yards ≠ sum of player rushing yards", `team ${g.my.rush_yards} vs players ${sum(rushing, g.game_id, "yards")}`);
    }
    const tds = sum(passing, g.game_id, "touchdowns") + sum(rushing, g.game_id, "touchdowns");
    if (g.my_score !== null && tds * 6 > g.my_score) {
      add("error", "Offensive TDs × 6 is more than the points scored", `score ${g.my_score}, offensive TDs ${tds}`);
    }
    if (g.my_score !== null && !has(passing, g.game_id) && !has(rushing, g.game_id)) {
      add("info", "Final score entered but no player stats yet", "no passing or rushing rows");
    }
    if (g.my_score !== null && Object.keys(g.sc).length === 0) {
      add("info", "Final score entered but no opponent scouting", "scouting missing");
    }
    const strays = [...passing, ...rushing].filter((r) => r.game_id === g.game_id && !onRoster.has(`${r.player_id}-${g.season_id}`));
    for (const name of new Set(strays.map((r) => r.player))) {
      add("error", "Stats for a player not on that season's roster", name);
    }
  }
  const order = { error: 0, warning: 1, info: 2 };
  return issues.sort((a, b) => order[a.severity] - order[b.severity] || a.week - b.week);
}
