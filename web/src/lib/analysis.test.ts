import { describe, expect, it } from "vitest";
import { assignColors, SERIES } from "../components/charts";
import {
  DEVELOPMENT_DIMS, SPLITS, TEAM_RECORDS, dataChecks, development, keyPlayerResults, resultsByArchetype, splitSummary,
  teamRecord, threats, turnoverMargin,
} from "./analysis";
import type { ProgressionRow } from "./analysis";
import { categoryByKey } from "./games";
import type { GameFull, OppKeyPlayer } from "./games";
import { statLines, topBy } from "./stats";
import type { RosterRow } from "./types";

let id = 0;
const game = (over: Partial<GameFull> = {}): GameFull => ({
  game_id: ++id, season_id: 1, year: 2026, week: id, opponent_team_id: 9, opponent: "Rival", location: "home",
  game_type: "regular", is_conference_game: false, is_rivalry_game: false, weather: null, my_score: 30, opp_score: 20,
  overtimes: 0, my_rank: null, notes: null, opp_rank: null, sc: {}, my: {}, opp: {}, keyPlayers: [], ...over,
});
const kp = (over: Partial<OppKeyPlayer>): OppKeyPlayer =>
  ({ role: "passer", slot: 1, name: "QB", position: "QB", class_year: null, overall: 85, archetype: null, ...over });

describe("splits", () => {
  const split = (label: string) => SPLITS.find((s) => s.label === label)!;

  it("rivalry, weather and game type, in a sensible order", () => {
    const games = [
      game({ is_rivalry_game: true, weather: "Snow", game_type: "national_championship", my_score: 10, opp_score: 14 }),
      game({ weather: "Clear", game_type: "playoff_quarterfinal" }),
      game({ game_type: "regular" }),
      game({ my_score: null, opp_score: null, is_rivalry_game: true }), // not played: left out
    ];
    expect(splitSummary(games, split("Rivalry game")).map((r) => [r.key, r.games, r.winPct])).toEqual([["Yes", 1, 0], ["No", 2, 100]]);
    expect(splitSummary(games, split("Weather")).map((r) => r.key)).toEqual(["Clear", "Snow", "Not recorded"]);
    expect(splitSummary(games, split("Game type")).map((r) => r.key))
      .toEqual(["Regular season", "Playoff: quarterfinal", "Playoff: national championship"]);
    expect(splitSummary(games, split("Regular season or postseason")).map((r) => [r.key, r.wins, r.losses]))
      .toEqual([["Regular season", 1, 0], ["Postseason", 1, 1]]);
  });

  it("turnover margin needs both sides", () => {
    expect(turnoverMargin(game({ my: { interceptions_thrown: 1, fumbles_lost: 0 }, opp: { interceptions_thrown: 2, fumbles_lost: 1 } }))).toBe(2);
    expect(turnoverMargin(game({ my: { interceptions_thrown: 1 } }))).toBeNull();
  });
});

describe("their best players", () => {
  it("uses his own vs-us line, else his team's total for passers and rushers", () => {
    const g = game({
      sc: { opp_wins: 4, opp_losses: 1 }, opp: { pass_yards: 310, rush_yards: 90 },
      keyPlayers: [
        kp({ role: "passer", yards: 1500, games: 5, vs_yards: 200 }),
        kp({ role: "rusher", name: "RB", yards: 500 }), // no GP: team games (5); no vs line: team rush yards
        kp({ role: "receiver", name: "WR", yards: 600, games: 6 }), // no fallback for receivers
        kp({ role: "rusher", slot: 2, name: "RB2", yards: 900, games: 5 }), // only slot 1 counts
      ],
    });
    expect(threats(g)).toEqual([
      { role: "passer", name: "QB", overall: 85, ypgEntering: 300, vsUs: 200, source: "player", diff: -100 },
      { role: "rusher", name: "RB", overall: 85, ypgEntering: 100, vsUs: 90, source: "team", diff: -10 },
      { role: "receiver", name: "WR", overall: 85, ypgEntering: 100, vsUs: null, source: null, diff: null },
    ]);
  });

  it("results by archetype count players and your win rate", () => {
    const rows = keyPlayerResults([
      game({ keyPlayers: [kp({ archetype: "Pocket Passer", yards: 1000, games: 5, vs_yards: 150 })] }),
      game({ my_score: 3, opp_score: 7, keyPlayers: [kp({ archetype: "Pocket Passer", vs_yards: 350 })] }),
      game({ keyPlayers: [kp({ archetype: null })] }),
    ]);
    expect(resultsByArchetype(rows)).toEqual([
      { archetype: "QB · Pocket Passer", players: 2, winPct: 50, avgVsYards: 250, avgVsDiff: -50 },
    ]);
  });
});

describe("team records", () => {
  it("highest or lowest first, played games only", () => {
    const games = [game({ my_score: 50, opp_score: 3 }), game({ my_score: 21, opp_score: 0 }), game({ my_score: null, opp_score: null })];
    const most = TEAM_RECORDS.find((r) => r.title === "Most points scored")!;
    const fewest = TEAM_RECORDS.find((r) => r.title === "Fewest points allowed")!;
    expect(teamRecord(games, most).map((g) => g.my_score)).toEqual([50, 21]);
    expect(teamRecord(games, fewest).map((g) => g.opp_score)).toEqual([0, 3]);
  });
});

describe("data checks", () => {
  const row = (game_id: number, player_id: number, stats: Record<string, number>) => ({ game_id, player_id, player: `P${player_id}`, stats });
  const roster = [{ player_id: 1, season_id: 1 }] as RosterRow[];

  it("flags yards that don't add up, impossible TDs, missing data and players off the roster", () => {
    const g = game({ my_score: 6, my: { pass_yards: 250 }, sc: { opp_rank: 3 } });
    const issues = dataChecks([g], [row(g.game_id, 1, { yards: 200, touchdowns: 2 })], [row(g.game_id, 7, { yards: 10, touchdowns: 0 })], roster);
    expect(issues.map((i) => [i.severity, i.check])).toEqual([
      ["error", "Offensive TDs × 6 is more than the points scored"],
      ["error", "Stats for a player not on that season's roster"],
      ["warning", "Team pass yards ≠ sum of player passing yards"],
    ]);
    expect(issues[1].detail).toBe("P7");
    expect(dataChecks([game({ my_score: 21 })], [], [], roster).map((i) => i.check))
      .toEqual(["Final score entered but no player stats yet", "Final score entered but no opponent scouting"]);
  });
});

describe("development", () => {
  const r = (over: Partial<ProgressionRow>) => ({ dev_trait: null, inSeasonGain: null, yoyChange: null, ...over }) as ProgressionRow;
  it("averages by group in the domain order, skipping players without the measure", () => {
    const rows = [r({ dev_trait: "Elite", inSeasonGain: 6 }), r({ dev_trait: "Normal", inSeasonGain: 1 }),
      r({ dev_trait: "Normal", inSeasonGain: 2 }), r({ dev_trait: "Star", inSeasonGain: null })];
    const dim = DEVELOPMENT_DIMS.find((d) => d.label === "Dev trait")!;
    expect(development(rows, dim, "inSeasonGain")).toEqual([{ key: "Normal", avg: 1.5, n: 2 }, { key: "Elite", avg: 6, n: 1 }]);
  });
});

describe("stat lines", () => {
  const passing = categoryByKey("passing");
  const log = (player_id: number, game_id: number, year: number, stats: Record<string, number>) => ({
    player_id, player: `P${player_id}`, game_id, season_id: year - 2025, year, week: game_id, opponent: "X",
    stats: { completions: 0, attempts: 0, yards: 0, touchdowns: 0, interceptions: 0, sacks: 0, long: 0, ...stats },
  });
  const rows = [
    log(1, 1, 2026, { completions: 20, attempts: 30, yards: 250, long: 40 }),
    log(1, 2, 2027, { completions: 10, attempts: 20, yards: 300, long: 75 }),
    log(2, 3, 2027, { completions: 5, attempts: 5, yards: 90, long: 30 }),
  ];

  it("career sums, longest is a max, rate stats from the totals", () => {
    const [career] = statLines(passing, rows, "career");
    expect(career).toMatchObject({ when: "2026-2027", games: 2, seasons: 2 });
    expect(career.stats).toMatchObject({ completions: 30, attempts: 50, yards: 550, long: 75, cmp_pct: 60, yds_per_att: 11 });
  });

  it("topBy ranks highest first and keeps blanks last", () => {
    const lines = statLines(passing, [...rows, log(3, 4, 2027, {})], "season");
    expect(topBy(lines, "cmp_pct", 4).map((l) => l.player_id)).toEqual([2, 1, 1, 3]);
    expect(topBy(lines, "yards", 1)[0].stats.yards).toBe(300);
  });
});

describe("chart colors", () => {
  it("follow the entity: removing one doesn't repaint the others, and the freed slot is reused", () => {
    const first = assignColors(["a", "b", "c"], new Map());
    expect([...first.values()]).toEqual(SERIES.slice(0, 3));
    const fewer = assignColors(["a", "c"], first);
    expect(fewer.get("c")).toBe(SERIES[2]);
    expect(assignColors(["a", "c", "d"], fewer).get("d")).toBe(SERIES[1]);
  });
});
