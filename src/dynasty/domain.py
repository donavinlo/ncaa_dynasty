"""Domain configuration: positions, stat categories, ratings, and football formulas.

The entry forms, leaderboards, and aggregations are generated from the
definitions in this file. To track a new stat:
  1. add the column to the table in schema.sql (plus an ALTER TABLE for an existing DB)
  2. add a StatColumn to the category below
tests/test_schema.py fails if the two ever drift apart.
"""

from __future__ import annotations

from dataclasses import dataclass

import pandas as pd

# ---------------------------------------------------------------------------
# Roster vocab — adjust to match the game's labels
# ---------------------------------------------------------------------------
POSITIONS = [
    "QB", "HB", "FB", "WR", "TE",
    "LT", "LG", "C", "RG", "RT",
    "LEDG", "REDG", "DT",
    "SAM", "MIKE", "WILL",
    "CB", "FS", "SS",
    "K", "P",
]

POSITION_GROUPS = {
    "QB": "QB", "HB": "RB", "FB": "FB", "WR": "WR", "TE": "TE",
    "LT": "OL", "LG": "OL", "C": "OL", "RG": "OL", "RT": "OL",
    "LEDG": "DL", "REDG": "DL", "DT": "DL",
    "SAM": "LB", "MIKE": "LB", "WILL": "LB",
    "CB": "CB", "FS": "S", "SS": "S",
    "K": "K", "P": "P",
}

CLASS_YEARS = ["FR", "RS FR", "SO", "RS SO", "JR", "RS JR", "SR", "RS SR"]
DEV_TRAITS = ["Normal", "Impact", "Star", "Elite"]
ACQUIRED_VIA = ["initial_roster", "recruit", "transfer", "walk_on"]
DEPARTURE_REASONS = ["graduated", "drafted", "transferred", "other"]

LOCATIONS = ["home", "away", "neutral"]
GAME_TYPES = ["regular", "conference_championship", "bowl", "playoff"]
RATING_PHASES = ["preseason", "midseason", "postseason"]
ALL_AMERICAN_TEAMS = ["first", "second", "third", "freshman", "conference"]
AWARD_RESULTS = ["winner", "finalist", "semifinalist"]

# Free-text in the DB; these are just suggestions in the dropdowns.
OFFENSE_STYLES = [
    "Air Raid", "Spread", "Spread Option", "Pro Style", "Multiple",
    "Power Run", "Pistol", "Run & Shoot", "Flexbone / Triple Option",
]
DEFENSE_STYLES = ["4-3", "3-4", "4-2-5", "3-3-5", "3-4 Odd", "Multiple", "Nickel / Dime heavy"]

AWARDS = [
    "Heisman Trophy", "Maxwell Award", "Walter Camp Award", "Davey O'Brien Award",
    "Doak Walker Award", "Biletnikoff Award", "John Mackey Award", "Outland Trophy",
    "Bronko Nagurski Trophy", "Chuck Bednarik Award", "Butkus Award", "Jim Thorpe Award",
    "Lou Groza Award", "Ray Guy Award", "Freshman of the Year",
    "Conference Offensive Player of the Year", "Conference Defensive Player of the Year",
]

# Key ratings per position group (shown in the ratings entry form). Edit freely.
POSITION_ATTRIBUTES: dict[str, list[str]] = {
    "QB": ["Overall", "Throw Power", "Short Accuracy", "Medium Accuracy", "Deep Accuracy",
           "Throw on the Run", "Throw Under Pressure", "Play Action", "Break Sack", "Speed", "Awareness"],
    "RB": ["Overall", "Speed", "Acceleration", "Agility", "Change of Direction", "Carrying",
           "Ball Carrier Vision", "Break Tackle", "Trucking", "Juke Move", "Spin Move", "Stiff Arm", "Catching"],
    "FB": ["Overall", "Run Block", "Impact Blocking", "Carrying", "Trucking", "Strength", "Catching"],
    "WR": ["Overall", "Speed", "Acceleration", "Catching", "Catch in Traffic", "Spectacular Catch",
           "Short Route Running", "Medium Route Running", "Deep Route Running", "Release", "Jumping"],
    "TE": ["Overall", "Catching", "Catch in Traffic", "Short Route Running", "Medium Route Running",
           "Run Block", "Pass Block", "Speed", "Strength"],
    "OL": ["Overall", "Strength", "Run Block", "Run Block Power", "Run Block Finesse",
           "Pass Block", "Pass Block Power", "Pass Block Finesse", "Impact Blocking", "Awareness"],
    "DL": ["Overall", "Strength", "Block Shedding", "Power Moves", "Finesse Moves", "Pursuit",
           "Tackle", "Speed", "Acceleration", "Play Recognition"],
    "LB": ["Overall", "Tackle", "Hit Power", "Pursuit", "Play Recognition", "Block Shedding",
           "Zone Coverage", "Man Coverage", "Speed"],
    "CB": ["Overall", "Speed", "Acceleration", "Agility", "Man Coverage", "Zone Coverage", "Press",
           "Play Recognition", "Jumping", "Catching"],
    "S": ["Overall", "Speed", "Zone Coverage", "Man Coverage", "Play Recognition", "Tackle",
          "Hit Power", "Pursuit"],
    "K": ["Overall", "Kick Power", "Kick Accuracy"],
    "P": ["Overall", "Kick Power", "Kick Accuracy"],
}


# ---------------------------------------------------------------------------
# Stat categories (player box scores)
# ---------------------------------------------------------------------------
@dataclass(frozen=True)
class StatColumn:
    name: str
    label: str
    agg: str = "sum"          # how it rolls up to season/career: "sum" or "max"
    is_float: bool = False


@dataclass(frozen=True)
class StatCategory:
    key: str
    label: str
    columns: tuple[StatColumn, ...]
    sort_by: str

    @property
    def table(self) -> str:
        return f"player_game_{self.key}"

    @property
    def column_names(self) -> list[str]:
        return [c.name for c in self.columns]


S = StatColumn
CATEGORIES: dict[str, StatCategory] = {
    c.key: c
    for c in [
        StatCategory("passing", "Passing", (
            S("completions", "Cmp"), S("attempts", "Att"), S("yards", "Yds"),
            S("touchdowns", "TD"), S("interceptions", "Int"), S("sacks", "Sacked"),
            S("long", "Long", agg="max"),
        ), sort_by="yards"),
        StatCategory("rushing", "Rushing", (
            S("attempts", "Att"), S("yards", "Yds"), S("touchdowns", "TD"),
            S("fumbles", "Fum"), S("long", "Long", agg="max"), S("broken_tackles", "Broken tackles"),
        ), sort_by="yards"),
        StatCategory("receiving", "Receiving", (
            S("receptions", "Rec"), S("yards", "Yds"), S("touchdowns", "TD"),
            S("long", "Long", agg="max"), S("drops", "Drops"),
        ), sort_by="yards"),
        StatCategory("defense", "Defense", (
            S("tackles", "Tkl"), S("tackles_for_loss", "TFL", is_float=True),
            S("sacks", "Sacks", is_float=True), S("interceptions", "Int"),
            S("int_return_yards", "Int Yds"), S("passes_defended", "PD"),
            S("forced_fumbles", "FF"), S("fumble_recoveries", "FR"), S("defensive_tds", "Def TD"),
        ), sort_by="tackles"),
        StatCategory("kicking", "Kicking", (
            S("fg_made", "FGM"), S("fg_attempts", "FGA"), S("fg_long", "FG Long", agg="max"),
            S("xp_made", "XPM"), S("xp_attempts", "XPA"),
        ), sort_by="fg_made"),
        StatCategory("punting", "Punting", (
            S("punts", "Punts"), S("punt_yards", "Yds"), S("punt_long", "Long", agg="max"),
            S("inside_20", "In 20"), S("touchbacks", "TB"),
        ), sort_by="punt_yards"),
        StatCategory("returns", "Returns", (
            S("kick_returns", "KR"), S("kick_return_yards", "KR Yds"), S("kick_return_tds", "KR TD"),
            S("punt_returns", "PR"), S("punt_return_yards", "PR Yds"), S("punt_return_tds", "PR TD"),
        ), sort_by="kick_return_yards"),
    ]
}

# Team box score (one row per side). possession_seconds is entered separately as MM:SS.
TEAM_STATS: list[tuple[str, str]] = [
    ("first_downs", "First downs"),
    ("total_yards", "Total yards"),
    ("pass_completions", "Pass completions"),
    ("pass_attempts", "Pass attempts"),
    ("pass_yards", "Pass yards"),
    ("pass_tds", "Pass TDs"),
    ("rush_attempts", "Rush attempts"),
    ("rush_yards", "Rush yards"),
    ("rush_tds", "Rush TDs"),
    ("sacks_allowed", "Sacks allowed"),
    ("interceptions_thrown", "Interceptions thrown"),
    ("fumbles_lost", "Fumbles lost"),
    ("third_down_conv", "3rd down conversions"),
    ("third_down_att", "3rd down attempts"),
    ("fourth_down_conv", "4th down conversions"),
    ("fourth_down_att", "4th down attempts"),
    ("red_zone_tds", "Red zone TDs"),
    ("red_zone_att", "Red zone trips"),
    ("penalties", "Penalties"),
    ("penalty_yards", "Penalty yards"),
]


# ---------------------------------------------------------------------------
# Opponent scouting (entered once per game, as of kickoff)
# ---------------------------------------------------------------------------
@dataclass(frozen=True)
class Field:
    name: str
    label: str
    kind: str   # "int" | "text" | "offense_style" | "defense_style"
    group: str


F = Field
SCOUTING_FIELDS: list[Field] = [
    F("opp_rank", "AP rank (blank = unranked)", "int", "Profile"),
    F("opp_wins", "Wins entering", "int", "Profile"),
    F("opp_losses", "Losses entering", "int", "Profile"),
    F("opp_team_overall", "Team OVR", "int", "Profile"),
    F("opp_offense_overall", "Offense OVR", "int", "Profile"),
    F("opp_defense_overall", "Defense OVR", "int", "Profile"),
    F("opp_sos_rank", "SOS rank", "int", "National ranks"),
    F("opp_off_pass_rank", "Pass offense", "int", "National ranks"),
    F("opp_off_rush_rank", "Rush offense", "int", "National ranks"),
    F("opp_def_total_rank", "Total defense", "int", "National ranks"),
    F("opp_def_pass_rank", "Pass defense", "int", "National ranks"),
    F("opp_def_rush_rank", "Rush defense", "int", "National ranks"),
    F("opp_offense_style", "Offensive style", "offense_style", "Style"),
    F("opp_defense_style", "Defensive style", "defense_style", "Style"),
]


# ---------------------------------------------------------------------------
# Opponent key players (table opp_key_player, long format: game x role x slot)
# ---------------------------------------------------------------------------
OPP_PLAYER_ID_COLS = ["name", "position", "class_year", "overall"]

# Every stat column in opp_key_player, in table order. Season-to-date (entering the game)...
OPP_PLAYER_SEASON_STATS: list[StatColumn] = [
    S("games", "GP"), S("completions", "Cmp"), S("attempts", "Att"), S("yards", "Yds"),
    S("touchdowns", "TD"), S("interceptions", "Int"), S("receptions", "Rec"),
    S("tackles", "Tkl"), S("sacks", "Sacks", is_float=True),
]
# ...and what the player did against you in this game (prefix vs_).
OPP_PLAYER_GAME_STATS: list[StatColumn] = [
    S(f"vs_{c}", f"{label} vs us", is_float=f) for c, label, f in [
        ("completions", "Cmp", False), ("attempts", "Att", False), ("yards", "Yds", False),
        ("touchdowns", "TD", False), ("interceptions", "Int", False), ("receptions", "Rec", False),
        ("tackles", "Tkl", False), ("sacks", "Sacks", True),
    ]
]
OPP_PLAYER_STATS: dict[str, StatColumn] = {c.name: c for c in OPP_PLAYER_SEASON_STATS + OPP_PLAYER_GAME_STATS}


@dataclass(frozen=True)
class OppRole:
    key: str
    label: str
    help: str
    positions: tuple[str, ...]
    season_cols: tuple[str, ...]   # names from OPP_PLAYER_SEASON_STATS
    game_cols: tuple[str, ...]     # names from OPP_PLAYER_GAME_STATS
    default_rows: int              # blank rows offered in the entry form

    @property
    def stat_cols(self) -> list[str]:
        return [*self.season_cols, *self.game_cols]


_DEF_POS = ("LEDG", "REDG", "DT", "SAM", "MIKE", "WILL", "CB", "FS", "SS")
OPP_ROLES: dict[str, OppRole] = {
    r.key: r
    for r in [
        OppRole("passer", "Passers", "Their QB(s). Row 1 = starter.", ("QB",),
                ("games", "completions", "attempts", "yards", "touchdowns", "interceptions"),
                ("vs_completions", "vs_attempts", "vs_yards", "vs_touchdowns", "vs_interceptions"), 1),
        OppRole("rusher", "Rushers", "Their leading rushers. Row 1 = their rushing leader.",
                ("HB", "QB", "FB", "WR"),
                ("games", "attempts", "yards", "touchdowns"),
                ("vs_attempts", "vs_yards", "vs_touchdowns"), 2),
        OppRole("receiver", "Receivers",
                "Their top receivers. Include both the receptions leader and the yards leader.",
                ("WR", "TE", "HB", "FB"),
                ("games", "receptions", "yards", "touchdowns"),
                ("vs_receptions", "vs_yards", "vs_touchdowns"), 3),
        OppRole("defender", "Defenders", "Optional: their tackles / sacks / INT leaders.", _DEF_POS,
                ("games", "tackles", "sacks", "interceptions"),
                ("vs_tackles", "vs_sacks", "vs_interceptions"), 2),
    ]
}


# ---------------------------------------------------------------------------
# Formulas / helpers
# ---------------------------------------------------------------------------
def next_class_year(class_year: str, redshirting: bool) -> str | None:
    """Class for next season, or None if the player is out of eligibility.

    FR -> SO -> JR -> SR -> (gone). A redshirt year adds the "RS" prefix and keeps
    the same base class (FR redshirting -> RS FR). You can only redshirt once.
    """
    if class_year not in CLASS_YEARS:
        raise ValueError(f"Unknown class year: {class_year!r}")
    is_rs = class_year.startswith("RS ")
    base = class_year.removeprefix("RS ")
    if redshirting and not is_rs:
        return f"RS {base}"
    order = ["FR", "SO", "JR", "SR"]
    i = order.index(base)
    if i == len(order) - 1:
        return None
    nxt = order[i + 1]
    return f"RS {nxt}" if is_rs else nxt


def parse_mmss(text: str | None) -> int | None:
    """'31:24' -> 1884 seconds. Blank -> None."""
    if text is None or not str(text).strip():
        return None
    parts = str(text).strip().split(":")
    if len(parts) != 2 or not all(p.isdigit() for p in parts):
        raise ValueError(f"Time must look like MM:SS, got {text!r}")
    minutes, seconds = int(parts[0]), int(parts[1])
    if seconds >= 60:
        raise ValueError(f"Seconds must be < 60, got {text!r}")
    return minutes * 60 + seconds


def format_mmss(seconds) -> str:
    if seconds is None or pd.isna(seconds):
        return ""
    seconds = int(seconds)
    return f"{seconds // 60}:{seconds % 60:02d}"


def passer_rating(cmp, att, yds, td, ints):
    """NCAA passer efficiency rating. Works on scalars or pandas Series."""
    if isinstance(att, pd.Series):
        att = att.where(att != 0)
        return ((8.4 * yds + 330 * td + 100 * cmp - 200 * ints) / att).round(1)
    if not att:
        return None
    return round((8.4 * yds + 330 * td + 100 * cmp - 200 * ints) / att, 1)


def _ratio(num: pd.Series, den: pd.Series, mult: float = 1.0) -> pd.Series:
    return (num * mult / den.where(den != 0)).round(1)


def add_derived(cat_key: str, df: pd.DataFrame) -> pd.DataFrame:
    """Append rate stats (cmp%, YPC, passer rating, ...) to an aggregated stat frame."""
    if df.empty:
        return df
    df = df.copy()
    if cat_key == "passing":
        df["cmp_pct"] = _ratio(df.completions, df.attempts, 100)
        df["yds_per_att"] = _ratio(df.yards, df.attempts)
        df["passer_rating"] = passer_rating(df.completions, df.attempts, df.yards, df.touchdowns, df.interceptions)
    elif cat_key == "rushing":
        df["yds_per_carry"] = _ratio(df.yards, df.attempts)
    elif cat_key == "receiving":
        df["yds_per_rec"] = _ratio(df.yards, df.receptions)
    elif cat_key == "kicking":
        df["fg_pct"] = _ratio(df.fg_made, df.fg_attempts, 100)
        df["xp_pct"] = _ratio(df.xp_made, df.xp_attempts, 100)
    elif cat_key == "punting":
        df["punt_avg"] = _ratio(df.punt_yards, df.punts)
    elif cat_key == "returns":
        df["kr_avg"] = _ratio(df.kick_return_yards, df.kick_returns)
        df["pr_avg"] = _ratio(df.punt_return_yards, df.punt_returns)
    return df


def rank_bucket(rank) -> str:
    """Bucket a national rank (1 = best) for split analysis."""
    if rank is None or pd.isna(rank):
        return "Unknown"
    rank = int(rank)
    if rank <= 25:
        return "1-25"
    if rank <= 50:
        return "26-50"
    if rank <= 100:
        return "51-100"
    return "101+"


def overall_bucket(ovr) -> str:
    if ovr is None or pd.isna(ovr):
        return "Unknown"
    ovr = int(ovr)
    if ovr >= 90:
        return "90+"
    if ovr >= 85:
        return "85-89"
    if ovr >= 80:
        return "80-84"
    return "<80"
