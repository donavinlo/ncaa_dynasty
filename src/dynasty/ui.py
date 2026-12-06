"""Small Streamlit helpers shared by the pages."""

from __future__ import annotations

import sqlite3

import pandas as pd
import streamlit as st

from . import db, queries


def conn() -> sqlite3.Connection:
    # A fresh connection per script run is cheap for SQLite and avoids thread issues.
    return db.connect()


def flash(message: str) -> None:
    """Show a success message on the next run (survives st.rerun())."""
    st.session_state["_flash"] = message


def show_flash() -> None:
    if msg := st.session_state.pop("_flash", None):
        st.success(msg)


def saved(message: str, *editor_keys: str) -> None:
    """After a successful save: clear data_editor edit state (so edits aren't re-applied
    on top of the freshly loaded data), queue a message, and rerun."""
    for key in editor_keys:
        st.session_state.pop(key, None)
    flash(message)
    st.rerun()


def select_season_next_run(season_id: int) -> None:
    st.session_state["_select_season"] = season_id


def current_season(c: sqlite3.Connection) -> pd.Series | None:
    sid = st.session_state.get("season_id")
    if sid is None:
        return None
    s = queries.seasons(c)
    match = s[s.season_id == sid]
    return None if match.empty else match.iloc[0]


def require_season(c: sqlite3.Connection) -> pd.Series:
    season = current_season(c)
    if season is None:
        st.warning("Create a season on the **Setup** page first.")
        st.stop()
    return season


def int_or_none(v):
    return None if v is None or pd.isna(v) else int(v)
