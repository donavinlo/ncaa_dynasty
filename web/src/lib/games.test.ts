import { describe, expect, it } from "vitest";
import {
  categoryByKey, gameLabel, matchupBoard, nextWeek, playerLabel, prepareKeyPlayers, preparePlayerStats, result,
  roleByKey,
} from "./games";
import type { GameRow, OppKeyPlayer } from "./games";
import type { RosterRow } from "./types";

const game = (over: Partial<GameRow> = {}): GameRow => ({
  game_id: 1, season_id: 1, week: 3, opponent_team_id: 9, location: "away", game_type: "regular",
  is_conference_game: false, is_rivalry_game: false, weather: null, my_score: null, opp_score: null, overtimes: 0, my_rank: null, notes: null,
  opponent: "Rival", opp_rank: null, ...over,
});

describe("game labels", () => {
  it("result and label", () => {
    expect(result(game())).toBeNull();
    expect(result(game({ my_score: 24, opp_score: 24 }))).toBe("T");
    expect(gameLabel(game())).toBe("Week 3: @ Rival · not played");
    expect(gameLabel(game({ my_score: 31, opp_score: 28, overtimes: 2, location: "neutral" })))
      .toBe("Week 3: vs (N) Rival · W 31-28 (2OT)");
    expect(gameLabel(game({ opp_rank: 5 }))).toBe("Week 3: @ #5 Rival · not played");
  });

  it("next week follows the last one and stops at 25", () => {
    expect(nextWeek([])).toBe(1);
    expect(nextWeek([{ week: 1 }, { week: 4 }])).toBe(5);
    expect(nextWeek([{ week: 25 }])).toBe(25);
  });
});

describe("prepareKeyPlayers", () => {
  const passer = roleByKey("passer");

  it("drops blank rows, trims, converts numbers, keeps order", () => {
    const rows = prepareKeyPlayers(passer, [
      { name: " Starter ", position: "QB", overall: "88.4", yards: "2100", vs_yards: 245 },
      {},
      { name: "Backup", archetype: "" },
    ]);
    expect(rows.map((r) => r.name)).toEqual(["Starter", "Backup"]);
    expect(rows[0]).toMatchObject({ position: "QB", overall: 88, yards: 2100, vs_yards: 245, archetype: null });
    expect(rows[1]).toMatchObject({ overall: null, games: null });
  });

  it("refuses numbers without a name, and text in a number column", () => {
    expect(() => prepareKeyPlayers(passer, [{ yards: 50 }])).toThrow(/needs a name/);
    expect(() => prepareKeyPlayers(passer, [{ name: "X", yards: "lots" }])).toThrow(/isn't a number/);
  });

  it("keeps half sacks for defenders", () => {
    const [row] = prepareKeyPlayers(roleByKey("defender"), [{ name: "Edge", sacks: "6.5", vs_sacks: 1.5 }]);
    expect(row).toMatchObject({ sacks: 6.5, vs_sacks: 1.5 });
  });
});

describe("preparePlayerStats", () => {
  const passing = categoryByKey("passing");
  const ids: Record<string, number> = { "Joe QB · QB #7": 7, "Sam Back · HB": 12 };
  const idFor = (l: string) => ids[l];

  it("fills blanks with 0 and sends every column", () => {
    const [row] = preparePlayerStats(passing, [{ player: "Joe QB · QB #7", attempts: "30", completions: 21 }], idFor);
    expect(Object.keys(row).sort()).toEqual(["player_id", ...passing.columns.map((c) => c.name)].sort());
    expect(row).toMatchObject({ player_id: 7, attempts: 30, completions: 21, interceptions: 0 });
  });

  it("refuses duplicates, unknown players and numbers without a player", () => {
    expect(() => preparePlayerStats(passing, [{ player: "Joe QB · QB #7" }, { player: "Joe QB · QB #7" }], idFor))
      .toThrow(/twice/);
    expect(() => preparePlayerStats(passing, [{ player: "Nobody" }], idFor)).toThrow(/isn't on the roster/);
    expect(() => preparePlayerStats(passing, [{ attempts: 3 }], idFor)).toThrow(/pick a player/);
    expect(preparePlayerStats(passing, [{}], idFor)).toEqual([]);
  });

  it("catches what the database would refuse, in plain words", () => {
    const joe = "Joe QB · QB #7";
    expect(() => preparePlayerStats(passing, [{ player: joe, completions: 5 }], idFor))
      .toThrow("Joe QB · QB #7: Cmp (5) is more than Att (0).");
    expect(() => preparePlayerStats(passing, [{ player: joe, touchdowns: -1 }], idFor)).toThrow(/can't be negative/);
    expect(preparePlayerStats(passing, [{ player: joe, yards: -4 }], idFor)[0].yards).toBe(-4); // a sack-heavy day
  });

  it("labels players with position and jersey", () => {
    expect(playerLabel({ first_name: "Joe", last_name: "QB", position: "QB", jersey: 7 })).toBe("Joe QB · QB #7");
    expect(playerLabel({ first_name: "Sam", last_name: "Back", position: "HB", jersey: null })).toBe("Sam Back · HB");
  });
});

describe("matchupBoard", () => {
  const me = (first: string, position: string, archetype: string | null, overall: number) =>
    ({ first_name: first, last_name: "Mine", position, archetype, overall }) as RosterRow;
  const kp = (over: Partial<OppKeyPlayer>): OppKeyPlayer =>
    ({ role: "receiver", slot: 1, name: "Their WR", position: "WR", class_year: null, overall: 90, archetype: null, ...over });

  it("lists roster counters for a key player with an archetype, best OVR first", () => {
    const roster = [me("Low", "CB", "Zone", 70), me("High", "CB", "Zone", 85), me("Off", "CB", "Speedster", 99)];
    const board = matchupBoard([kp({ archetype: "Speedster" }), kp({ slot: 2, archetype: null })], roster);
    expect(board).toHaveLength(1);
    const withZone = board[0].notes.find((n) => n.counters.includes("CB Zone") || n.heBeats.includes("CB Zone"));
    expect(withZone).toBeDefined();
    const names = [...withZone!.yourCounters, ...withZone!.yourAtRisk];
    expect(names.indexOf("High Mine (85)")).toBeLessThan(names.indexOf("Low Mine (70)"));
    expect(names.some((n) => n.startsWith("Off"))).toBe(false); // "Speedster" isn't a CB archetype
  });
});
