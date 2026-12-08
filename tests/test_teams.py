import sqlite3

from dynasty import db, queries, repo


def test_catalog_is_seeded_once(conn):
    t = queries.teams(conn)
    assert len(t) == 138 and t.name.is_unique
    assert (t.year == 2026).all() and (t.is_custom == 0).all()
    assert {"North Dakota State", "Sacramento State", "Oregon", "UConn"} <= set(t.name)
    assert t.groupby("conference").size().to_dict()["Big Ten"] == 18
    # Re-running bootstrap must not duplicate or re-add teams.
    db._seed_teams(conn)
    assert len(queries.teams(conn)) == 138


def test_custom_team_and_existing_name(conn):
    tid = repo.add_team(conn, "Fort Wayne Weasels", "Big Ten", year=2027)
    row = queries.teams(conn).set_index("team_id").loc[tid]
    assert row["is_custom"] == 1 and row["year"] == 2027
    assert queries.team_labels(conn)[tid] == "Fort Wayne Weasels · Big Ten, custom"
    # Adding a catalog team by name returns its id instead of creating a custom copy.
    alabama = conn.execute("SELECT team_id FROM team WHERE name = 'Alabama'").fetchone()[0]
    assert repo.add_team(conn, "Alabama") == alabama
    assert len(queries.teams(conn)) == 139


def test_custom_team_year_defaults_to_latest_season(conn):
    texas = repo.add_team(conn, "Texas")
    repo.create_season(conn, 2028, texas)
    tid = repo.add_team(conn, "Some FCS U")
    assert queries.teams(conn).set_index("team_id").loc[tid, "year"] == 2028


def test_old_team_table_is_migrated(tmp_path):
    path = tmp_path / "old.db"
    old = sqlite3.connect(path)
    old.executescript("""
        CREATE TABLE team (team_id INTEGER PRIMARY KEY, name TEXT NOT NULL UNIQUE, conference TEXT);
        INSERT INTO team VALUES (1, 'Fort Wayne Weasels', 'Big Ten'), (2, 'Texas', NULL);
    """)
    old.commit()
    old.close()

    conn = db.connect(path)
    t = queries.teams(conn).set_index("name")
    assert len(t) == 139  # 138 catalog + the one custom team
    assert t.loc["Fort Wayne Weasels", "is_custom"] == 1 and t.loc["Fort Wayne Weasels", "team_id"] == 1
    # A pre-existing team that matches the catalog keeps its id and picks up the conference.
    assert t.loc["Texas", "team_id"] == 2 and t.loc["Texas", "is_custom"] == 0
    assert t.loc["Texas", "conference"] == "SEC"
    conn.close()
    assert len(queries.teams(db.connect(path))) == 139
