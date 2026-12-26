// Every read and write the app makes. Pages call these through TanStack Query.
import { POSITIONS, nextClassYear } from "../domain";
import { supabase, unwrap } from "./supabase";
import { PLAYER_FIELDS, PLAYER_SEASON_FIELDS } from "./types";
import type { RosterRow, Season, TeamYear } from "./types";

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
