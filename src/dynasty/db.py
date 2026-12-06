"""SQLite connection + schema bootstrap."""

from __future__ import annotations

import sqlite3
from datetime import datetime
from importlib import resources
from pathlib import Path

import pandas as pd

from . import config

SCHEMA_SQL = resources.files("dynasty").joinpath("schema.sql").read_text(encoding="utf-8")


def connect(path: str | Path | None = None) -> sqlite3.Connection:
    """Open the database (creating it + any missing tables). Use ':memory:' in tests."""
    target = str(path) if path is not None else str(config.db_path())
    if target != ":memory:":
        Path(target).parent.mkdir(parents=True, exist_ok=True)
    conn = sqlite3.connect(target, check_same_thread=False)
    conn.row_factory = sqlite3.Row
    conn.execute("PRAGMA foreign_keys = ON")
    conn.executescript(SCHEMA_SQL)
    return conn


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
