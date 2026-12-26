import type { PGlite } from "@electric-sql/pglite";
import { beforeEach, describe, expect, it } from "vitest";
import { CATEGORIES, OPP_PLAYER_ID_COLS, OPP_PLAYER_STATS, SCOUTING_FIELDS, TEAM_STATS } from "../src/domain";
import { ALLOWED, STRANGER, actAs, freshDb } from "./db";

let db: PGlite;
beforeEach(async () => {
  db = await freshDb();
});

const columns = async (table: string) =>
  (await db.query<{ column_name: string }>(
    `select column_name from information_schema.columns where table_schema = 'public' and table_name = $1
     order by ordinal_position`, [table])).rows.map((r) => r.column_name);

const one = async <T>(sql: string, params: unknown[] = []) => (await db.query<T>(sql, params)).rows[0];

describe("schema matches the domain config", () => {
  it("stat categories", async () => {
    for (const cat of CATEGORIES) {
      expect(await columns(`player_game_${cat.key}`), cat.key)
        .toEqual(["game_id", "player_id", ...cat.columns.map((c) => c.name)]);
    }
  });
  it("team stats, scouting and opponent key players", async () => {
    expect(await columns("team_game_stats"))
      .toEqual(["game_id", "side", ...TEAM_STATS.map((s) => s.name), "possession_seconds"]);
    expect(new Set(await columns("game_opponent_scouting")))
      .toEqual(new Set(["game_id", ...SCOUTING_FIELDS.map((f) => f.name)]));
    expect(new Set(await columns("opp_key_player")))
      .toEqual(new Set(["game_id", "role", "slot", ...OPP_PLAYER_ID_COLS, ...OPP_PLAYER_STATS.map((s) => s.name)]));
  });
  it("seeds the game's 138 teams for 2026", async () => {
    expect(await one<{ n: number }>("select count(*)::int as n from team_season where year = 2026"))
      .toEqual({ n: 138 });
  });
});

describe("row-level security", () => {
  it("only allowlisted users see or change data", async () => {
    // Logged-out visitors have no table privileges at all.
    await actAs(db, "anon");
    await expect(db.query("select * from team")).rejects.toThrow(/permission denied/);
    await expect(db.query("select * from roster_view")).rejects.toThrow(/permission denied/);
    await expect(db.query("select public.add_team('Nope U', 2026)")).rejects.toThrow(/permission denied/);

    await actAs(db, "authenticated", STRANGER);
    expect((await db.query("select * from team")).rows).toHaveLength(0);
    await expect(db.query("insert into team (name) values ('Sneaky U')")).rejects.toThrow(/row-level security/);
    await expect(db.query("select * from allowed_user")).resolves.toMatchObject({ rows: [] });

    await actAs(db, "authenticated", ALLOWED);
    expect((await db.query("select * from team")).rows).toHaveLength(138);
    expect((await db.query("select * from season_view")).rows).toHaveLength(0);
  });
});

describe("functions", () => {
  beforeEach(async () => {
    await actAs(db, "authenticated", ALLOWED);
  });

  async function seasonWithPlayers() {
    const { id: team } = await one<{ id: number }>("select public.add_team('Test U', 2026, 'Test Conf') as id");
    const { id: s1 } = await one<{ id: number }>("select public.create_season(2026, $1, 'Coach') as id", [team]);
    const { id: s2 } = await one<{ id: number }>("select public.create_season(2027, $1) as id", [team]);
    const add = (first: string, season: object) => one<{ id: number }>(
      "select public.add_player($1, $2, $3) as id",
      [s1, { first_name: first, last_name: "Test", recruit_stars: 4 }, season]);
    const qb = (await add("Fresh", { position: "QB", class_year: "FR", overall: 75, archetype: "Dual Threat" })).id;
    const rs = (await add("Shirt", { position: "WR", class_year: "SO", redshirting: true })).id;
    const sr = (await add("Senior", { position: "CB", class_year: "SR" })).id;
    return { team, s1, s2, qb, rs, sr };
  }

  it("add_team reuses names and copy_teams_to_year is idempotent", async () => {
    const a = await one<{ id: number }>("select public.add_team('  Ohio State ', 2026) as id");
    const b = await one<{ id: number }>("select public.add_team('Ohio State', 2026) as id");
    expect(a.id).toBe(b.id);
    expect(await one("select public.copy_teams_to_year(2026, 2027) as n")).toEqual({ n: 138 });
    expect(await one("select public.copy_teams_to_year(2026, 2027) as n")).toEqual({ n: 0 });
    await expect(db.query("select public.copy_teams_to_year(2027, 2027)")).rejects.toThrow(/different years/);
  });

  it("rollover advances classes, keeps archetypes and graduates seniors", async () => {
    const { s1, s2, qb, rs, sr } = await seasonWithPlayers();
    expect((await one<{ r: object }>("select public.rollover_roster($1, $2) as r", [s1, s2])).r)
      .toEqual({ carried_over: 2, graduated: 1, skipped_departed: 0 });
    const next = (await db.query<{ player_id: number; class_year: string; archetype: string | null }>(
      "select player_id, class_year, archetype from roster_view where season_id = $1 order by player_id", [s2])).rows;
    expect(next).toEqual([
      { player_id: qb, class_year: "SO", archetype: "Dual Threat" },
      { player_id: rs, class_year: "RS SO", archetype: null },
    ]);
    expect(await one("select departure_reason from player where player_id = $1", [sr]))
      .toEqual({ departure_reason: "graduated" });
    expect((await one<{ r: object }>("select public.rollover_roster($1, $2) as r", [s1, s2])).r)
      .toMatchObject({ carried_over: 0 });
  });

  it("save_ratings replaces a snapshot, syncs roster OVR after the season, and refuses midseason", async () => {
    const { s1, qb } = await seasonWithPlayers();
    await db.query("select public.save_ratings($1, $2, 'preseason', $3)", [qb, s1, { Overall: 80, Speed: 88 }]);
    expect(await one("select overall from player_season where player_id = $1", [qb])).toEqual({ overall: 75 });
    const { n } = await one<{ n: number }>("select public.save_ratings($1, $2, 'postseason', $3) as n",
      [qb, s1, { Overall: 83, Speed: null, Awareness: 71 }]);
    expect(n).toBe(2);
    expect(await one("select overall from player_season where player_id = $1", [qb])).toEqual({ overall: 83 });
    await expect(db.query("select public.save_ratings($1, $2, 'midseason', $3)", [qb, s1, { Overall: 81 }]))
      .rejects.toThrow(/player_rating_phase_check/);
  });

  it("replace_opp_key_players numbers slots and replaces only that role", async () => {
    const { team, s1 } = await seasonWithPlayers();
    const { game_id } = await one<{ game_id: number }>(
      "insert into game (season_id, week, opponent_team_id, location) values ($1, 1, $2, 'home') returning game_id",
      [s1, team]);
    await db.query("select public.replace_opp_key_players($1, 'receiver', $2)",
      [game_id, [{ name: "Slot Guy", position: "WR", archetype: "Gritty Possession", yards: 150 }, { name: "Deep", position: "WR" }]]);
    await db.query("select public.replace_opp_key_players($1, 'passer', $2)", [game_id, [{ name: "QB1" }]]);
    await db.query("select public.replace_opp_key_players($1, 'passer', $2)", [game_id, [{ name: "QB2" }]]);
    const rows = (await db.query("select role, slot, name, archetype from opp_key_player order by role, slot")).rows;
    expect(rows).toEqual([
      { role: "passer", slot: 1, name: "QB2", archetype: null },
      { role: "receiver", slot: 1, name: "Slot Guy", archetype: "Gritty Possession" },
      { role: "receiver", slot: 2, name: "Deep", archetype: null },
    ]);
  });

  it("replace_player_game_stats checks the category and replaces the game's rows", async () => {
    const { team, s1, qb } = await seasonWithPlayers();
    const { game_id } = await one<{ game_id: number }>(
      "insert into game (season_id, week, opponent_team_id, location) values ($1, 1, $2, 'home') returning game_id",
      [s1, team]);
    const passing = CATEGORIES.find((c) => c.key === "passing")!;
    const row = { player_id: qb, ...Object.fromEntries(passing.columns.map((c) => [c.name, 0])), attempts: 30, completions: 20 };
    expect(await one("select public.replace_player_game_stats('passing', $1, $2) as n", [game_id, [row]])).toEqual({ n: 1 });
    expect(await one("select public.replace_player_game_stats('passing', $1, $2) as n", [game_id, []])).toEqual({ n: 0 });
    await expect(db.query("select public.replace_player_game_stats('player; drop table game', $1, '[]')", [game_id]))
      .rejects.toThrow(/Unknown stat category/);
  });

  it("remove_team_from_year refuses a team you coach", async () => {
    const { team } = await seasonWithPlayers();
    await expect(db.query("select public.remove_team_from_year($1, 2026)", [team])).rejects.toThrow(/can't be removed/);
  });
});
