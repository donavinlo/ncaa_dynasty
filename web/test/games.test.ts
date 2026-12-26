// What the Enter game page sends, run against the real migrations.
import type { PGlite } from "@electric-sql/pglite";
import { beforeEach, describe, expect, it } from "vitest";
import { ALL_AMERICAN_TEAMS, CATEGORIES, GAME_TYPES, OPP_ROLES } from "../src/domain";
import { categoryByKey, prepareKeyPlayers, preparePlayerStats } from "../src/lib/games";
import { ALLOWED, actAs, freshDb } from "./db";

let db: PGlite;
let ids: { team: number; opp: number; season: number; qb: number; game: number };
const one = async <T>(sql: string, params: unknown[] = []) => (await db.query<T>(sql, params)).rows[0];

beforeEach(async () => {
  db = await freshDb();
  await actAs(db, "authenticated", ALLOWED);
  const { id: team } = await one<{ id: number }>("select public.add_team('Test U', 2026) as id");
  const { id: opp } = await one<{ id: number }>("select public.add_team('Rival', 2026) as id");
  const { id: season } = await one<{ id: number }>("select public.create_season(2026, $1) as id", [team]);
  const { id: qb } = await one<{ id: number }>("select public.add_player($1, $2, $3) as id",
    [season, { first_name: "Joe", last_name: "QB" }, { position: "QB", class_year: "JR" }]);
  const { game_id: game } = await one<{ game_id: number }>(
    "insert into game (season_id, week, opponent_team_id, location) values ($1, 1, $2, 'home') returning game_id",
    [season, opp]);
  ids = { team, opp, season, qb, game };
});

describe("Enter game saves", () => {
  it("a second game in the same week names the constraint the page looks for", async () => {
    await expect(db.query("insert into game (season_id, week, opponent_team_id, location) values ($1, 1, $2, 'away')",
      [ids.season, ids.opp])).rejects.toThrow(/game_season_id_week_key/);
  });

  it("accepts every game type the page offers, and the rivalry flag", async () => {
    for (const [i, type] of GAME_TYPES.entries()) {
      await db.query(`insert into game (season_id, week, opponent_team_id, location, game_type, is_rivalry_game)
        values ($1, $2, $3, 'neutral', $4, true)`, [ids.season, 10 + i, ids.opp, type]);
    }
    expect(await one("select count(*)::int as n from game where is_rivalry_game")).toEqual({ n: GAME_TYPES.length });
    expect(await one("select is_rivalry_game, weather from game where week = 1")).toEqual({ is_rivalry_game: false, weather: null });
    await db.query("update game set weather = 'Heavy snow' where week = 1");
    await expect(db.query("update game set game_type = 'playoff' where week = 1")).rejects.toThrow(/game_game_type_check/);
  });

  it("every role's prepared key players load", async () => {
    for (const role of OPP_ROLES) {
      const full = Object.fromEntries([...role.seasonCols, ...role.gameCols].map((c) => [c, 3]));
      const rows = prepareKeyPlayers(role, [{ name: "One", position: role.positions[0], overall: 80, ...full }, { name: "Two" }]);
      expect(await one("select public.replace_opp_key_players($1, $2, $3) as n", [ids.game, role.key, rows])).toEqual({ n: 2 });
    }
    expect(await one("select count(*)::int as n from opp_key_player")).toEqual({ n: OPP_ROLES.length * 2 });
  });

  it("every category's prepared box score loads", async () => {
    for (const cat of CATEGORIES) {
      const full = Object.fromEntries(cat.columns.map((c) => [c.name, 2]));
      const rows = preparePlayerStats(categoryByKey(cat.key), [{ player: "Joe", ...full }], () => ids.qb);
      expect(await one("select public.replace_player_game_stats($1, $2, $3) as n", [cat.key, ids.game, rows])).toEqual({ n: 1 });
    }
  });

  it("team stats and scouting upsert, and deleting the game removes everything", async () => {
    await db.query("insert into team_game_stats (game_id, side, total_yards, possession_seconds) values ($1, 'my', 400, 1800)", [ids.game]);
    await db.query(`insert into team_game_stats (game_id, side, total_yards) values ($1, 'my', 410)
      on conflict (game_id, side) do update set total_yards = excluded.total_yards`, [ids.game]);
    expect(await one("select total_yards from team_game_stats where game_id = $1", [ids.game])).toEqual({ total_yards: 410 });
    await db.query("insert into game_opponent_scouting (game_id, opp_rank) values ($1, 5)", [ids.game]);
    await db.query("select public.replace_opp_key_players($1, 'passer', $2)", [ids.game, [{ name: "QB1" }]]);
    await db.query("delete from game where game_id = $1", [ids.game]);
    for (const t of ["team_game_stats", "game_opponent_scouting", "opp_key_player"]) {
      expect(await one(`select count(*)::int as n from ${t}`)).toEqual({ n: 0 });
    }
  });
});

describe("honors", () => {
  it("All-American and All-Conference teams, both in one season; the old single conference level is gone", async () => {
    const add = (level: string) => db.query("insert into all_american (season_id, player_id, team_level, position) values ($1, $2, $3, 'QB')",
      [ids.season, ids.qb, level]);
    for (const level of ALL_AMERICAN_TEAMS) await add(level); // every team the page offers is allowed
    expect(await one("select count(*)::int as n from all_american")).toEqual({ n: ALL_AMERICAN_TEAMS.length });
    await expect(add("conference")).rejects.toThrow(/all_american_team_level_check/);
  });
});
