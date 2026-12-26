"""The schema and domain config must agree, or forms/aggregations break."""

from dynasty import domain, queries


def _columns(conn, table):
    return [r["name"] for r in conn.execute(f"PRAGMA table_info({table})")]


def test_stat_categories_match_schema(conn):
    for cat in domain.CATEGORIES.values():
        assert _columns(conn, cat.table) == ["game_id", "player_id", *cat.column_names], cat.table


def test_team_stats_match_schema(conn):
    assert _columns(conn, "team_game_stats") == ["game_id", "side", *(n for n, _ in domain.TEAM_STATS),
                                                 "possession_seconds"]


def test_scouting_fields_match_schema(conn):
    assert set(_columns(conn, "game_opponent_scouting")) == {"game_id", *(f.name for f in domain.SCOUTING_FIELDS)}


def test_every_position_has_a_ratings_group():
    for pos in domain.POSITIONS:
        assert domain.POSITION_GROUPS[pos] in domain.POSITION_ATTRIBUTES


def test_schema_is_idempotent(conn):
    from dynasty.db import SCHEMA_SQL

    conn.executescript(SCHEMA_SQL)  # running twice must not fail


def test_empty_db_queries_dont_crash(conn):
    assert queries.games(conn).empty
    assert queries.players(conn).empty
    for key in domain.CATEGORIES:
        for level in ("game", "season", "career"):
            assert queries.player_stats(conn, key, level).empty


def test_opp_key_player_matches_domain(conn):
    id_cols = [c for c in domain.OPP_PLAYER_ID_COLS if c != "archetype"]
    assert _columns(conn, "opp_key_player") == [
        "game_id", "role", "slot", *id_cols, *domain.OPP_PLAYER_STATS, "archetype",
    ]
    for role in domain.OPP_ROLES.values():
        assert set(role.stat_cols) <= set(domain.OPP_PLAYER_STATS), role.key
        assert set(role.positions) <= set(domain.POSITIONS), role.key
