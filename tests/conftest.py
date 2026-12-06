import pandas as pd
import pytest

from dynasty import db, repo


@pytest.fixture
def conn():
    c = db.connect(":memory:")
    yield c
    c.close()


@pytest.fixture
def dynasty(conn):
    """One team, two seasons, a QB who plays both years."""
    team = repo.add_team(conn, "Test U", "Test Conf")
    opp = repo.add_team(conn, "Rival State")
    s1 = repo.create_season(conn, 2026, team)
    s2 = repo.create_season(conn, 2027, team)
    repo.save_roster(conn, s1, pd.DataFrame([{
        "player_id": None, "first_name": "Sam", "last_name": "Arm", "position": "QB",
        "class_year": "FR", "redshirting": False, "overall": 75, "jersey": 7,
    }]), [])
    qb = conn.execute("SELECT player_id FROM player").fetchone()[0]
    repo.rollover_roster(conn, s1, s2)
    return {"conn": conn, "team": team, "opp": opp, "s1": s1, "s2": s2, "qb": qb}


def add_game(conn, season_id, opp, week, my_score=28, opp_score=14):
    return repo.save_game(conn, season_id, {
        "week": week, "opponent_team_id": opp, "location": "home", "game_type": "regular",
        "is_conference_game": True, "my_score": my_score, "opp_score": opp_score,
    })
