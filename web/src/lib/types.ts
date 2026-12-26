import type { ClassYear, DevTrait, Position } from "../domain";

export interface Season {
  season_id: number;
  year: number;
  my_team_id: number;
  my_team: string;
  head_coach: string | null;
  final_rank: number | null;
  notes: string | null;
}

export interface TeamYear {
  team_id: number;
  name: string;
  is_custom: boolean;
  year: number;
  conference: string | null;
}

/** Fields on the permanent player row (same in every season). */
export const PLAYER_FIELDS = ["first_name", "last_name", "recruit_stars", "hometown", "home_state",
  "acquired_via", "departure_reason", "notes"] as const;
/** Fields on the player's row for one season. */
export const PLAYER_SEASON_FIELDS = ["position", "jersey", "class_year", "redshirting", "overall",
  "dev_trait", "archetype"] as const;

export interface RosterRow {
  season_id: number;
  year: number;
  player_id: number;
  first_name: string;
  last_name: string;
  position: Position;
  jersey: number | null;
  class_year: ClassYear;
  redshirting: boolean;
  overall: number | null;
  dev_trait: DevTrait | null;
  archetype: string | null;
  recruit_stars: number | null;
  hometown: string | null;
  home_state: string | null;
  acquired_via: string | null;
  departure_reason: string | null;
  notes: string | null;
}

/** The permanent player row. */
export interface Player {
  player_id: number;
  first_name: string;
  last_name: string;
  recruit_stars: number | null;
  hometown: string | null;
  home_state: string | null;
  acquired_via: string | null;
  departure_reason: string | null;
  notes: string | null;
}
