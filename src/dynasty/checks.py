"""Data-quality checks. Each check is a SQL query that returns offending rows.

Add a check by appending to CHECKS: (name, severity, sql). The query must return
columns year, week, detail.
"""

from __future__ import annotations

import sqlite3

import pandas as pd

from .db import read_df

_GAME = "JOIN game g ON g.game_id = {a}.game_id JOIN season se ON se.season_id = g.season_id"

CHECKS: list[tuple[str, str, str]] = [
    (
        "Team pass yards ≠ sum of player passing yards",
        "warning",
        f"""SELECT se.year, g.week,
                   'team ' || t.pass_yards || ' vs players ' || SUM(p.yards) AS detail
            FROM team_game_stats t {_GAME.format(a='t')}
            JOIN player_game_passing p ON p.game_id = t.game_id
            WHERE t.side = 'my' AND t.pass_yards IS NOT NULL
            GROUP BY t.game_id HAVING t.pass_yards != SUM(p.yards)""",
    ),
    (
        "Team rush yards ≠ sum of player rushing yards",
        "warning",
        f"""SELECT se.year, g.week,
                   'team ' || t.rush_yards || ' vs players ' || SUM(p.yards) AS detail
            FROM team_game_stats t {_GAME.format(a='t')}
            JOIN player_game_rushing p ON p.game_id = t.game_id
            WHERE t.side = 'my' AND t.rush_yards IS NOT NULL
            GROUP BY t.game_id HAVING t.rush_yards != SUM(p.yards)""",
    ),
    (
        "Offensive TDs × 6 is more than the points scored",
        "error",
        """SELECT se.year, g.week, 'score ' || g.my_score || ', offensive TDs ' || (
                   COALESCE((SELECT SUM(touchdowns) FROM player_game_passing WHERE game_id = g.game_id), 0)
                 + COALESCE((SELECT SUM(touchdowns) FROM player_game_rushing WHERE game_id = g.game_id), 0)) AS detail
           FROM game g JOIN season se ON se.season_id = g.season_id
           WHERE g.my_score IS NOT NULL
             AND 6 * (COALESCE((SELECT SUM(touchdowns) FROM player_game_passing WHERE game_id = g.game_id), 0)
                    + COALESCE((SELECT SUM(touchdowns) FROM player_game_rushing WHERE game_id = g.game_id), 0))
                 > g.my_score""",
    ),
    (
        "Final score entered but no player stats yet",
        "info",
        """SELECT se.year, g.week, 'no passing or rushing rows' AS detail
           FROM game g JOIN season se ON se.season_id = g.season_id
           WHERE g.my_score IS NOT NULL
             AND NOT EXISTS (SELECT 1 FROM player_game_passing WHERE game_id = g.game_id)
             AND NOT EXISTS (SELECT 1 FROM player_game_rushing WHERE game_id = g.game_id)""",
    ),
    (
        "Final score entered but no opponent scouting",
        "info",
        """SELECT se.year, g.week, 'scouting missing' AS detail
           FROM game g JOIN season se ON se.season_id = g.season_id
           WHERE g.my_score IS NOT NULL
             AND NOT EXISTS (SELECT 1 FROM game_opponent_scouting WHERE game_id = g.game_id)""",
    ),
    (
        "Stats for a player not on that season's roster (lineage gap)",
        "error",
        """SELECT se.year, g.week, p.first_name || ' ' || p.last_name AS detail
           FROM (SELECT game_id, player_id FROM player_game_passing
                 UNION SELECT game_id, player_id FROM player_game_rushing
                 UNION SELECT game_id, player_id FROM player_game_receiving
                 UNION SELECT game_id, player_id FROM player_game_defense
                 UNION SELECT game_id, player_id FROM player_game_kicking
                 UNION SELECT game_id, player_id FROM player_game_punting
                 UNION SELECT game_id, player_id FROM player_game_returns) s
           JOIN game g ON g.game_id = s.game_id
           JOIN season se ON se.season_id = g.season_id
           JOIN player p ON p.player_id = s.player_id
           LEFT JOIN player_season ps ON ps.player_id = s.player_id AND ps.season_id = g.season_id
           WHERE ps.player_id IS NULL""",
    ),
]


def run_checks(conn: sqlite3.Connection) -> pd.DataFrame:
    frames = []
    for name, severity, sql in CHECKS:
        df = read_df(conn, sql)
        if not df.empty:
            frames.append(df.assign(check=name, severity=severity))
    if not frames:
        return pd.DataFrame(columns=["severity", "check", "year", "week", "detail"])
    return pd.concat(frames, ignore_index=True)[["severity", "check", "year", "week", "detail"]]
