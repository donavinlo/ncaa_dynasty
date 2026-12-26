"""All writes to the database. Every public function is one transaction."""

from __future__ import annotations

import sqlite3
from collections.abc import Iterable, Mapping
from typing import Any

import pandas as pd

from . import db, domain


def clean(v: Any) -> Any:
    """Normalise UI values for SQLite: NaN/'' -> None, numpy scalars -> Python."""
    if v is None:
        return None
    if isinstance(v, str):
        v = v.strip()
        return v or None
    try:
        if pd.isna(v):
            return None
    except (TypeError, ValueError):
        pass
    if hasattr(v, "item"):
        v = v.item()
    return v


def _int(v: Any) -> int | None:
    v = clean(v)
    return None if v is None else int(round(float(v)))


def _upsert(conn: sqlite3.Connection, table: str, keys: Mapping[str, Any], values: Mapping[str, Any]) -> None:
    # Table/column names only ever come from our own constants, never user input.
    data = {**keys, **{k: clean(v) for k, v in values.items()}}
    cols = list(data)
    updates = ", ".join(f"{c} = excluded.{c}" for c in cols if c not in keys)
    action = f"UPDATE SET {updates}" if updates else "NOTHING"
    conn.execute(
        f"INSERT INTO {table} ({', '.join(cols)}) VALUES ({', '.join('?' for _ in cols)}) "
        f"ON CONFLICT ({', '.join(keys)}) DO {action}",
        [data[c] for c in cols],
    )


# ---------------------------------------------------------------------------
# Teams & seasons
# ---------------------------------------------------------------------------
def _ensure_team_in_year(conn: sqlite3.Connection, team_id: int, year: int) -> None:
    """Put a team on a year's list (keeping its most recent conference) if it isn't already."""
    conn.execute(
        """INSERT OR IGNORE INTO team_season (team_id, year, conference)
           VALUES (?, ?, (SELECT conference FROM team_season WHERE team_id = ?
                          ORDER BY year DESC LIMIT 1))""",
        (team_id, year, team_id),
    )


def _latest_year(conn: sqlite3.Connection) -> int:
    row = conn.execute("SELECT MAX(year) FROM (SELECT year FROM season UNION ALL SELECT year FROM team_season)")
    return row.fetchone()[0] or db.TEAM_CATALOG_YEAR


def add_team(
    conn: sqlite3.Connection, name: str, conference: str | None = None,
    year: int | None = None, is_custom: bool = True,
) -> int:
    """Return the team's id, creating it (as a custom team by default) if the name is new,
    and put it on `year`'s team list (default: the latest year in the dynasty)."""
    name = clean(name)
    if not name:
        raise ValueError("Team name is required.")
    year = int(year) if year is not None else _latest_year(conn)
    with conn:
        conn.execute("INSERT INTO team (name, is_custom) VALUES (?, ?) ON CONFLICT (name) DO NOTHING",
                     (name, int(bool(is_custom))))
        team_id = conn.execute("SELECT team_id FROM team WHERE name = ?", (name,)).fetchone()[0]
        _ensure_team_in_year(conn, team_id, year)
        if clean(conference):
            conn.execute(
                "UPDATE team_season SET conference = COALESCE(conference, ?) WHERE team_id = ? AND year = ?",
                (clean(conference), team_id, year),
            )
    return team_id


def update_teams(conn: sqlite3.Connection, df: pd.DataFrame) -> None:
    """Apply the Teams editor. Rows are team-years: name changes apply to the team in every
    year, conference changes only to that row's year."""
    with conn:
        for r in df.to_dict("records"):
            name = clean(r.get("name"))
            if name is None:
                raise ValueError("Team name can't be blank.")
            tid, year = int(r["team_id"]), int(r["year"])
            conn.execute("UPDATE team SET name = ? WHERE team_id = ?", (name, tid))
            conn.execute("UPDATE team_season SET conference = ? WHERE team_id = ? AND year = ?",
                         (clean(r.get("conference")), tid, year))


def copy_teams_to_year(conn: sqlite3.Connection, from_year: int, to_year: int) -> int:
    """Add every team on from_year's list to to_year with the same conference.
    Teams already on to_year's list are left alone, so it's safe to run twice."""
    if int(from_year) == int(to_year):
        raise ValueError("Pick two different years.")
    with conn:
        cur = conn.execute(
            "INSERT OR IGNORE INTO team_season (team_id, year, conference) "
            "SELECT team_id, ?, conference FROM team_season WHERE year = ?",
            (int(to_year), int(from_year)),
        )
    return cur.rowcount


def remove_team_from_year(conn: sqlite3.Connection, team_id: int, year: int) -> None:
    """Take a team off one year's list. Refused if you coach it or played it that year."""
    used = conn.execute(
        """SELECT 1 FROM season s WHERE s.year = ? AND (s.my_team_id = ? OR EXISTS (
               SELECT 1 FROM game g WHERE g.season_id = s.season_id AND g.opponent_team_id = ?))""",
        (int(year), int(team_id), int(team_id)),
    ).fetchone()
    if used:
        name = conn.execute("SELECT name FROM team WHERE team_id = ?", (team_id,)).fetchone()[0]
        raise ValueError(f"{name} is in your {year} season (your team or an opponent), so it can't be removed.")
    with conn:
        conn.execute("DELETE FROM team_season WHERE team_id = ? AND year = ?", (int(team_id), int(year)))


def create_season(conn: sqlite3.Connection, year: int, my_team_id: int, head_coach: str | None = None) -> int:
    with conn:
        cur = conn.execute(
            "INSERT INTO season (year, my_team_id, head_coach) VALUES (?, ?, ?)",
            (int(year), int(my_team_id), clean(head_coach)),
        )
        _ensure_team_in_year(conn, int(my_team_id), int(year))
    return cur.lastrowid


def update_seasons(conn: sqlite3.Connection, df: pd.DataFrame) -> None:
    with conn:
        for r in df.to_dict("records"):
            conn.execute(
                "UPDATE season SET head_coach = ?, final_rank = ?, notes = ? WHERE season_id = ?",
                (clean(r.get("head_coach")), _int(r.get("final_rank")), clean(r.get("notes")), int(r["season_id"])),
            )


# ---------------------------------------------------------------------------
# Roster / player lineage
# ---------------------------------------------------------------------------
PLAYER_COLS = ["first_name", "last_name", "recruit_stars", "hometown", "home_state", "acquired_via", "departure_reason"]
PLAYER_SEASON_COLS = ["position", "jersey", "class_year", "redshirting", "overall", "dev_trait", "archetype"]
_INT_COLS = {"recruit_stars", "jersey", "overall"}


def _row_values(r: Mapping[str, Any], cols: list[str]) -> dict[str, Any]:
    out = {}
    for c in cols:
        if c in _INT_COLS:
            out[c] = _int(r.get(c))
        elif c == "redshirting":
            out[c] = int(bool(clean(r.get(c))))
        else:
            out[c] = clean(r.get(c))
    return out


def save_roster(
    conn: sqlite3.Connection, season_id: int, edited: pd.DataFrame, original_ids: Iterable[int]
) -> dict[str, int]:
    """Apply the roster editor: update existing players, create new ones, drop removed rows.

    Removing a row only removes the player from THIS season's roster; their history stays.
    """
    rows = edited.to_dict("records")
    errors = []
    for i, r in enumerate(rows, 1):
        missing = [c for c in ("first_name", "last_name", "position", "class_year") if clean(r.get(c)) is None]
        if missing:
            errors.append(f"Row {i}: missing {', '.join(missing)}")
    if errors:
        raise ValueError("\n".join(errors))

    counts = {"added": 0, "updated": 0, "removed": 0}
    kept: set[int] = set()
    with conn:
        for r in rows:
            pdata = _row_values(r, PLAYER_COLS)
            sdata = _row_values(r, PLAYER_SEASON_COLS)
            pid = _int(r.get("player_id"))
            if pid is None:
                cur = conn.execute(
                    f"INSERT INTO player ({', '.join(PLAYER_COLS)}) VALUES ({', '.join('?' for _ in PLAYER_COLS)})",
                    [pdata[c] for c in PLAYER_COLS],
                )
                pid = cur.lastrowid
                counts["added"] += 1
            else:
                conn.execute(
                    f"UPDATE player SET {', '.join(f'{c} = ?' for c in PLAYER_COLS)} WHERE player_id = ?",
                    [pdata[c] for c in PLAYER_COLS] + [pid],
                )
                counts["updated"] += 1
            _upsert(conn, "player_season", {"player_id": pid, "season_id": season_id}, sdata)
            kept.add(pid)
        for pid in set(int(x) for x in original_ids) - kept:
            conn.execute("DELETE FROM player_season WHERE player_id = ? AND season_id = ?", (pid, season_id))
            counts["removed"] += 1
    return counts


def add_player_season(
    conn: sqlite3.Connection, player_id: int, season_id: int, position: str, class_year: str,
    jersey: int | None = None, overall: int | None = None,
    dev_trait: str | None = None, archetype: str | None = None,
) -> None:
    """Put an existing player (same player_id → same lineage) on a season's roster."""
    with conn:
        conn.execute(
            "INSERT INTO player_season (player_id, season_id, position, class_year, jersey, overall, dev_trait, archetype) "
            "VALUES (?, ?, ?, ?, ?, ?, ?, ?)",
            (int(player_id), int(season_id), position, class_year, _int(jersey), _int(overall),
             clean(dev_trait), clean(archetype)),
        )
        conn.execute("UPDATE player SET departure_reason = NULL WHERE player_id = ?", (int(player_id),))


def rollover_roster(conn: sqlite3.Connection, from_season_id: int, to_season_id: int) -> dict[str, int]:
    """Carry returning players into the next season with their class advanced.

    Players out of eligibility are marked 'graduated'. Players already marked as
    departed (drafted / transferred) are skipped. Safe to run twice.
    """
    prev = conn.execute(
        "SELECT ps.*, p.departure_reason FROM player_season ps JOIN player p USING (player_id) "
        "WHERE ps.season_id = ?",
        (from_season_id,),
    ).fetchall()
    counts = {"carried_over": 0, "graduated": 0, "skipped_departed": 0}
    with conn:
        for r in prev:
            if r["departure_reason"]:
                counts["skipped_departed"] += 1
                continue
            nxt = domain.next_class_year(r["class_year"], bool(r["redshirting"]))
            if nxt is None:
                conn.execute(
                    "UPDATE player SET departure_reason = 'graduated' WHERE player_id = ?", (r["player_id"],)
                )
                counts["graduated"] += 1
                continue
            cur = conn.execute(
                "INSERT OR IGNORE INTO player_season "
                "(player_id, season_id, position, jersey, class_year, redshirting, overall, dev_trait, archetype) "
                "VALUES (?, ?, ?, ?, ?, 0, ?, ?, ?)",
                (r["player_id"], to_season_id, r["position"], r["jersey"], nxt,
                 r["overall"], r["dev_trait"], r["archetype"]),
            )
            counts["carried_over"] += cur.rowcount
    return counts


def save_archetypes(conn: sqlite3.Connection, season_id: int, archetypes: Mapping[int, Any]) -> int:
    """Set player_id -> archetype on this season's roster (blank clears it)."""
    rows = [(clean(a), int(pid), season_id) for pid, a in archetypes.items()]
    with conn:
        conn.executemany("UPDATE player_season SET archetype = ? WHERE player_id = ? AND season_id = ?", rows)
    return len(rows)


def save_ratings(
    conn: sqlite3.Connection, player_id: int, season_id: int, phase: str, ratings: Mapping[str, Any]
) -> int:
    rows = [(player_id, season_id, phase, attr, _int(v)) for attr, v in ratings.items() if _int(v) is not None]
    with conn:
        conn.execute(
            "DELETE FROM player_rating WHERE player_id = ? AND season_id = ? AND phase = ?",
            (player_id, season_id, phase),
        )
        conn.executemany(
            "INSERT INTO player_rating (player_id, season_id, phase, attribute, value) VALUES (?, ?, ?, ?, ?)", rows
        )
        overall = _int(ratings.get("Overall"))
        if overall is not None and phase != "preseason":
            # Keep the roster OVR in sync with the latest snapshot.
            conn.execute(
                "UPDATE player_season SET overall = ? WHERE player_id = ? AND season_id = ?",
                (overall, player_id, season_id),
            )
    return len(rows)


def add_award(conn: sqlite3.Connection, season_id: int, player_id: int, award_name: str, result: str = "winner") -> None:
    if not clean(award_name):
        raise ValueError("Award name is required.")
    with conn:
        _upsert(conn, "award", {"season_id": season_id, "player_id": player_id, "award_name": clean(award_name)},
                {"result": result})


def add_all_american(
    conn: sqlite3.Connection, season_id: int, player_id: int, team_level: str, position: str | None
) -> None:
    with conn:
        _upsert(conn, "all_american", {"season_id": season_id, "player_id": player_id, "team_level": team_level},
                {"position": position})


# ---------------------------------------------------------------------------
# Games
# ---------------------------------------------------------------------------
GAME_FIELDS = [
    "week", "opponent_team_id", "location", "game_type", "is_conference_game", "is_rivalry_game", "weather",
    "my_score", "opp_score", "overtimes", "my_rank", "notes",
]


def save_game(conn: sqlite3.Connection, season_id: int, data: Mapping[str, Any], game_id: int | None = None) -> int:
    values = {k: clean(data.get(k)) for k in GAME_FIELDS}
    values["is_conference_game"] = int(bool(values["is_conference_game"]))
    values["is_rivalry_game"] = int(bool(values["is_rivalry_game"]))
    values["overtimes"] = values["overtimes"] or 0
    year = conn.execute("SELECT year FROM season WHERE season_id = ?", (season_id,)).fetchone()[0]
    with conn:
        if values["opponent_team_id"] is not None:
            _ensure_team_in_year(conn, int(values["opponent_team_id"]), year)
        if game_id is None:
            cols = ["season_id", *GAME_FIELDS]
            cur = conn.execute(
                f"INSERT INTO game ({', '.join(cols)}) VALUES ({', '.join('?' for _ in cols)})",
                [season_id, *(values[k] for k in GAME_FIELDS)],
            )
            return cur.lastrowid
        conn.execute(
            f"UPDATE game SET {', '.join(f'{k} = ?' for k in GAME_FIELDS)} WHERE game_id = ?",
            [*(values[k] for k in GAME_FIELDS), game_id],
        )
        return game_id


def delete_game(conn: sqlite3.Connection, game_id: int) -> None:
    with conn:
        conn.execute("DELETE FROM game WHERE game_id = ?", (game_id,))


def save_scouting(conn: sqlite3.Connection, game_id: int, data: Mapping[str, Any]) -> None:
    with conn:
        _upsert(conn, "game_opponent_scouting", {"game_id": game_id},
                {f.name: data.get(f.name) for f in domain.SCOUTING_FIELDS})


def replace_opp_key_players(conn: sqlite3.Connection, game_id: int, role_key: str, df: pd.DataFrame) -> int:
    """Replace one role's opponent key players for a game. Row order becomes slot (1 = leader)."""
    role = domain.OPP_ROLES[role_key]
    rows = []
    for r in df.to_dict("records"):
        name = clean(r.get("name"))
        values = [clean(r.get(c)) for c in role.stat_cols]
        if name is None:
            if any(v is not None for v in [clean(r.get("overall")), clean(r.get("archetype")), *values]):
                raise ValueError(f"{role.label}: every row with numbers needs a name.")
            continue
        stats = []
        for c, v in zip(role.stat_cols, values):
            is_float = domain.OPP_PLAYER_STATS[c].is_float
            stats.append(None if v is None else (float(v) if is_float else int(round(float(v)))))
        rows.append([game_id, role.key, len(rows) + 1, name, clean(r.get("position")),
                     clean(r.get("class_year")), _int(r.get("overall")), clean(r.get("archetype")), *stats])
    cols = ["game_id", "role", "slot", *domain.OPP_PLAYER_ID_COLS, *role.stat_cols]
    with conn:
        conn.execute("DELETE FROM opp_key_player WHERE game_id = ? AND role = ?", (game_id, role.key))
        conn.executemany(
            f"INSERT INTO opp_key_player ({', '.join(cols)}) VALUES ({', '.join('?' for _ in cols)})", rows
        )
    return len(rows)


def save_team_stats(
    conn: sqlite3.Connection, game_id: int, side: str, data: Mapping[str, Any], possession_seconds: int | None
) -> None:
    values = {name: _int(data.get(name)) for name, _ in domain.TEAM_STATS}
    values["possession_seconds"] = possession_seconds
    with conn:
        _upsert(conn, "team_game_stats", {"game_id": game_id, "side": side}, values)


def replace_player_game_stats(conn: sqlite3.Connection, cat_key: str, game_id: int, df: pd.DataFrame) -> int:
    """Replace all rows of one stat category for one game (idempotent re-save)."""
    cat = domain.CATEGORIES[cat_key]
    rows, seen = [], set()
    for r in df.to_dict("records"):
        pid = _int(r.get("player_id"))
        if pid is None:
            continue
        if pid in seen:
            raise ValueError(f"A player appears twice in {cat.label}. Combine their rows into one.")
        seen.add(pid)
        vals = []
        for c in cat.columns:
            v = clean(r.get(c.name))
            vals.append(0 if v is None else (float(v) if c.is_float else int(round(float(v)))))
        rows.append((game_id, pid, *vals))
    cols = ["game_id", "player_id", *cat.column_names]
    with conn:
        conn.execute(f"DELETE FROM {cat.table} WHERE game_id = ?", (game_id,))
        conn.executemany(
            f"INSERT INTO {cat.table} ({', '.join(cols)}) VALUES ({', '.join('?' for _ in cols)})", rows
        )
    return len(rows)
