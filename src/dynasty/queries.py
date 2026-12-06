"""All reads. Functions return pandas DataFrames (or dicts for single rows)."""

from __future__ import annotations

import sqlite3

import pandas as pd

from . import domain
from .db import read_df

PLAYER_NAME = "p.first_name || ' ' || p.last_name"


def _to_numeric(df: pd.DataFrame, cols: list[str]) -> pd.DataFrame:
    # An all-NULL SQLite column arrives as dtype=object; force numeric so math,
    # groupby means, and Streamlit NumberColumns behave.
    for c in cols:
        if c in df:
            df[c] = pd.to_numeric(df[c], errors="coerce")
    return df


# ---------------------------------------------------------------------------
# Reference data
# ---------------------------------------------------------------------------
def teams(conn: sqlite3.Connection) -> pd.DataFrame:
    return read_df(conn, "SELECT team_id, name, conference FROM team ORDER BY name")


def seasons(conn: sqlite3.Connection) -> pd.DataFrame:
    df = read_df(
        conn,
        """SELECT s.season_id, s.year, s.my_team_id, t.name AS my_team, s.head_coach, s.final_rank, s.notes
           FROM season s JOIN team t ON t.team_id = s.my_team_id
           ORDER BY s.year""",
    )
    return _to_numeric(df, ["final_rank"])


def previous_season_id(conn: sqlite3.Connection, season_id: int) -> int | None:
    row = conn.execute(
        "SELECT season_id FROM season WHERE year < (SELECT year FROM season WHERE season_id = ?) "
        "ORDER BY year DESC LIMIT 1",
        (season_id,),
    ).fetchone()
    return row[0] if row else None


# ---------------------------------------------------------------------------
# Roster & players
# ---------------------------------------------------------------------------
def _position_sort(df: pd.DataFrame) -> pd.DataFrame:
    order = {p: i for i, p in enumerate(domain.POSITIONS)}
    return (
        df.assign(_pos=df["position"].map(order).fillna(99))
        .sort_values(["_pos", "overall"], ascending=[True, False])
        .drop(columns="_pos")
        .reset_index(drop=True)
    )


def roster(conn: sqlite3.Connection, season_id: int) -> pd.DataFrame:
    df = read_df(
        conn,
        """SELECT p.player_id, p.first_name, p.last_name, ps.position, ps.jersey, ps.class_year,
                  ps.redshirting, ps.overall, ps.dev_trait, ps.archetype,
                  p.recruit_stars, p.hometown, p.home_state, p.acquired_via, p.departure_reason
           FROM player_season ps JOIN player p ON p.player_id = ps.player_id
           WHERE ps.season_id = ?""",
        (season_id,),
    )
    df["redshirting"] = df["redshirting"].astype(bool)
    df = _to_numeric(df, ["player_id", "jersey", "overall", "recruit_stars"])
    return _position_sort(df)


def pending_returners(conn: sqlite3.Connection, season_id: int) -> pd.DataFrame:
    """Last season's players who should be back this season but aren't on the roster yet
    (not departed, eligibility left)."""
    prev_sid = previous_season_id(conn, season_id)
    if prev_sid is None:
        return pd.DataFrame(columns=["player_id", "name", "position", "class_year", "next_class"])
    df = read_df(
        conn,
        f"""SELECT p.player_id, {PLAYER_NAME} AS name, ps.position, ps.class_year, ps.redshirting
            FROM player_season ps JOIN player p ON p.player_id = ps.player_id
            WHERE ps.season_id = ? AND p.departure_reason IS NULL
              AND ps.player_id NOT IN (SELECT player_id FROM player_season WHERE season_id = ?)""",
        (prev_sid, season_id),
    )
    df["next_class"] = [domain.next_class_year(c, bool(r)) for c, r in zip(df.class_year, df.redshirting)]
    return df[df.next_class.notna()].drop(columns="redshirting").reset_index(drop=True)


def returning_defaults(conn: sqlite3.Connection, player_id: int, season_id: int) -> dict:
    """Pre-fill values for putting a player on `season_id`'s roster, from their most recent
    earlier season: same position/jersey/OVR/dev/archetype, class advanced."""
    row = conn.execute(
        """SELECT ps.* FROM player_season ps JOIN season s ON s.season_id = ps.season_id
           WHERE ps.player_id = ? AND s.year < (SELECT year FROM season WHERE season_id = ?)
           ORDER BY s.year DESC LIMIT 1""",
        (player_id, season_id),
    ).fetchone()
    if row is None:
        return {}
    out = {k: row[k] for k in ("position", "jersey", "overall", "dev_trait", "archetype")}
    # Out of eligibility (e.g. a re-added senior) → keep their last class rather than guess.
    out["class_year"] = domain.next_class_year(row["class_year"], bool(row["redshirting"])) or row["class_year"]
    return out


def player_label(row) -> str:
    jersey = "" if pd.isna(row["jersey"]) else f" #{int(row['jersey'])}"
    return f"{row['position']}{jersey} {row['first_name']} {row['last_name']}"


def roster_labels(conn: sqlite3.Connection, season_id: int) -> dict[str, int]:
    """'QB #7 John Smith' -> player_id, for dropdowns."""
    df = roster(conn, season_id)
    return {player_label(r): int(r["player_id"]) for _, r in df.iterrows()}


def players(conn: sqlite3.Connection) -> pd.DataFrame:
    """Every player ever, with the span of seasons they were on the roster."""
    return read_df(
        conn,
        f"""SELECT p.player_id, {PLAYER_NAME} AS name,
                   (SELECT ps2.position FROM player_season ps2 JOIN season s2 ON s2.season_id = ps2.season_id
                     WHERE ps2.player_id = p.player_id ORDER BY s2.year DESC LIMIT 1) AS position,
                   MIN(s.year) AS first_year, MAX(s.year) AS last_year, p.departure_reason
            FROM player p
            LEFT JOIN player_season ps ON ps.player_id = p.player_id
            LEFT JOIN season s ON s.season_id = ps.season_id
            GROUP BY p.player_id
            ORDER BY last_year DESC, p.last_name""",
    )


def player(conn: sqlite3.Connection, player_id: int) -> dict:
    row = conn.execute("SELECT * FROM player WHERE player_id = ?", (player_id,)).fetchone()
    return dict(row) if row else {}


def player_seasons(conn: sqlite3.Connection, player_id: int) -> pd.DataFrame:
    """The player's lineage: one row per season on the roster."""
    return read_df(
        conn,
        """SELECT s.season_id, s.year, t.name AS team, ps.position, ps.jersey, ps.class_year,
                  ps.redshirting, ps.overall, ps.dev_trait, ps.archetype
           FROM player_season ps
           JOIN season s ON s.season_id = ps.season_id
           JOIN team t ON t.team_id = s.my_team_id
           WHERE ps.player_id = ?
           ORDER BY s.year""",
        (player_id,),
    )


def ratings(conn: sqlite3.Connection, player_id: int) -> pd.DataFrame:
    df = read_df(
        conn,
        """SELECT s.year, r.season_id, r.phase, r.attribute, r.value
           FROM player_rating r JOIN season s ON s.season_id = r.season_id
           WHERE r.player_id = ?""",
        (player_id,),
    )
    if df.empty:
        return df
    phase_order = {p: i for i, p in enumerate(domain.RATING_PHASES)}
    df["snapshot"] = df["year"].astype(str) + " " + df["phase"]
    df["_order"] = df["year"] * 10 + df["phase"].map(phase_order)
    return df.sort_values("_order").drop(columns="_order")


def awards(conn: sqlite3.Connection, player_id: int | None = None) -> pd.DataFrame:
    where, params = ("WHERE a.player_id = ?", (player_id,)) if player_id else ("", ())
    return read_df(
        conn,
        f"""SELECT s.year, {PLAYER_NAME} AS player, a.award_name, a.result
            FROM award a JOIN season s ON s.season_id = a.season_id JOIN player p ON p.player_id = a.player_id
            {where} ORDER BY s.year DESC, a.award_name""",
        params,
    )


def all_americans(conn: sqlite3.Connection, player_id: int | None = None) -> pd.DataFrame:
    where, params = ("WHERE aa.player_id = ?", (player_id,)) if player_id else ("", ())
    return read_df(
        conn,
        f"""SELECT s.year, {PLAYER_NAME} AS player, aa.position, aa.team_level
            FROM all_american aa JOIN season s ON s.season_id = aa.season_id
            JOIN player p ON p.player_id = aa.player_id
            {where} ORDER BY s.year DESC, aa.team_level""",
        params,
    )


# ---------------------------------------------------------------------------
# Games
# ---------------------------------------------------------------------------
TEAM_STAT_COLS = [name for name, _ in domain.TEAM_STATS] + ["possession_seconds"]


def games(conn: sqlite3.Connection, season_id: int | None = None) -> pd.DataFrame:
    """One row per game: result + opponent scouting + both teams' box score (my_* / opp_*)."""
    where, params = ("WHERE g.season_id = ?", (season_id,)) if season_id else ("", ())
    df = read_df(
        conn,
        f"""SELECT g.game_id, g.season_id, se.year, g.week, g.game_type, g.location, g.is_conference_game,
                   opp.name AS opponent, opp.conference AS opp_conference,
                   g.my_rank, g.my_score, g.opp_score, g.overtimes, g.notes,
                   CASE WHEN g.my_score IS NULL OR g.opp_score IS NULL THEN NULL
                        WHEN g.my_score > g.opp_score THEN 'W'
                        WHEN g.my_score < g.opp_score THEN 'L' ELSE 'T' END AS result,
                   g.my_score - g.opp_score AS margin,
                   sc.*
            FROM game g
            JOIN season se ON se.season_id = g.season_id
            JOIN team opp ON opp.team_id = g.opponent_team_id
            LEFT JOIN game_opponent_scouting sc ON sc.game_id = g.game_id
            {where}
            ORDER BY se.year, g.week""",
        params,
    )
    df = df.loc[:, ~df.columns.duplicated()]
    numeric = ["my_rank", "my_score", "opp_score", "margin",
               *(f.name for f in domain.SCOUTING_FIELDS if f.kind == "int")]
    df = _to_numeric(df, numeric)

    ts = read_df(conn, "SELECT * FROM team_game_stats")
    if not ts.empty:
        wide = ts.pivot(index="game_id", columns="side", values=TEAM_STAT_COLS)
        wide.columns = [f"{side}_{col}" for col, side in wide.columns]
        df = df.merge(wide.reset_index(), on="game_id", how="left")
    for side in ("my", "opp"):
        cols = [f"{side}_{col}" for col in TEAM_STAT_COLS]
        for c in cols:
            if c not in df:
                df[c] = float("nan")
        df = _to_numeric(df, cols)
        df[f"{side}_turnovers"] = df[f"{side}_interceptions_thrown"] + df[f"{side}_fumbles_lost"]
    df["turnover_margin"] = df["opp_turnovers"] - df["my_turnovers"]
    return df


def record(games_df: pd.DataFrame) -> dict:
    played = games_df[games_df["result"].notna()]
    conf = played[played["is_conference_game"] == 1]
    return {
        "wins": int((played.result == "W").sum()),
        "losses": int((played.result == "L").sum()),
        "conf_wins": int((conf.result == "W").sum()),
        "conf_losses": int((conf.result == "L").sum()),
        "ppg": round(played.my_score.mean(), 1) if len(played) else None,
        "papg": round(played.opp_score.mean(), 1) if len(played) else None,
    }


def game(conn: sqlite3.Connection, game_id: int) -> dict:
    row = conn.execute("SELECT * FROM game WHERE game_id = ?", (game_id,)).fetchone()
    return dict(row) if row else {}


def scouting(conn: sqlite3.Connection, game_id: int) -> dict:
    row = conn.execute("SELECT * FROM game_opponent_scouting WHERE game_id = ?", (game_id,)).fetchone()
    return dict(row) if row else {}


def team_stats(conn: sqlite3.Connection, game_id: int) -> dict[str, dict]:
    rows = conn.execute("SELECT * FROM team_game_stats WHERE game_id = ?", (game_id,)).fetchall()
    out = {"my": {}, "opp": {}}
    for r in rows:
        out[r["side"]] = dict(r)
    return out


def player_game_stats(conn: sqlite3.Connection, cat_key: str, game_id: int) -> pd.DataFrame:
    cat = domain.CATEGORIES[cat_key]
    return read_df(
        conn,
        f"""SELECT s.player_id, {PLAYER_NAME} AS name, {', '.join('s.' + c for c in cat.column_names)}
            FROM {cat.table} s JOIN player p ON p.player_id = s.player_id
            WHERE s.game_id = ?""",
        (game_id,),
    )


# ---------------------------------------------------------------------------
# Player stat aggregation (game / season / career), generated from domain.CATEGORIES
# ---------------------------------------------------------------------------
def player_stats(
    conn: sqlite3.Connection,
    cat_key: str,
    level: str,
    season_id: int | None = None,
    player_id: int | None = None,
) -> pd.DataFrame:
    """level: 'game' (box score rows), 'season' (per player-season), 'career' (per player)."""
    cat = domain.CATEGORIES[cat_key]
    filters, params = [], []
    if season_id is not None:
        filters.append("g.season_id = ?")
        params.append(season_id)
    if player_id is not None:
        filters.append("s.player_id = ?")
        params.append(player_id)
    where = f"WHERE {' AND '.join(filters)}" if filters else ""
    base = f"""FROM {cat.table} s
               JOIN game g ON g.game_id = s.game_id
               JOIN season se ON se.season_id = g.season_id
               JOIN team opp ON opp.team_id = g.opponent_team_id
               JOIN player p ON p.player_id = s.player_id
               LEFT JOIN player_season ps ON ps.player_id = s.player_id AND ps.season_id = g.season_id
               {where}"""

    if level == "game":
        cols = ", ".join(f"s.{c}" for c in cat.column_names)
        sql = f"""SELECT p.player_id, {PLAYER_NAME} AS player, ps.position, se.year, g.week,
                         opp.name AS opponent, g.game_id, {cols}
                  {base} ORDER BY se.year, g.week"""
    else:
        aggs = ", ".join(f"{c.agg.upper()}(s.{c.name}) AS {c.name}" for c in cat.columns)
        if level == "season":
            sql = f"""SELECT p.player_id, {PLAYER_NAME} AS player, se.year, ps.position, ps.class_year,
                             COUNT(*) AS games, {aggs}
                      {base} GROUP BY p.player_id, se.season_id ORDER BY se.year"""
        elif level == "career":
            sql = f"""SELECT p.player_id, {PLAYER_NAME} AS player,
                             MIN(se.year) || '-' || MAX(se.year) AS years,
                             COUNT(DISTINCT se.season_id) AS seasons, COUNT(*) AS games, {aggs}
                      {base} GROUP BY p.player_id"""
        else:
            raise ValueError(f"Unknown level {level!r}")
    return domain.add_derived(cat_key, read_df(conn, sql, params))
