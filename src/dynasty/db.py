"""SQLite connection + schema bootstrap."""

from __future__ import annotations

import csv
import io
import sqlite3
from datetime import datetime
from importlib import resources
from pathlib import Path

import pandas as pd

from . import config

SCHEMA_SQL = resources.files("dynasty").joinpath("schema.sql").read_text(encoding="utf-8")

# The game's team list. Loaded once per database (tracked with PRAGMA user_version).
TEAM_CATALOG_FILE = "teams_ncaa27.csv"
TEAM_CATALOG_YEAR = 2026
TEAMS_SEEDED_VERSION = 2


def connect(path: str | Path | None = None) -> sqlite3.Connection:
    """Open the database (creating it + any missing tables). Use ':memory:' in tests."""
    target = str(path) if path is not None else str(config.db_path())
    if target != ":memory:":
        Path(target).parent.mkdir(parents=True, exist_ok=True)
    conn = sqlite3.connect(target, check_same_thread=False)
    conn.row_factory = sqlite3.Row
    conn.execute("PRAGMA foreign_keys = ON")
    conn.executescript(SCHEMA_SQL)
    _migrate(conn)
    return conn


# Pre-opp_key_player databases kept the opponent's leaders as columns on game_opponent_scouting.
_LEGACY_LEADERS = {
    "passer": {"top_passer_name": "name", "top_passer_cmp": "completions", "top_passer_att": "attempts",
               "top_passer_yds": "yards", "top_passer_td": "touchdowns", "top_passer_int": "interceptions"},
    "rusher": {"top_rusher_name": "name", "top_rusher_att": "attempts", "top_rusher_yds": "yards",
               "top_rusher_td": "touchdowns"},
    "receiver": {"top_receiver_name": "name", "top_receiver_rec": "receptions", "top_receiver_yds": "yards",
                 "top_receiver_td": "touchdowns"},
}


def team_catalog() -> list[dict[str, str]]:
    text = resources.files("dynasty").joinpath(TEAM_CATALOG_FILE).read_text(encoding="utf-8")
    return list(csv.DictReader(io.StringIO(text)))


def _seed_teams(conn: sqlite3.Connection) -> None:
    """Add the game's teams to TEAM_CATALOG_YEAR. A team you already created under the same
    name keeps its id (so its games stay linked) and becomes a catalog team."""
    if conn.execute("PRAGMA user_version").fetchone()[0] >= TEAMS_SEEDED_VERSION:
        return
    catalog = team_catalog()
    with conn:
        conn.executemany(
            "INSERT INTO team (name, is_custom) VALUES (?, 0) ON CONFLICT (name) DO UPDATE SET is_custom = 0",
            [(t["name"],) for t in catalog],
        )
        conn.executemany(
            "INSERT INTO team_season (team_id, year, conference) "
            "SELECT team_id, ?, ? FROM team WHERE name = ? "
            "ON CONFLICT (team_id, year) DO UPDATE SET "
            "conference = COALESCE(team_season.conference, excluded.conference)",
            [(TEAM_CATALOG_YEAR, t["conference"], t["name"]) for t in catalog],
        )
        conn.execute(f"PRAGMA user_version = {TEAMS_SEEDED_VERSION}")


def _migrate(conn: sqlite3.Connection) -> None:
    # Older databases kept conference (and briefly year) on team. Move them to team_season,
    # adding each existing team to the catalog year and every year you have a season.
    team_cols = {r["name"] for r in conn.execute("PRAGMA table_info(team)")}
    if "conference" in team_cols:
        with conn:
            if "is_custom" not in team_cols:
                conn.execute("ALTER TABLE team ADD COLUMN is_custom INTEGER NOT NULL DEFAULT 1 "
                             "CHECK (is_custom IN (0, 1))")
            has_year = "year" in team_cols
            first_year = "t.year" if has_year else str(TEAM_CATALOG_YEAR)
            years = f"SELECT year FROM season UNION SELECT {TEAM_CATALOG_YEAR}"
            if has_year:
                years += " UNION SELECT year FROM team"
            conn.execute(
                f"""INSERT OR IGNORE INTO team_season (team_id, year, conference)
                    SELECT t.team_id, y.year, t.conference FROM team t
                    JOIN ({years}) y ON y.year >= {first_year}"""
            )
            conn.execute("ALTER TABLE team DROP COLUMN conference")
            if "year" in team_cols:
                conn.execute("ALTER TABLE team DROP COLUMN year")
    _seed_teams(conn)

    if "archetype" not in {r["name"] for r in conn.execute("PRAGMA table_info(opp_key_player)")}:
        with conn:
            conn.execute("ALTER TABLE opp_key_player ADD COLUMN archetype TEXT")

    if "is_rivalry_game" not in {r["name"] for r in conn.execute("PRAGMA table_info(game)")}:
        with conn:
            conn.execute("ALTER TABLE game ADD COLUMN is_rivalry_game INTEGER NOT NULL DEFAULT 0 "
                         "CHECK (is_rivalry_game IN (0, 1))")

    if "weather" not in {r["name"] for r in conn.execute("PRAGMA table_info(game)")}:
        with conn:
            conn.execute("ALTER TABLE game ADD COLUMN weather TEXT")

    cols = {r["name"] for r in conn.execute("PRAGMA table_info(game_opponent_scouting)")}
    if "top_passer_name" not in cols:
        return
    with conn:
        for role, mapping in _LEGACY_LEADERS.items():
            src = ", ".join(mapping)
            dst = ", ".join(mapping.values())
            name_col = next(iter(mapping))
            conn.execute(
                f"INSERT OR IGNORE INTO opp_key_player (game_id, role, slot, {dst}) "
                f"SELECT game_id, ?, 1, {src} FROM game_opponent_scouting "
                f"WHERE {name_col} IS NOT NULL AND TRIM({name_col}) <> ''",
                (role,),
            )
        for mapping in _LEGACY_LEADERS.values():
            for col in mapping:
                conn.execute(f"ALTER TABLE game_opponent_scouting DROP COLUMN {col}")


def read_df(conn: sqlite3.Connection, sql: str, params: tuple | list = ()) -> pd.DataFrame:
    return pd.read_sql_query(sql, conn, params=params)


def backup(conn: sqlite3.Connection, dest_dir: Path) -> Path:
    """Consistent snapshot using SQLite's online backup API (safe while the app is open)."""
    dest_dir.mkdir(parents=True, exist_ok=True)
    dest = dest_dir / f"dynasty_{datetime.now():%Y%m%d_%H%M%S}.db"
    out = sqlite3.connect(dest)
    try:
        conn.backup(out)
    finally:
        out.close()
    return dest
