import sqlite3

import pandas as pd
import pytest

from conftest import add_game
from dynasty import analysis, checks, queries, repo


def _pass(conn, game_id, pid, **kw):
    row = {"player_id": pid, "completions": 20, "attempts": 30, "yards": 250, "touchdowns": 2,
           "interceptions": 1, "sacks": 0, "long": 40, **kw}
    repo.replace_player_game_stats(conn, "passing", game_id, pd.DataFrame([row]))


def test_lineage_same_player_id_across_seasons(dynasty):
    conn, qb = dynasty["conn"], dynasty["qb"]
    lineage = queries.player_seasons(conn, qb)
    assert lineage["year"].tolist() == [2026, 2027]
    assert lineage["class_year"].tolist() == ["FR", "SO"]


def test_rollover_graduates_seniors_and_skips_departed(conn):
    team = repo.add_team(conn, "T")
    s1, s2 = repo.create_season(conn, 2026, team), repo.create_season(conn, 2027, team)
    base = {"player_id": None, "position": "WR", "redshirting": False}
    repo.save_roster(conn, s1, pd.DataFrame([
        {**base, "first_name": "Old", "last_name": "Timer", "class_year": "SR"},
        {**base, "first_name": "Gone", "last_name": "Portal", "class_year": "SO", "departure_reason": "transferred"},
        {**base, "first_name": "Red", "last_name": "Shirt", "class_year": "FR", "redshirting": True},
    ]), [])
    counts = repo.rollover_roster(conn, s1, s2)
    assert counts == {"carried_over": 1, "graduated": 1, "skipped_departed": 1}
    r2 = queries.roster(conn, s2)
    assert r2[["first_name", "class_year"]].values.tolist() == [["Red", "RS FR"]]
    assert queries.player(conn, conn.execute(
        "SELECT player_id FROM player WHERE first_name='Old'").fetchone()[0])["departure_reason"] == "graduated"
    assert repo.rollover_roster(conn, s1, s2)["carried_over"] == 0  # idempotent


def test_rollover_into_partially_filled_roster_prefills_from_last_season(conn):
    team = repo.add_team(conn, "T")
    s1, s2 = repo.create_season(conn, 2026, team), repo.create_season(conn, 2027, team)
    repo.save_roster(conn, s1, pd.DataFrame([{
        "player_id": None, "first_name": "Vet", "last_name": "Back", "position": "MIKE", "jersey": 44,
        "class_year": "SO", "redshirting": False, "overall": 81, "dev_trait": "Star", "archetype": "Run Stopper",
    }]), [])
    # A recruit gets added to 2027 before the carry-over happens.
    repo.save_roster(conn, s2, pd.DataFrame([{
        "player_id": None, "first_name": "New", "last_name": "Recruit", "position": "CB", "class_year": "FR",
    }]), [])
    pending = queries.pending_returners(conn, s2)
    assert pending[["name", "next_class"]].values.tolist() == [["Vet Back", "JR"]]

    repo.rollover_roster(conn, s1, s2)
    assert queries.pending_returners(conn, s2).empty
    vet = queries.roster(conn, s2).set_index("first_name").loc["Vet"]
    assert (vet.position, vet.jersey, vet.class_year, vet.overall, vet.dev_trait, vet.archetype) == (
        "MIKE", 44, "JR", 81, "Star", "Run Stopper")
    assert len(queries.roster(conn, s2)) == 2  # the recruit is untouched


def test_returning_defaults_uses_most_recent_prior_season(dynasty):
    conn, qb = dynasty["conn"], dynasty["qb"]
    team = dynasty["team"]
    s3 = repo.create_season(conn, 2028, team)
    d = queries.returning_defaults(conn, qb, s3)
    assert d["class_year"] == "JR"          # SO in 2027 -> JR
    assert d["position"] == "QB" and d["jersey"] == 7
    repo.add_player_season(conn, qb, s3, d["position"], d["class_year"], d["jersey"], d["overall"],
                           d["dev_trait"], d["archetype"])
    assert queries.player_seasons(conn, qb)["year"].tolist() == [2026, 2027, 2028]
    assert queries.returning_defaults(conn, qb, dynasty["s1"]) == {}  # nothing before 2026


def test_save_roster_edit_add_remove(dynasty):
    conn, s2, qb = dynasty["conn"], dynasty["s2"], dynasty["qb"]
    roster = queries.roster(conn, s2)
    edited = roster.copy()
    edited.loc[0, "overall"] = 81
    edited = pd.concat([edited, pd.DataFrame([{
        "first_name": "New", "last_name": "Guy", "position": "HB", "class_year": "FR", "jersey": 22.0,
    }])], ignore_index=True)
    counts = repo.save_roster(conn, s2, edited, roster.player_id)
    assert counts == {"added": 1, "updated": 1, "removed": 0}
    assert queries.roster(conn, s2).set_index("player_id").loc[qb, "overall"] == 81

    # Removing from 2027 keeps the 2026 history.
    keep = queries.roster(conn, s2)
    repo.save_roster(conn, s2, keep[keep.player_id != qb], keep.player_id)
    assert qb not in queries.roster(conn, s2).player_id.tolist()
    assert queries.player_seasons(conn, qb)["year"].tolist() == [2026]


def test_save_roster_validates_required_fields(dynasty):
    with pytest.raises(ValueError, match="missing"):
        repo.save_roster(dynasty["conn"], dynasty["s2"], pd.DataFrame([{"first_name": "No"}]), [])


def test_season_and_career_aggregation(dynasty):
    conn, qb, opp = dynasty["conn"], dynasty["qb"], dynasty["opp"]
    g1 = add_game(conn, dynasty["s1"], opp, 1)
    g2 = add_game(conn, dynasty["s1"], opp, 2)
    g3 = add_game(conn, dynasty["s2"], opp, 1)
    _pass(conn, g1, qb, long=40)
    _pass(conn, g2, qb, long=75)
    _pass(conn, g3, qb, yards=300, long=10)

    season = queries.player_stats(conn, "passing", "season", player_id=qb)
    assert season["yards"].tolist() == [500, 300]
    assert season["long"].tolist() == [75, 10]       # max, not sum
    assert season["games"].tolist() == [2, 1]
    assert season["passer_rating"].iloc[0] == 152.0

    career = queries.player_stats(conn, "passing", "career", player_id=qb).iloc[0]
    assert (career.yards, career.games, career.seasons, career.years) == (800, 3, 2, "2026-2027")


def test_replace_player_stats_is_idempotent_and_rejects_duplicates(dynasty):
    conn, qb = dynasty["conn"], dynasty["qb"]
    g = add_game(conn, dynasty["s1"], dynasty["opp"], 1)
    _pass(conn, g, qb)
    _pass(conn, g, qb, yards=111)
    assert queries.player_game_stats(conn, "passing", g)["yards"].tolist() == [111]
    dup = pd.DataFrame([{"player_id": qb, "yards": 1}, {"player_id": qb, "yards": 2}])
    with pytest.raises(ValueError, match="twice"):
        repo.replace_player_game_stats(conn, "passing", g, dup)


def test_db_constraints_reject_bad_data(dynasty):
    conn = dynasty["conn"]
    g = add_game(conn, dynasty["s1"], dynasty["opp"], 1)
    with pytest.raises(sqlite3.IntegrityError):
        _pass(conn, g, dynasty["qb"], completions=40, attempts=30)
    with pytest.raises(sqlite3.IntegrityError):
        add_game(conn, dynasty["s1"], dynasty["opp"], 1)  # same week twice


def test_games_frame_and_splits(dynasty):
    conn, opp = dynasty["conn"], dynasty["opp"]
    g1 = add_game(conn, dynasty["s1"], opp, 1, 35, 10)
    g2 = add_game(conn, dynasty["s1"], opp, 2, 10, 24)
    repo.save_scouting(conn, g1, {"opp_def_rush_rank": 10, "opp_offense_style": "Air Raid", "opp_rank": 5})
    repo.save_scouting(conn, g2, {"opp_def_rush_rank": 80, "opp_offense_style": "Air Raid"})
    repo.save_team_stats(conn, g1, "my", {"rush_yards": 200, "interceptions_thrown": 1, "fumbles_lost": 0}, 1900)
    repo.save_team_stats(conn, g1, "opp", {"rush_yards": 50, "interceptions_thrown": 2, "fumbles_lost": 1}, 1700)

    games = queries.games(conn, dynasty["s1"])
    assert games["result"].tolist() == ["W", "L"]
    assert games.loc[0, "my_rush_yards"] == 200
    assert games.loc[0, "turnover_margin"] == 2
    assert queries.record(games)["wins"] == 1

    by_rank = analysis.split_summary(games, "dim_def_rush_bucket").set_index("dim_def_rush_bucket")
    assert by_rank.loc["1-25", "wins"] == 1 and by_rank.loc["51-100", "losses"] == 1
    by_ranked = analysis.split_summary(games, "dim_opp_ranked").set_index("dim_opp_ranked")
    assert by_ranked.loc["Ranked", "win_pct"] == 100.0


def test_splits_work_before_any_team_stats_or_scouting(dynasty):
    # All-NULL columns come back as dtype=object from SQLite; splits must still compute.
    add_game(dynasty["conn"], dynasty["s1"], dynasty["opp"], 1)
    games = queries.games(dynasty["conn"])
    for dim in analysis.SPLIT_DIMENSIONS.values():
        assert len(analysis.split_summary(games, dim)) == 1
    assert len(analysis.threat_comparison(games)) == 1


def test_checks_flag_yardage_mismatch(dynasty):
    conn = dynasty["conn"]
    g = add_game(conn, dynasty["s1"], dynasty["opp"], 1)
    _pass(conn, g, dynasty["qb"], yards=250)
    repo.save_team_stats(conn, g, "my", {"pass_yards": 260}, None)
    issues = checks.run_checks(conn)
    assert issues["check"].str.contains("pass yards").any()


def test_ratings_snapshot_updates_roster_overall(dynasty):
    conn, qb, s1 = dynasty["conn"], dynasty["qb"], dynasty["s1"]
    repo.save_ratings(conn, qb, s1, "postseason", {"Overall": 79, "Throw Power": 88, "Speed": None})
    r = queries.ratings(conn, qb)
    assert set(r.attribute) == {"Overall", "Throw Power"}
    assert queries.player_seasons(conn, qb).set_index("year").loc[2026, "overall"] == 79


def test_demo_builds(tmp_path):
    from dynasty import demo, db

    path = demo.build(tmp_path / "demo.db")
    conn = db.connect(path)
    assert len(queries.games(conn)) == 24
    issues = checks.run_checks(conn)
    assert issues[issues.severity == "error"].empty, issues


def test_ovr_progression_tracks_player_across_seasons(dynasty):
    conn, qb, s1, s2 = dynasty["conn"], dynasty["qb"], dynasty["s1"], dynasty["s2"]
    repo.save_ratings(conn, qb, s1, "preseason", {"Overall": 70, "Throw Power": 80})
    repo.save_ratings(conn, qb, s1, "postseason", {"Overall": 74, "Throw Power": 83})
    repo.save_ratings(conn, qb, s2, "preseason", {"Overall": 77})
    prog = queries.ovr_progression(conn).set_index("year")
    assert prog.loc[2026, "in_season_gain"] == 4
    assert prog.loc[2027, "yoy_change"] == 7
    assert prog.loc[2027, "season_number"] == 2
    assert prog.loc[2027, "end_ovr"] == 77  # only a preseason snapshot: not the stale rolled-over 74
    assert prog.loc[2027, "career_gain"] == 7
    hist = queries.rating_history(conn)
    assert set(hist.attribute) == {"Overall", "Throw Power"}
    assert hist.position_group.eq("QB").all()
