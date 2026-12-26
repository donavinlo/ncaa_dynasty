// Every read and write the app makes. Pages call these through TanStack Query.
import { POSITIONS, nextClassYear } from "../domain";
import { supabase, unwrap } from "./supabase";
import { PLAYER_FIELDS, PLAYER_SEASON_FIELDS } from "./types";
import type { RosterRow, Season, TeamYear } from "./types";
import { categoryByKey } from "./games";
import type { Game, GameInput, GameRow, OppKeyPlayer } from "./games";

// --- Seasons and teams ------------------------------------------------------
export async function seasons(): Promise<Season[]> {
  return unwrap(await supabase.from("season_view").select("*").order("year"));
}

export async function teamsForYear(year: number): Promise<TeamYear[]> {
  return unwrap(await supabase.from("team_year_view").select("*").eq("year", year).order("name"));
}

export async function teamYears(): Promise<number[]> {
  const rows = unwrap(await supabase.from("team_season").select("year"));
  return [...new Set((rows as { year: number }[]).map((r) => r.year))].sort();
}

export async function createSeason(year: number, myTeamId: number, headCoach?: string): Promise<number> {
  return unwrap(await supabase.rpc("create_season",
    { p_year: year, p_my_team_id: myTeamId, p_head_coach: headCoach ?? null }));
}

export async function updateSeason(seasonId: number, patch: Partial<Pick<Season, "head_coach" | "final_rank" | "notes">>) {
  unwrap(await supabase.from("season").update(patch).eq("season_id", seasonId));
}

export async function addTeam(name: string, year: number, conference?: string | null): Promise<number> {
  return unwrap(await supabase.rpc("add_team",
    { p_name: name, p_year: year, p_conference: conference ?? null, p_is_custom: true }));
}

export async function copyTeamsToYear(fromYear: number, toYear: number): Promise<number> {
  return unwrap(await supabase.rpc("copy_teams_to_year", { p_from_year: fromYear, p_to_year: toYear }));
}

export async function renameTeam(teamId: number, name: string) {
  unwrap(await supabase.from("team").update({ name: name.trim() }).eq("team_id", teamId));
}

export async function setConference(teamId: number, year: number, conference: string | null) {
  unwrap(await supabase.from("team_season").update({ conference }).eq("team_id", teamId).eq("year", year));
}

export async function removeTeamFromYear(teamId: number, year: number) {
  unwrap(await supabase.rpc("remove_team_from_year", { p_team_id: teamId, p_year: year }));
}

// --- Roster -----------------------------------------------------------------
const positionOrder = (p: string) => POSITIONS.indexOf(p as (typeof POSITIONS)[number]);

export function sortRoster(rows: RosterRow[]): RosterRow[] {
  return [...rows].sort((a, b) => positionOrder(a.position) - positionOrder(b.position)
    || (b.overall ?? -1) - (a.overall ?? -1) || a.last_name.localeCompare(b.last_name));
}

export async function roster(seasonId: number): Promise<RosterRow[]> {
  return sortRoster(unwrap(await supabase.from("roster_view").select("*").eq("season_id", seasonId)));
}

/** Save one edited roster cell to the table that owns it. */
export async function updateRosterField(row: RosterRow, field: keyof RosterRow, value: unknown) {
  if ((PLAYER_FIELDS as readonly string[]).includes(field)) {
    unwrap(await supabase.from("player").update({ [field]: value }).eq("player_id", row.player_id));
  } else if ((PLAYER_SEASON_FIELDS as readonly string[]).includes(field)) {
    unwrap(await supabase.from("player_season").update({ [field]: value })
      .eq("player_id", row.player_id).eq("season_id", row.season_id));
  } else {
    throw new Error(`${String(field)} can't be edited here.`);
  }
}

export type NewPlayer = Pick<RosterRow, "first_name" | "last_name" | "position" | "class_year"> &
  Partial<Pick<RosterRow, "jersey" | "overall" | "dev_trait" | "archetype" | "recruit_stars" | "acquired_via"
    | "hometown" | "home_state" | "redshirting">>;

export async function addPlayer(seasonId: number, p: NewPlayer): Promise<number> {
  const pick = (keys: readonly string[]) =>
    Object.fromEntries(keys.filter((k) => k in p).map((k) => [k, (p as Record<string, unknown>)[k]]));
  return unwrap(await supabase.rpc("add_player",
    { p_season_id: seasonId, p_player: pick(PLAYER_FIELDS), p_season: pick(PLAYER_SEASON_FIELDS) }));
}

/** Take a player off this season's roster. His history and other seasons stay. */
export async function removeFromSeason(playerId: number, seasonId: number) {
  unwrap(await supabase.from("player_season").delete().eq("player_id", playerId).eq("season_id", seasonId));
}

export function previousSeason(all: Season[], seasonId: number): Season | null {
  const cur = all.find((s) => s.season_id === seasonId);
  if (!cur) return null;
  return all.filter((s) => s.year < cur.year).sort((a, b) => b.year - a.year)[0] ?? null;
}

/** Last season's players who should be back but aren't on this roster yet. */
export function pendingReturners(previous: RosterRow[], current: RosterRow[]) {
  const here = new Set(current.map((r) => r.player_id));
  return previous
    .filter((r) => !here.has(r.player_id) && !r.departure_reason)
    .map((r) => ({ ...r, next_class: nextClassYear(r.class_year, r.redshirting) }))
    .filter((r) => r.next_class !== null);
}

export async function rolloverRoster(fromSeasonId: number, toSeasonId: number) {
  return unwrap(await supabase.rpc("rollover_roster",
    { p_from_season_id: fromSeasonId, p_to_season_id: toSeasonId })) as
    { carried_over: number; graduated: number; skipped_departed: number };
}

// --- Games --------------------------------------------------------------------
export async function games(seasonId: number): Promise<GameRow[]> {
  const rows = unwrap(await supabase.from("game")
    .select("*, team(name), game_opponent_scouting(opp_rank)").eq("season_id", seasonId).order("week"));
  type Scout = { opp_rank: number | null };
  return (rows as (Game & { team: { name: string } | null; game_opponent_scouting: Scout | Scout[] | null })[])
    .map(({ team, game_opponent_scouting: sc, ...g }) => ({
      ...g, opponent: team?.name ?? "?", opp_rank: (Array.isArray(sc) ? sc[0] : sc)?.opp_rank ?? null,
    }));
}

/** Insert a game (no id) or update one. Returns its id. */
export async function saveGame(seasonId: number, data: GameInput, gameId?: number): Promise<number> {
  if (gameId) {
    unwrap(await supabase.from("game").update(data).eq("game_id", gameId));
    return gameId;
  }
  const row = unwrap(await supabase.from("game").insert({ ...data, season_id: seasonId }).select("game_id").single());
  return (row as unknown as { game_id: number }).game_id;
}

/** Deletes the game and everything entered for it (the tables cascade). */
export async function deleteGame(gameId: number) {
  unwrap(await supabase.from("game").delete().eq("game_id", gameId));
}

export async function scouting(gameId: number): Promise<Record<string, unknown> | null> {
  return unwrap(await supabase.from("game_opponent_scouting").select("*").eq("game_id", gameId).maybeSingle());
}

/** Save only the opponent's AP rank (it's entered with the result); other scouting fields are kept. */
export async function saveOppRank(gameId: number, oppRank: number | null) {
  unwrap(await supabase.from("game_opponent_scouting").upsert({ game_id: gameId, opp_rank: oppRank }));
}

export async function saveScouting(gameId: number, values: Record<string, unknown>) {
  unwrap(await supabase.from("game_opponent_scouting").upsert({ ...values, game_id: gameId }));
}

export type TeamStats = Record<"my" | "opp", Record<string, number | null>>;

export async function teamStats(gameId: number): Promise<TeamStats> {
  const rows = unwrap(await supabase.from("team_game_stats").select("*").eq("game_id", gameId)) as
    ({ side: "my" | "opp" } & Record<string, number | null>)[];
  const out: TeamStats = { my: {}, opp: {} };
  for (const r of rows) out[r.side] = r;
  return out;
}

export async function saveTeamStats(gameId: number, stats: TeamStats) {
  const rows = (["my", "opp"] as const).map((side) => ({ ...stats[side], game_id: gameId, side }));
  unwrap(await supabase.from("team_game_stats").upsert(rows));
}

export async function oppKeyPlayers(gameId: number): Promise<OppKeyPlayer[]> {
  return unwrap(await supabase.from("opp_key_player").select("*").eq("game_id", gameId).order("role").order("slot"));
}

export async function replaceOppKeyPlayers(gameId: number, role: string, rows: Record<string, unknown>[]) {
  return unwrap(await supabase.rpc("replace_opp_key_players", { p_game_id: gameId, p_role: role, p_rows: rows })) as number;
}

export type PlayerStatRow = { player_id: number; player: { first_name: string; last_name: string } | null } &
  Record<string, number | null>;

export async function playerGameStats(category: string, gameId: number): Promise<PlayerStatRow[]> {
  return unwrap(await supabase.from(`player_game_${categoryByKey(category).key}`)
    .select("*, player(first_name, last_name)").eq("game_id", gameId));
}

export async function replacePlayerGameStats(category: string, gameId: number, rows: Record<string, number>[]) {
  return unwrap(await supabase.rpc("replace_player_game_stats",
    { p_category: category, p_game_id: gameId, p_rows: rows })) as number;
}
