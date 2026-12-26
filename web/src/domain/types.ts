import type { CLASS_YEARS, DEV_TRAITS, POSITIONS, RATING_PHASES } from "./data";

export type Position = (typeof POSITIONS)[number];
export type ClassYear = (typeof CLASS_YEARS)[number];
export type DevTrait = (typeof DEV_TRAITS)[number];
export type RatingPhase = (typeof RATING_PHASES)[number];
export type PositionGroup = "QB" | "RB" | "FB" | "WR" | "TE" | "OL" | "DL" | "LB" | "CB" | "S" | "K" | "P";
/** The position group, except the defensive line splits into ends (EDGE) and tackles (DT). */
export type Family = Exclude<PositionGroup, "DL"> | "EDGE" | "DT";
export type ArchetypeRef = [Family, string];

export interface Archetype {
  name: string;
  /** The ratings that move this archetype's Overall most. */
  builtOn: string[];
  strength: string;
  weakness: string;
}

/** An offensive archetype with the defenders it beats (attack) and the defenders who give it trouble
 * (careful). For an OL row, attack = rushers he handles and careful = rushers he struggles with. */
export interface Matchup {
  family: Family;
  archetype: string;
  attack: ArchetypeRef[];
  careful: ArchetypeRef[];
  attackText: string;
  carefulText: string;
  why: string;
}

export interface StatColumn {
  name: string;
  label: string;
  agg: "sum" | "max";
  isFloat: boolean;
}

export interface StatCategory {
  key: string;
  label: string;
  sortBy: string;
  columns: StatColumn[];
}

export interface ScoutingField {
  name: string;
  label: string;
  kind: "int" | "text" | "offense_style" | "defense_style";
  group: string;
}

export interface OppRole {
  key: "passer" | "rusher" | "receiver" | "defender";
  label: string;
  help: string;
  positions: Position[];
  seasonCols: string[];
  gameCols: string[];
  defaultRows: number;
}
