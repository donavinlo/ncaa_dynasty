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
TEAMS_SEEDED_VERSION = 1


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
    """Add the game's teams. A team you already created under the same name keeps its
    id (so its games stay linked) and becomes a catalog team."""
    if conn.execute("PRAGMA user_version").fetchone()[0] >= TEAMS_SEEDED_VERSION:
        return
    with conn:
        conn.executemany(
            "INSERT INTO team (name, year, conference, is_custom) VALUES (?, ?, ?, 0) "
            "ON CONFLICT (name) DO UPDATE SET is_custom = 0, "
            "conference = COALESCE(team.conference, excluded.conference)",
            [(t["name"], TEAM_CATALOG_YEAR, t["conference"]) for t in team_catalog()],
        )
        conn.execute(f"PRAGMA user_version = {TEAMS_SEEDED_VERSION}")


def _migrate(conn: sqlite3.Connection) -> None:
    team_cols = {r["name"] for r in conn.execute("PRAGMA table_info(team)")}
    if "year" not in team_cols:
        # Teams created before the catalog existed are custom teams.
        with conn:
            conn.execute(f"ALTER TABLE team ADD COLUMN year INTEGER NOT NULL DEFAULT {TEAM_CATALOG_YEAR}")
            conn.execute("ALTER TABLE team ADD COLUMN is_custom INTEGER NOT NULL DEFAULT 1 "
                         "CHECK (is_custom IN (0, 1))")
    _seed_teams(conn)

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
