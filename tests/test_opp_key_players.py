import sqlite3

import pandas as pd
import pytest

from dynasty import analysis, db, queries, repo

from conftest import add_game


def test_key_players_roundtrip_and_games_frame(dynasty):
    conn = dynasty["conn"]
    g = add_game(conn, dynasty["s1"], dynasty["opp"], 3)
    repo.save_scouting(conn, g, {"opp_wins": 2, "opp_losses": 0})
    repo.save_team_stats(conn, g, "opp", {"pass_yards": 210, "rush_yards": 90}, None)
    repo.replace_opp_key_players(conn, g, "passer", pd.DataFrame([{
        "name": "Joe Gun", "position": "QB", "overall": 88, "games": 2, "yards": 600, "vs_yards": 210,
    }]))
    repo.replace_opp_key_players(conn, g, "receiver", pd.DataFrame([
        {"name": "Slot Guy", "position": "WR", "overall": 80, "receptions": 20, "yards": 150},
        {"name": None},  # blank trailing row from the editor is ignored
        {"name": "Deep Threat", "position": "WR", "overall": 90, "receptions": 9, "yards": 260},
    ]))

    kp = queries.opp_key_players(conn, g)
    assert kp[kp.role == "receiver"].slot.tolist() == [1, 2]
    assert kp.set_index("name").loc["Joe Gun", "yards_per_game"] == 300

    row = queries.games(conn, dynasty["s1"]).iloc[0]
    assert row["opp_top_passer_overall"] == 88
    assert row["opp_top_rec_by_catches_name"] == "Slot Guy"
    assert row["opp_top_rec_by_yards_name"] == "Deep Threat"

    threat = analysis.threat_comparison(queries.games(conn)).iloc[0]
    assert threat["passer_diff"] == -90 and threat["passer_src"] == "player"
    assert threat["rusher_src"] == "team" or pd.isna(threat["rusher_ypg_entering"])

    # Re-saving a role replaces only that role.
    repo.replace_opp_key_players(conn, g, "passer", pd.DataFrame([{"name": "Backup QB"}]))
    assert sorted(queries.opp_key_players(conn, g).name) == ["Backup QB", "Deep Threat", "Slot Guy"]


def test_key_player_row_needs_name(dynasty):
    g = add_game(dynasty["conn"], dynasty["s1"], dynasty["opp"], 1)
    with pytest.raises(ValueError, match="needs a name"):
        repo.replace_opp_key_players(dynasty["conn"], g, "rusher", pd.DataFrame([{"name": "", "yards": 50}]))


def test_legacy_scouting_columns_are_migrated(tmp_path):
    path = tmp_path / "old.db"
    old = sqlite3.connect(path)
    old.executescript("""
        CREATE TABLE team (team_id INTEGER PRIMARY KEY, name TEXT NOT NULL UNIQUE, conference TEXT);
        CREATE TABLE season (season_id INTEGER PRIMARY KEY, year INTEGER NOT NULL UNIQUE,
                             my_team_id INTEGER NOT NULL, head_coach TEXT, final_rank INTEGER, notes TEXT);
        CREATE TABLE game (game_id INTEGER PRIMARY KEY, season_id INTEGER NOT NULL, week INTEGER NOT NULL,
            opponent_team_id INTEGER NOT NULL, location TEXT NOT NULL, game_type TEXT NOT NULL DEFAULT 'regular',
            is_conference_game INTEGER NOT NULL DEFAULT 0, my_score INTEGER, opp_score INTEGER,
            overtimes INTEGER NOT NULL DEFAULT 0, my_rank INTEGER, notes TEXT, UNIQUE (season_id, week));
        CREATE TABLE game_opponent_scouting (game_id INTEGER PRIMARY KEY, opp_rank INTEGER,
            top_passer_name TEXT, top_passer_cmp INTEGER, top_passer_att INTEGER, top_passer_yds INTEGER,
            top_passer_td INTEGER, top_passer_int INTEGER, top_rusher_name TEXT, top_rusher_att INTEGER,
            top_rusher_yds INTEGER, top_rusher_td INTEGER, top_receiver_name TEXT, top_receiver_rec INTEGER,
            top_receiver_yds INTEGER, top_receiver_td INTEGER);
        INSERT INTO team VALUES (1, 'Us', NULL), (2, 'Them', NULL);
        INSERT INTO season (season_id, year, my_team_id) VALUES (1, 2026, 1);
        INSERT INTO game (game_id, season_id, week, opponent_team_id, location) VALUES (1, 1, 1, 2, 'home');
        INSERT INTO game_opponent_scouting (game_id, opp_rank, top_passer_name, top_passer_yds, top_rusher_name)
            VALUES (1, 7, 'Old QB', 900, '');
    """)
    old.commit()
    old.close()

    conn = db.connect(path)
    cols = {r["name"] for r in conn.execute("PRAGMA table_info(game_opponent_scouting)")}
    assert not any(c.startswith("top_") for c in cols)
    kp = queries.opp_key_players(conn)
    assert kp[["role", "name", "yards"]].values.tolist() == [["passer", "Old QB", 900]]
    db.connect(path)  # second open is a no-op
