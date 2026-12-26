// The web app's stats and analysis must give the same numbers as the Streamlit app it replaces.
// Builds the demo dynasty, loads it into the Supabase schema, and compares the TypeScript results with the
// Python ones on the same data. Needs uv, so it is skipped where uv isn't installed.
import type { PGlite } from "@electric-sql/pglite";
import { execFileSync, spawnSync } from "node:child_process";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { beforeAll, describe, expect, it } from "vitest";
import { CATEGORIES } from "../src/domain";
import type { RatingRow } from "../src/lib/api";
import { SPLITS, ovrProgression, record, splitSummary } from "../src/lib/analysis";
import type { GameFull, LogRow, OppKeyPlayer } from "../src/lib/games";
import { statLines } from "../src/lib/stats";
import type { RosterRow } from "../src/lib/types";
import { freshDb } from "./db";

const ROOT = join(import.meta.dirname, "..", "..");
const hasUv = spawnSync("uv", ["--version"]).status === 0;
const uv = (args: string[]) => execFileSync("uv", ["run", "--project", ROOT, ...args], { cwd: ROOT, encoding: "utf8",
  maxBuffer: 64 * 1024 * 1024 });

type Py = {
  stats: Record<string, Record<string, Record<string, number | null>[]>>;
  progression: Record<string, number | null>[];
  record: Record<string, number | null>;
  splits: Record<string, Record<string, number | string>[]>;
};

let db: PGlite;

/** Python rounds halves to even (45.25 → 45.2), JavaScript up (45.3): allow that last-digit difference. */
function near(actual: number | null | undefined, expected: number | null | undefined, what: string) {
  if (expected == null) return expect(actual ?? null, what).toBeNull();
  expect(Math.abs((actual ?? NaN) - expected), `${what}: ${actual} vs ${expected}`).toBeLessThanOrEqual(0.1 + 1e-9);
}
let py: Py;

const PY = (dbPath: string) => `
import json
from dynasty import analysis, db, domain, queries
conn = db.connect(${JSON.stringify(dbPath)})
out = {"stats": {}, "splits": {}}
for key in domain.CATEGORIES:
    out["stats"][key] = {lvl: json.loads(queries.player_stats(conn, key, lvl).to_json(orient="records"))
                         for lvl in ("season", "career")}
out["progression"] = json.loads(queries.ovr_progression(conn).to_json(orient="records"))
last = int(queries.seasons(conn).season_id.max())
out["record"] = queries.record(queries.games(conn, last))
out["last_season"] = last
games = queries.games(conn)
for label in ("Opponent offensive style", "Opponent pass defense rank", "Opponent QB OVR", "Location"):
    out["splits"][label] = json.loads(analysis.split_summary(games, analysis.SPLIT_DIMENSIONS[label]).to_json(orient="records"))
print(json.dumps(out, default=float))
`;

async function logRows(table: string): Promise<LogRow[]> {
  const { rows } = await db.query<Record<string, unknown>>(`
    select s.*, g.week, g.season_id, se.year, t.name as opponent, p.first_name || ' ' || p.last_name as player
    from public.${table} s join public.game g using (game_id) join public.season se using (season_id)
    join public.team t on t.team_id = g.opponent_team_id join public.player p on p.player_id = s.player_id`);
  return rows.map((r) => ({
    player_id: r.player_id as number, player: r.player as string, game_id: r.game_id as number, season_id: r.season_id as number,
    year: r.year as number, week: r.week as number, opponent: r.opponent as string,
    stats: Object.fromEntries(Object.entries(r).filter(([k, v]) => typeof v === "number" && !["player_id", "game_id", "week", "season_id", "year"].includes(k))) as Record<string, number>,
  }));
}

/** The same shape api.allGames builds from the Supabase response. */
async function gamesFull(seasonId?: number): Promise<GameFull[]> {
  const q = async <T,>(sql: string) => (await db.query<T>(sql)).rows;
  const games = await q<Record<string, unknown>>(`select g.*, se.year, t.name as opponent from public.game g
    join public.season se using (season_id) join public.team t on t.team_id = g.opponent_team_id
    ${seasonId ? `where g.season_id = ${seasonId}` : ""} order by se.year, g.week`);
  const sc = await q<Record<string, unknown>>("select * from public.game_opponent_scouting");
  const ts = await q<Record<string, number | null> & { side: string; game_id: number }>("select * from public.team_game_stats");
  const kp = await q<OppKeyPlayer & { game_id: number }>("select * from public.opp_key_player order by slot");
  return games.map((g) => {
    const s = sc.find((x) => x.game_id === g.game_id) ?? {};
    return {
      ...(g as unknown as GameFull), opp_rank: (s.opp_rank as number | null) ?? null, sc: s,
      my: ts.find((t) => t.game_id === g.game_id && t.side === "my") ?? {},
      opp: ts.find((t) => t.game_id === g.game_id && t.side === "opp") ?? {},
      keyPlayers: kp.filter((k) => k.game_id === g.game_id),
    };
  });
}

describe.skipIf(!hasUv)("same numbers as the Streamlit app", () => {
  beforeAll(async () => {
    const dir = mkdtempSync(join(tmpdir(), "dynasty-parity-"));
    const dbPath = join(dir, "demo.db");
    uv(["python", "-c", `from pathlib import Path; from dynasty import demo; demo.build(Path(${JSON.stringify(dbPath)}))`]);
    db = await freshDb();
    await db.exec(uv(["python", "scripts/sqlite_to_supabase_sql.py", dbPath]));
    py = JSON.parse(uv(["python", "-c", PY(dbPath)]));
  }, 180_000);

  it("season and career totals and rate stats, every category", async () => {
    for (const cat of CATEGORIES) {
      const rows = await logRows(`player_game_${cat.key}`);
      for (const level of ["season", "career"] as const) {
        const ts = statLines(cat, rows, level);
        const expected = py.stats[cat.key][level];
        expect(ts.length, `${cat.key} ${level} rows`).toBe(expected.length);
        for (const e of expected) {
          const t = ts.find((x) => x.player_id === e.player_id && (level === "career" || x.year === e.year))!;
          expect(t, `${cat.key} ${level} player ${e.player_id}`).toBeDefined();
          expect(t.games).toBe(e.games);
          for (const [k, v] of Object.entries(e)) {
            if (k in t.stats) near(t.stats[k], v, `${cat.key} ${level} ${e.player_id} ${k}`);
          }
        }
      }
    }
  });

  it("the demo covers the main categories", async () => {
    for (const key of ["passing", "rushing", "receiving", "defense"]) expect(py.stats[key].season.length, key).toBeGreaterThan(0);
  });

  it("OVR progression: start, end, in-season, year-over-year and career gains", async () => {
    const roster = (await db.query<RosterRow>("select * from public.roster_view")).rows;
    const overall = (await db.query<RatingRow>("select * from public.player_rating where attribute = 'Overall'")).rows;
    const ts = ovrProgression(roster, overall);
    expect(ts.length).toBe(py.progression.length);
    const fields = [["startOvr", "start_ovr"], ["endOvr", "end_ovr"], ["inSeasonGain", "in_season_gain"], ["yoyChange", "yoy_change"],
      ["careerGain", "career_gain"], ["seasonNumber", "season_number"]] as const;
    for (const e of py.progression) {
      const t = ts.find((x) => x.player_id === e.player_id && x.year === e.year)!;
      for (const [mine, theirs] of fields) expect(t[mine], `${e.player_id} ${e.year} ${mine}`).toBe(e[theirs]);
    }
  });

  it("season record and opponent splits", async () => {
    const last = (py as unknown as { last_season: number }).last_season;
    const r = record(await gamesFull(last));
    expect({ w: r.wins, l: r.losses, cw: r.confWins, cl: r.confLosses })
      .toEqual({ w: py.record.wins, l: py.record.losses, cw: py.record.conf_wins, cl: py.record.conf_losses });
    near(r.ppg, py.record.ppg, "points per game");
    near(r.papg, py.record.papg, "allowed per game");

    const games = await gamesFull();
    const pyKey: Record<string, string> = { "Opponent offensive style": "opp_offense_style", "Opponent pass defense rank": "dim_def_pass_bucket",
      "Opponent QB OVR": "dim_opp_qb_ovr_bucket", Location: "location" };
    for (const [label, rows] of Object.entries(py.splits)) {
      const ts = splitSummary(games, SPLITS.find((s) => s.label === label)!);
      // Same groups (the web app orders some splits on purpose, e.g. home before away).
      expect(ts.map((t) => t.key).sort(), label).toEqual(rows.map((r) => String(r[pyKey[label]])).sort());
      rows.forEach((r) => {
        const i = ts.findIndex((t) => t.key === String(r[pyKey[label]]));
        expect(ts[i].games).toBe(r.games);
        near(ts[i].winPct, r.win_pct as number, `${label} ${r.games} win %`);
        near(ts[i].ptsFor, r.pts_for as number, `${label} pts for`);
        near(ts[i].avgMargin, r.avg_margin as number, `${label} margin`);
        near(ts[i].myRush, r.my_rush_yds as number, `${label} rush`);
        near(ts[i].oppPass, r.opp_pass_yds as number, `${label} opp pass`);
        near(ts[i].toMargin, r.turnover_margin as number, `${label} turnovers`);
      });
    }
  });
});
