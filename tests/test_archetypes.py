"""Archetype catalog, ratings form order, and matchup notes."""


import pandas as pd
import pytest
from conftest import add_game

from dynasty import analysis, db, domain, queries, repo


def test_every_position_has_archetypes():
    for pos in domain.POSITIONS:
        assert domain.archetypes_for(pos), pos


def test_archetype_drivers_are_on_the_position_ratings_list():
    """A driver missing from POSITION_ATTRIBUTES would never be entered, so the ★ ratings would be empty."""
    for pos in domain.POSITIONS:
        ratings = domain.POSITION_ATTRIBUTES[domain.POSITION_GROUPS[pos]]
        for a in domain.archetypes_for(pos):
            assert set(a.built_on) <= set(ratings), (pos, a.name, set(a.built_on) - set(ratings))


def test_rating_help_names_real_ratings():
    every = {r for attrs in domain.POSITION_ATTRIBUTES.values() for r in attrs}
    assert set(domain.RATING_HELP) <= every


def test_matchups_reference_real_archetypes():
    def ok(ref):
        return any(a.name == ref[1] for a in domain.ARCHETYPES[ref[0]])

    for m in domain.MATCHUPS:
        assert ok((m.family, m.archetype)), m.archetype
        for ref in (*m.attack, *m.careful):
            assert ok(ref), (m.archetype, ref)


def test_dl_archetypes_split_by_end_and_tackle():
    assert domain.find_archetype("LEDG", "Edge Setter")
    assert domain.find_archetype("DT", "Edge Setter") is None
    assert domain.find_archetype("DT", "Gap Specialist")
    assert domain.archetype_label("REDG", "Speed Rusher") == "EDGE · Speed Rusher"
    assert domain.archetype_label("DT", "Speed Rusher") == "DT · Speed Rusher"


def test_rating_form_puts_drivers_first_and_keeps_saved_ratings():
    attrs = domain.rating_form_attributes("CB", "Bump and Run", ["Overall", "Agility"])
    names = [a for a, _ in attrs]
    assert names[:5] == ["Overall", "Acceleration", "Speed", "Man Coverage", "Press"]
    assert [a for a, star in attrs if star] == ["Acceleration", "Speed", "Man Coverage", "Press"]
    assert names[-1] == "Agility"                # dropped from the CB list, but already saved
    assert len(names) == len(set(names))


def test_rating_form_without_archetype_is_the_position_list():
    attrs = domain.rating_form_attributes("CB", None)
    assert [a for a, _ in attrs] == domain.POSITION_ATTRIBUTES["CB"]
    assert not any(star for _, star in attrs)


def test_matchup_notes_both_directions():
    # An opposing Speedster: your Bump and Run corners counter him, your Zone corners are at risk.
    note = domain.matchup_notes("WR", "Speedster")[0]
    assert note.counters == (("CB", "Bump and Run"),)
    assert note.beaten_by_him == (("CB", "Zone"),)
    # An opposing Bump and Run corner: which of your receivers beat him and which he beats.
    notes = domain.matchup_notes("CB", "Bump and Run")
    beat_him = {c for n in notes for c in n.counters}
    he_beats = {c for n in notes for c in n.beaten_by_him}
    assert ("WR", "Route Artist") in beat_him
    assert ("WR", "Speedster") in he_beats
    assert domain.matchup_notes("WR", None) == []


def test_matchup_board_names_your_players(dynasty):
    conn = dynasty["conn"]
    s = dynasty["s1"]
    repo.save_roster(conn, s, pd.DataFrame([
        {"player_id": dynasty["qb"], "first_name": "Sam", "last_name": "Arm", "position": "QB", "class_year": "FR",
         "archetype": "Pocket Passer"},
        {"player_id": None, "first_name": "Lock", "last_name": "Down", "position": "CB", "class_year": "JR",
         "overall": 88, "archetype": "Bump and Run"},
        {"player_id": None, "first_name": "Soft", "last_name": "Zone", "position": "CB", "class_year": "SO",
         "overall": 79, "archetype": "Zone"},
    ]), [dynasty["qb"]])
    g = add_game(conn, s, dynasty["opp"], 1)
    repo.replace_opp_key_players(conn, g, "receiver", pd.DataFrame([
        {"name": "Fast Guy", "position": "WR", "overall": 90, "archetype": "Speedster"},
        {"name": "No Type", "position": "WR"},
    ]))
    board = analysis.matchup_board(queries.opp_key_players(conn, g), queries.roster(conn, s))
    assert board.name.unique().tolist() == ["Fast Guy"]
    row = board.iloc[0]
    assert row.your_counters == "Lock Down (88)"
    assert row.your_at_risk == "Soft Zone (79)"


def test_opp_archetype_saved_and_row_needs_name(dynasty):
    conn = dynasty["conn"]
    g = add_game(conn, dynasty["s1"], dynasty["opp"], 1)
    repo.replace_opp_key_players(conn, g, "passer", pd.DataFrame([
        {"name": "Joe Gun", "position": "QB", "archetype": "Dual Threat", "vs_yards": 200, "yards": 500, "games": 2},
    ]))
    kp = queries.opp_key_players(conn, g)
    assert kp.archetype.tolist() == ["Dual Threat"]
    res = analysis.results_by_opp_archetype(kp)
    assert res.archetype.tolist() == ["QB · Dual Threat"] and res.win_pct.tolist() == [100.0]
    with pytest.raises(ValueError, match="needs a name"):
        repo.replace_opp_key_players(conn, g, "passer", pd.DataFrame([{"name": "", "archetype": "Pure Runner"}]))


def test_existing_db_gets_opp_archetype_column(tmp_path):
    path = tmp_path / "pre_archetype.db"
    conn = db.connect(path)
    conn.execute("ALTER TABLE opp_key_player DROP COLUMN archetype")
    conn.close()
    conn = db.connect(path)
    cols = [r["name"] for r in conn.execute("PRAGMA table_info(opp_key_player)")]
    assert cols[-1] == "archetype"


def test_progression_has_archetype_label(dynasty):
    conn = dynasty["conn"]
    conn.execute("UPDATE player_season SET archetype = 'Dual Threat'")
    prog = queries.ovr_progression(conn)
    assert set(prog.archetype_label) == {"QB · Dual Threat"}


def test_save_archetypes_sets_and_clears(dynasty):
    conn, qb = dynasty["conn"], dynasty["qb"]
    assert repo.save_archetypes(conn, dynasty["s1"], {qb: "Dual Threat"}) == 1
    assert queries.roster(conn, dynasty["s1"]).archetype.tolist() == ["Dual Threat"]
    assert queries.roster(conn, dynasty["s2"]).archetype.isna().all()   # other seasons untouched
    repo.save_archetypes(conn, dynasty["s1"], {qb: float("nan")})          # blank cell from the editor
    assert queries.roster(conn, dynasty["s1"]).archetype.isna().all()
