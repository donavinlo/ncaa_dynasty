import sqlite3

import pytest

from dynasty import db, queries, repo


def _tid(conn, name):
    return conn.execute("SELECT team_id FROM team WHERE name = ?", (name,)).fetchone()[0]


def test_catalog_is_seeded_once(conn):
    t = queries.teams(conn, 2026)
    assert len(t) == 138 and t.name.is_unique
    assert (t.is_custom == 0).all()
    assert {"North Dakota State", "Sacramento State", "Oregon", "UConn"} <= set(t.name)
    assert t.groupby("conference").size().to_dict()["Big Ten"] == 18
    assert queries.team_years(conn) == [2026]
    conn.execute("PRAGMA user_version = 0")
    db._seed_teams(conn)  # re-seeding must not duplicate
    assert len(queries.teams(conn)) == 138


def test_copy_teams_to_next_year_and_edit_one_year(conn):
    assert repo.copy_teams_to_year(conn, 2026, 2027) == 138
    assert repo.copy_teams_to_year(conn, 2026, 2027) == 0  # idempotent
    with pytest.raises(ValueError):
        repo.copy_teams_to_year(conn, 2027, 2027)

    # Realignment: change a conference in 2027 only; 2026 keeps the old one.
    t27 = queries.teams(conn, 2027)
    t27.loc[t27.name == "Boise State", "conference"] = "Big 12"
    repo.update_teams(conn, t27[t27.name == "Boise State"])
    conf = {y: queries.teams(conn, y).set_index("name").loc["Boise State", "conference"] for y in (2026, 2027)}
    assert conf == {2026: "Pac-12", 2027: "Big 12"}

    # Renaming applies to the team in every year, under the same id.
    tid = _tid(conn, "UConn")
    row = queries.teams(conn, 2027).query("team_id == @tid").assign(name="Connecticut")
    repo.update_teams(conn, row)
    assert {queries.teams(conn, y).set_index("team_id").loc[tid, "name"] for y in (2026, 2027)} == {"Connecticut"}


def test_custom_team_is_added_to_one_year(conn):
    tid = repo.add_team(conn, "Fort Wayne Weasels", "Big Ten", year=2027)
    assert tid not in set(queries.teams(conn, 2026).team_id)
    row = queries.teams(conn, 2027).set_index("team_id").loc[tid]
    assert row["is_custom"] == 1 and row["conference"] == "Big Ten"
    assert queries.team_labels(conn, 2027)[tid] == "Fort Wayne Weasels · Big Ten, custom"
    # Adding an existing team by name reuses its id (no custom duplicate).
    assert repo.add_team(conn, "Alabama", year=2027) == _tid(conn, "Alabama")
    assert queries.teams(conn, 2027).set_index("name").loc["Alabama", "conference"] == "SEC"


def test_season_and_games_keep_teams_on_their_year(conn):
    texas, ou = _tid(conn, "Texas"), _tid(conn, "Oklahoma")
    sid = repo.create_season(conn, 2028, texas)  # no 2028 list yet
    repo.save_game(conn, sid, {"week": 1, "opponent_team_id": ou, "location": "neutral",
                               "game_type": "regular", "my_score": 30, "opp_score": 20})
    assert set(queries.teams(conn, 2028).name) == {"Texas", "Oklahoma"}
    assert queries.games(conn).loc[0, "opp_conference"] == "SEC"
    with pytest.raises(ValueError, match="can't be removed"):
        repo.remove_team_from_year(conn, ou, 2028)
    repo.remove_team_from_year(conn, _tid(conn, "Alabama"), 2026)
    assert "Alabama" not in set(queries.teams(conn, 2026).name)


@pytest.mark.parametrize("old_team_sql", [
    # original layout
    "CREATE TABLE team (team_id INTEGER PRIMARY KEY, name TEXT NOT NULL UNIQUE, conference TEXT)",
    # interim layout with year/is_custom on team
    "CREATE TABLE team (team_id INTEGER PRIMARY KEY, name TEXT NOT NULL UNIQUE, year INTEGER NOT NULL DEFAULT 2026,"
    " conference TEXT, is_custom INTEGER NOT NULL DEFAULT 1)",
])
def test_old_team_tables_are_migrated(tmp_path, old_team_sql):
    path = tmp_path / "old.db"
    old = sqlite3.connect(path)
    old.executescript(f"""
        {old_team_sql};
        INSERT INTO team (team_id, name, conference) VALUES (1, 'Fort Wayne Weasels', 'Big Ten'), (2, 'Texas', NULL);
    """)
    old.commit()
    old.close()

    conn = db.connect(path)
    assert [r["name"] for r in conn.execute("PRAGMA table_info(team)")] == ["team_id", "name", "is_custom"]
    t = queries.teams(conn, 2026).set_index("name")
    assert len(t) == 139  # 138 catalog + the one custom team
    assert t.loc["Fort Wayne Weasels", "team_id"] == 1 and t.loc["Fort Wayne Weasels", "is_custom"] == 1
    assert t.loc["Fort Wayne Weasels", "conference"] == "Big Ten"
    # A pre-existing team that matches the catalog keeps its id and picks up the conference.
    assert t.loc["Texas", "team_id"] == 2 and t.loc["Texas", "is_custom"] == 0
    assert t.loc["Texas", "conference"] == "SEC"
    conn.close()
    assert len(queries.teams(db.connect(path))) == 139
