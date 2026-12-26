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
GAME_TYPES = [
    "regular", "conference_championship", "bowl",
    "playoff_first_round", "playoff_quarterfinal", "playoff_semifinal", "national_championship",
]
WEATHER = ["Clear", "Cloudy", "Rain", "Heavy rain", "Snow", "Heavy snow", "Windy", "Fog", "Dome"]
RATING_PHASES = ["preseason", "postseason"]
ALL_AMERICAN_TEAMS = [
    "first", "second", "third", "freshman",
    "conference_first", "conference_second", "conference_third", "conference_freshman",
]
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

# ---------------------------------------------------------------------------
# Ratings and archetypes
#
# Source: "How player ratings work in CFB 27" (Choate's CFB 27 data plus CMad's articles).
# Each position's list covers the ratings that build its archetypes' Overall, the ratings
# its situations use, plus Awareness and Stamina (see RATING_HELP). Edit freely: a rating
# dropped from a list keeps its saved values, and the entry form still shows it for any
# snapshot that has one.
# ---------------------------------------------------------------------------
POSITION_ATTRIBUTES: dict[str, list[str]] = {
    "QB": ["Overall", "Throw Power", "Short Accuracy", "Medium Accuracy", "Deep Accuracy",
           "Throw on the Run", "Throw Under Pressure", "Play Action", "Break Sack", "Awareness",
           "Speed", "Acceleration", "Carrying", "Juke Move", "Stamina"],
    "RB": ["Overall", "Speed", "Acceleration", "Agility", "Change of Direction", "Strength", "Carrying",
           "Ball Carrier Vision", "Break Tackle", "Trucking", "Juke Move", "Spin Move", "Stiff Arm",
           "Toughness", "Catching", "Short Route Running", "Pass Block", "Awareness", "Stamina"],
    "FB": ["Overall", "Lead Block", "Run Block", "Impact Blocking", "Strength", "Awareness", "Carrying",
           "Trucking", "Catching", "Short Route Running", "Stamina"],
    "WR": ["Overall", "Speed", "Acceleration", "Change of Direction", "Catching", "Catch in Traffic",
           "Spectacular Catch", "Short Route Running", "Medium Route Running", "Deep Route Running", "Release",
           "Jumping", "Strength", "Juke Move", "Ball Carrier Vision", "Awareness", "Stamina"],
    "TE": ["Overall", "Catching", "Catch in Traffic", "Spectacular Catch", "Short Route Running",
           "Medium Route Running", "Release", "Speed", "Acceleration", "Carrying", "Run Block", "Pass Block",
           "Pass Block Finesse", "Strength", "Awareness", "Stamina"],
    "OL": ["Overall", "Strength", "Run Block", "Run Block Power", "Run Block Finesse",
           "Pass Block", "Pass Block Power", "Pass Block Finesse", "Impact Blocking", "Lead Block",
           "Acceleration", "Agility", "Awareness", "Stamina"],
    "DL": ["Overall", "Strength", "Block Shedding", "Power Moves", "Finesse Moves", "Pursuit",
           "Tackle", "Hit Power", "Speed", "Acceleration", "Play Recognition", "Awareness", "Stamina"],
    "LB": ["Overall", "Tackle", "Hit Power", "Pursuit", "Play Recognition", "Block Shedding", "Strength",
           "Zone Coverage", "Man Coverage", "Speed", "Acceleration", "Change of Direction",
           "Power Moves", "Finesse Moves", "Awareness", "Stamina"],
    "CB": ["Overall", "Speed", "Acceleration", "Change of Direction", "Man Coverage", "Zone Coverage", "Press",
           "Strength", "Play Recognition", "Tackle", "Jumping", "Catching", "Awareness", "Stamina"],
    "S": ["Overall", "Speed", "Acceleration", "Zone Coverage", "Man Coverage", "Play Recognition", "Tackle",
          "Hit Power", "Pursuit", "Awareness", "Stamina"],
    "K": ["Overall", "Kick Power", "Kick Accuracy"],
    "P": ["Overall", "Kick Power", "Kick Accuracy"],
}

# Rating numbers where behavior changes (tooltips in the ratings form).
RATING_HELP: dict[str, str] = {
    "Awareness": "The most widely read rating. Real changes at 70, 80 and 90: 70 = defenders try jump "
                 "swats, rushers keep using moves; 80 = rushers counter to the other side; 80→90 = CPU QB "
                 "reads speed up. Pass breakup chance averages Awareness with coverage: 6% at 80, 42% at 90.",
    "Stamina": "Full fatigue removes 40% of the Awareness above 25 (an 85 plays like a 61 when exhausted). "
               "Not in any archetype's Overall, so check it on every starter.",
    "Throw Power": "Max distance: about 46 yds at 75, 49 at 80, 56 at 90, 71 at 99.",
    "Release": "70 = good, 85 = elite release against press.",
    "Short Route Running": "70 = good, 85 = elite.",
    "Medium Route Running": "70 = good, 85 = elite.",
    "Deep Route Running": "70 = good, 85 = elite.",
    "Juke Move": "Animation tiers: 78 = second best, 90 = best.",
    "Trucking": "Animation tiers: 78 = second best, 90 = best.",
    "Stiff Arm": "Animation tiers: 78 = second best, 90 = best.",
    "Spin Move": "Animation tiers: 79 = second best, 88 = best.",
    "Catching": "User catch timing: about 5 frames of safe early window at 70, 20 at 96+.",
    "Catch in Traffic": "Around 70 it starts to offset tight coverage on All-American and Heisman.",
    "Pass Block": "Stunt pickup = 0.6 × Pass Block + 0.4 × Awareness.",
    "Finesse Moves": "Snap timing = 0.7 × Awareness + 0.3 × Finesse Moves.",
}


@dataclass(frozen=True)
class Archetype:
    name: str
    built_on: tuple[str, ...]   # the ratings that move this archetype's Overall most (rating names above)
    strength: str
    weakness: str


# Archetypes are listed per family, which is the position group except that the defensive line
# splits into ends (EDGE) and tackles (DT): they share a ratings list but not archetypes.
POSITION_FAMILY = {**POSITION_GROUPS, "LEDG": "EDGE", "REDG": "EDGE", "DT": "DT"}

A = Archetype
ARCHETYPES: dict[str, tuple[Archetype, ...]] = {
    "QB": (
        A("Pocket Passer", ("Medium Accuracy", "Deep Accuracy", "Short Accuracy", "Awareness"),
          "Full-field reads from a clean pocket", "Little escape when protection breaks"),
        A("Backfield Creator", ("Awareness", "Medium Accuracy", "Throw on the Run"),
          "Bootlegs and off-schedule throws", "Can hold the ball and invite sacks"),
        A("Dual Threat", ("Awareness", "Deep Accuracy", "Throw on the Run"),
          "Stresses the run fit and the deep safety", "Short and Medium Accuracy may lag"),
        A("Pure Runner", ("Acceleration", "Carrying", "Juke Move", "Awareness"),
          "An extra runner in the option game", "Accuracy isn't in his top drivers"),
    ),
    "RB": (
        A("East/West Playmaker", ("Juke Move", "Ball Carrier Vision", "Spin Move", "Acceleration"),
          "Space, stretch and toss", "Contact between the tackles"),
        A("Backfield Threat", ("Agility", "Spin Move", "Acceleration", "Short Route Running"),
          "Mismatch receiver on linebackers", "Short yardage"),
        A("Contact Seeker", ("Toughness", "Stiff Arm", "Ball Carrier Vision", "Carrying"),
          "Repeated inside carries", "Long speed and routes"),
        A("Elusive Bruiser", ("Juke Move", "Trucking", "Ball Carrier Vision", "Stiff Arm"),
          "Most complete runner", "Usually not a specialist receiver"),
        A("North/South Receiver", ("Short Route Running", "Stiff Arm", "Strength"),
          "Physical checkdown target", "Making defenders miss"),
        A("North/South Blocker", ("Awareness", "Strength", "Trucking"),
          "Protection and downhill runs", "Breakaway speed"),
    ),
    "FB": (
        A("Blocking", ("Lead Block", "Awareness", "Run Block"),
          "Isolation, power, goal line", "Little threat with the ball"),
        A("Utility", ("Carrying", "Impact Blocking", "Short Route Running"),
          "Flats, dives, split-flow blocks", "Weaker lead blocker"),
    ),
    "WR": (
        A("Speedster", ("Deep Route Running", "Catching", "Speed", "Acceleration"),
          "Clears out safeties, takes deep shots", "Press and contested catches"),
        A("Route Artist", ("Medium Route Running", "Short Route Running", "Release", "Catching"),
          "Separates from man at every depth", "Smaller size and blocking"),
        A("Elusive Route Runner", ("Change of Direction", "Catching", "Juke Move", "Medium Route Running"),
          "Option routes and yards after the catch", "Physical corners at the line"),
        A("Physical Route Runner", ("Short Route Running", "Release", "Catch in Traffic"),
          "Boundary X receiver against press", "Pure top-end speed"),
        A("Contested Specialist", ("Jumping", "Spectacular Catch", "Catch in Traffic"),
          "Fades, red zone, third down", "Separation on sharp breaks"),
        A("Gritty Possession", ("Short Route Running", "Catching", "Catch in Traffic"),
          "Chains, blocking, run-pass options", "Deep separation"),
        A("Gadget", ("Acceleration", "Ball Carrier Vision", "Change of Direction"),
          "Screens, jet sweeps, touch passes", "Full route tree"),
    ),
    "TE": (
        A("Vertical Threat", ("Spectacular Catch", "Catching", "Awareness", "Release"),
          "Seams against linebackers and split safeties", "Inline run blocking"),
        A("Physical Route Runner", ("Medium Route Running", "Acceleration", "Catch in Traffic"),
          "Crossers, digs, isolated matchups", "Blocking stronger edges"),
        A("Pure Possession", ("Medium Route Running", "Carrying", "Awareness"),
          "Sit-down routes against zone", "Running past anyone"),
        A("Gritty Possession", ("Catching", "Awareness", "Pass Block", "Run Block"),
          "True every-down tight end", "No single dominant trait"),
        A("Pure Blocker", ("Pass Block Finesse", "Run Block", "Strength"),
          "A sixth lineman", "Little route threat"),
    ),
    "OL": (
        A("Pass Protector", ("Awareness", "Pass Block", "Pass Block Power", "Pass Block Finesse"),
          "Dropback protection and stunts", "Moving defenders in the run game"),
        A("Raw Strength", ("Run Block Power", "Pass Block Power", "Impact Blocking"),
          "Double teams and bull rushes", "Quick edges and long pulls"),
        A("Agile", ("Awareness", "Run Block Finesse", "Impact Blocking"),
          "Reach blocks, pulls, screens", "Heavy tackles over his nose"),
        A("Well-Rounded", ("Run Block", "Run Block Power", "Run Block Finesse"),
          "Schemes that mix zone and gap runs", "No matchup he dominates"),
    ),
    "EDGE": (
        A("Speed Rusher", ("Acceleration", "Tackle", "Speed", "Finesse Moves"),
          "Wide rush on passing downs", "Runs straight at him"),
        A("Power Rusher", ("Power Moves", "Speed", "Acceleration", "Strength"),
          "Collapses the edge, three-down end", "Finesse counters, dropping in coverage"),
        A("Pure Power", ("Strength", "Hit Power", "Block Shedding"),
          "Sets a heavy edge, slides inside", "Chasing mobile quarterbacks"),
        A("Edge Setter", ("Play Recognition", "Tackle", "Block Shedding"),
          "Outside runs and option", "Third-and-long rush"),
    ),
    "DT": (
        A("Gap Specialist", ("Tackle", "Block Shedding", "Strength"),
          "Nose who holds against double teams", "Little pass rush"),
        A("Power Rusher", ("Power Moves", "Awareness", "Strength"),
          "Pushes the pocket up the middle", "Lateral runs"),
        A("Pure Power", ("Power Moves", "Block Shedding", "Strength"),
          "Early-down two-way tackle", "Range and stamina"),
        A("Speed Rusher", ("Finesse Moves", "Awareness", "Tackle"),
          "Attacks one gap, runs stunts", "Double teams and gap runs"),
    ),
    "LB": (
        A("Lurker", ("Tackle", "Zone Coverage", "Awareness", "Acceleration"),
          "Middle zones and passing downs", "Guards climbing to him"),
        A("Signal Caller", ("Tackle", "Pursuit", "Play Recognition"),
          "Finds the ball, cleans up runs", "Man coverage on fast targets"),
        A("Thumper", ("Tackle", "Pursuit", "Awareness", "Strength"),
          "Downhill fits against heavy sets", "Space, and tight ends up the seam"),
    ),
    "CB": (
        A("Bump and Run", ("Acceleration", "Speed", "Man Coverage", "Press"),
          "Isolated press-man", "Zone eyes and run support"),
        A("Boundary", ("Acceleration", "Play Recognition", "Change of Direction", "Tackle"),
          "Short side, slot, run support", "Coverage ratings aren't in his top five"),
        A("Field", ("Speed", "Acceleration", "Man Coverage", "Zone Coverage"),
          "Covers the wide side in any call", "Physical receivers"),
        A("Zone", ("Zone Coverage", "Acceleration", "Speed", "Awareness"),
          "Cover 2, Cover 3, Quarters", "Press isn't in his top five"),
    ),
    "S": (
        A("Coverage Specialist", ("Awareness", "Zone Coverage", "Speed"),
          "Deep middle, halves, quarters", "Taking on blocks in the box"),
        A("Box Specialist", ("Tackle", "Play Recognition", "Awareness"),
          "Eighth man in the box, tight ends", "Deep range"),
        A("Hybrid", ("Pursuit", "Awareness", "Tackle", "Speed"),
          "Rotates between deep and the box", "Master of neither job"),
    ),
    # Not covered by the ratings paper: these follow the game's kicker and punter types.
    "K": (
        A("Accurate", ("Kick Accuracy",), "Makes the kicks he should", "Range on long field goals"),
        A("Power", ("Kick Power",), "Long field goals and touchbacks", "Consistency"),
    ),
    "P": (
        A("Accurate", ("Kick Accuracy",), "Pins punts inside the 20", "Distance"),
        A("Power", ("Kick Power",), "Flips field position", "Placement"),
    ),
}
ARCHETYPE_NAMES = sorted({a.name for family in ARCHETYPES.values() for a in family})


def position_family(position: str | None) -> str | None:
    return POSITION_FAMILY.get(position) if position else None


def archetypes_for(position: str | None) -> tuple[Archetype, ...]:
    return ARCHETYPES.get(position_family(position), ())


def find_archetype(position: str | None, name: str | None) -> Archetype | None:
    return next((a for a in archetypes_for(position) if a.name == name), None)


def archetype_label(position: str | None, name: str | None) -> str | None:
    """'WR · Speedster'. Names repeat across positions (WR and TE Physical Route Runner)."""
    if not name or not isinstance(name, str):
        return None
    family = position_family(position)
    return f"{family} · {name}" if family else name


def rating_form_attributes(position: str | None, archetype: str | None,
                           already_saved: list[str] | tuple[str, ...] = ()) -> list[tuple[str, bool]]:
    """Ratings for the entry form as (rating, is_archetype_driver): Overall, the archetype's drivers,
    the rest of the position's list, then anything already saved for the snapshot that the list no
    longer has (so re-saving never deletes it)."""
    base = POSITION_ATTRIBUTES.get(POSITION_GROUPS.get(position, ""), ["Overall"])
    arch = find_archetype(position, archetype)
    drivers = [r for r in (arch.built_on if arch else ()) if r != "Overall"]
    ordered = ["Overall", *drivers, *base, *already_saved]
    seen: set[str] = set()
    out = []
    for r in ordered:
        if r not in seen:
            seen.add(r)
            out.append((r, r in drivers))
    return out


# ---------------------------------------------------------------------------
# Matchups by archetype (the paper's matchup tables)
#
# Each row is an offensive archetype with the defenders it beats ("attack") and the
# defenders who give it trouble ("careful"). Archetype references are (family, name);
# the text columns keep the paper's wording, which includes non-archetype advice.
# For an OL row, attack = rushers he handles and careful = rushers he struggles with.
# ---------------------------------------------------------------------------
@dataclass(frozen=True)
class Matchup:
    family: str
    archetype: str
    attack: tuple[tuple[str, str], ...]
    careful: tuple[tuple[str, str], ...]
    attack_text: str
    careful_text: str
    why: str = ""


M = Matchup
_SPEED_RUSHERS = (("EDGE", "Speed Rusher"), ("DT", "Speed Rusher"))
_POWER_RUSHERS = (("EDGE", "Power Rusher"), ("DT", "Power Rusher"))
_PURE_POWER = (("EDGE", "Pure Power"), ("DT", "Pure Power"))
MATCHUPS: tuple[Matchup, ...] = (
    # Receiver against corner
    M("WR", "Speedster", (("CB", "Zone"),), (("CB", "Bump and Run"),),
      "Zone corner in off coverage", "Bump and Run in press", "Speed needs a clean release"),
    M("WR", "Route Artist", (("CB", "Bump and Run"), ("CB", "Field")), (("CB", "Zone"),),
      "Bump and Run playing off, Field", "Zone corner sitting on the break", "Route breaks matter most against man"),
    M("WR", "Elusive Route Runner", (("CB", "Bump and Run"),), (("CB", "Boundary"),),
      "Bump and Run in space, linebackers", "Boundary corner in the slot",
      "Boundary corners also build on Change of Direction"),
    M("WR", "Physical Route Runner", (("CB", "Zone"), ("CB", "Field")), (("CB", "Bump and Run"),),
      "Zone or Field corner in press", "Bump and Run with high Press", "Release and strength win the first two yards"),
    M("WR", "Contested Specialist", (), (),
      "Shorter corners, especially in the red zone", "A corner with high Awareness and the Knockout ability",
      "Breakups and knockouts cancel jump balls"),
    M("WR", "Gritty Possession", (("CB", "Zone"),), (("CB", "Bump and Run"),),
      "Zone corners, soft Cover 3", "Bump and Run alone outside", "He finds space better than he creates it"),
    M("WR", "Gadget", (), (("CB", "Boundary"),),
      "Corners with low Tackle", "Boundary corner", "Boundary corners tackle well and read plays quickly"),
    # Tight end and back against linebacker or safety
    M("TE", "Vertical Threat", (("LB", "Thumper"), ("S", "Box Specialist")), (("S", "Coverage Specialist"),),
      "Thumper, Box Specialist", "Coverage Specialist"),
    M("TE", "Physical Route Runner", (("LB", "Signal Caller"),), (("S", "Hybrid"),),
      "Signal Caller in man", "Hybrid safety"),
    M("TE", "Pure Possession", (("LB", "Thumper"),), (("LB", "Lurker"),),
      "Zones with a Thumper underneath", "Lurker"),
    M("TE", "Gritty Possession", (("LB", "Thumper"),), (("LB", "Lurker"),),
      "Zones with a Thumper underneath", "Lurker"),
    M("TE", "Pure Blocker", (("EDGE", "Speed Rusher"),), (("EDGE", "Edge Setter"),),
      "Speed Rusher end", "Edge Setter"),
    M("RB", "Backfield Threat", (("LB", "Thumper"), ("LB", "Signal Caller")), (("LB", "Lurker"),),
      "Any Thumper or Signal Caller in man", "Lurker, or a safety walked down"),
    M("RB", "East/West Playmaker", (("LB", "Thumper"),), (("S", "Hybrid"), ("EDGE", "Edge Setter")),
      "Thumper in space", "Hybrid safety, Edge Setter"),
    M("RB", "Contact Seeker", (("LB", "Lurker"), ("S", "Coverage Specialist")),
      (("LB", "Thumper"), ("DT", "Gap Specialist")),
      "Lurker, Coverage Specialist", "Thumper, Gap Specialist"),
    M("RB", "Elusive Bruiser", (), (("LB", "Thumper"),),
      "Nickel and dime boxes", "Heavy box with a Thumper"),
    # Blocker against rusher
    M("OL", "Pass Protector", (*_SPEED_RUSHERS, *_POWER_RUSHERS), _PURE_POWER,
      "Speed and Power Rushers, stunts", "Pure Power on run downs", "Help him with double teams and zone runs"),
    M("OL", "Raw Strength", (*_PURE_POWER, ("DT", "Gap Specialist")), _SPEED_RUSHERS,
      "Pure Power, Gap Specialist", "Speed Rusher", "Help him with a chip, slide or quick throw"),
    M("OL", "Agile", _SPEED_RUSHERS, (("DT", "Gap Specialist"), *_PURE_POWER),
      "Speed Rusher, linebackers in space", "Gap Specialist, Pure Power",
      "Help him with angles, reach blocks, double teams"),
    M("OL", "Well-Rounded", (), (),
      "Average rushers of any type", "The other team's best rusher", "Help him with a slide toward the threat"),
    # Quarterback against pressure and coverage
    M("QB", "Pocket Passer", (), (), "Zone shells with four rushers", "Interior pressure"),
    M("QB", "Backfield Creator", (), (), "Man coverage with backs turned", "Disciplined contain and a spy"),
    M("QB", "Dual Threat", (), (("EDGE", "Edge Setter"), ("S", "Hybrid")),
      "Man coverage, light boxes", "Edge Setter end, Hybrid safety"),
    M("QB", "Pure Runner", (), (), "Two-high shells with light boxes", "Loaded boxes that force throws"),
)


@dataclass(frozen=True)
class MatchupNote:
    """What one player's archetype means for the other side. counters = archetypes on the
    other side who win this matchup; beaten_by_him = archetypes on the other side he beats."""
    headline: str
    counters: tuple[tuple[str, str], ...]
    beaten_by_him: tuple[tuple[str, str], ...]
    why: str = ""


def matchup_notes(position: str | None, archetype: str | None) -> list[MatchupNote]:
    """Every matchup row that mentions this player's archetype, from the other side's view."""
    family = position_family(position)
    if not family or not archetype:
        return []
    me = (family, archetype)
    notes = []
    for m in MATCHUPS:
        if (m.family, m.archetype) == me:
            notes.append(MatchupNote(
                f"Best against: {m.attack_text}. Struggles against: {m.careful_text}.",
                counters=m.careful, beaten_by_him=m.attack, why=m.why))
        elif me in m.attack:
            notes.append(MatchupNote(f"A {m.family} {m.archetype} beats him ({m.attack_text}).",
                                     counters=((m.family, m.archetype),), beaten_by_him=(), why=m.why))
        elif me in m.careful:
            notes.append(MatchupNote(f"He gives a {m.family} {m.archetype} trouble ({m.careful_text}).",
                                     counters=(), beaten_by_him=((m.family, m.archetype),), why=m.why))
    return notes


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
# archetype sits last in the table (added after the stat columns) but is entered with the ID columns.
OPP_PLAYER_ID_COLS = ["name", "position", "class_year", "overall", "archetype"]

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
