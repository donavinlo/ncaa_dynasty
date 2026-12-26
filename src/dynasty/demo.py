"""Generate a fake two-season dynasty so you can explore the app.

    uv run python -m dynasty.demo                 # writes data/demo.db
    uv run streamlit run app.py -- --db data/demo.db
"""

from __future__ import annotations

import random
import sqlite3
import sys
from pathlib import Path

import pandas as pd

from . import config, db, domain, repo

MY_TEAM = ("Demo State", "Big Ten")  # a custom team, playing real catalog opponents
OPPONENTS = ["Ohio State", "Michigan", "Penn State", "Oregon", "USC", "Wisconsin",
             "Iowa", "Nebraska", "Notre Dame", "Boise State", "Toledo", "North Dakota State"]
FIRST = ["Jalen", "Marcus", "Tyler", "Devon", "Isaiah", "Caleb", "Drew", "Malik", "Trey", "Jordan",
         "Elijah", "Cole", "Andre", "Bryce", "Xavier", "Nate", "Darius", "Luke", "Quinn", "Reggie"]
LAST = ["Carter", "Hayes", "Brooks", "Mitchell", "Reed", "Coleman", "Price", "Foster", "Bennett", "Ward",
        "Simmons", "Porter", "Hughes", "Jenkins", "Barnes", "Fisher", "Graham", "Wallace", "Holt", "Pierce"]
ROSTER_SHAPE = {"QB": 2, "HB": 3, "WR": 5, "TE": 2, "LEDG": 1, "REDG": 1, "DT": 2,
                "SAM": 1, "MIKE": 1, "WILL": 1, "CB": 3, "FS": 1, "SS": 1, "K": 1, "P": 1}


def _new_player(rng: random.Random, position: str, class_year: str) -> dict:
    return {
        "player_id": None, "first_name": rng.choice(FIRST), "last_name": rng.choice(LAST),
        "position": position, "jersey": rng.randint(1, 99), "class_year": class_year,
        "redshirting": False, "overall": rng.randint(62, 92),
        "dev_trait": rng.choice(domain.DEV_TRAITS),
        "archetype": rng.choice(domain.archetypes_for(position)).name,
        "recruit_stars": rng.randint(2, 5), "hometown": None, "home_state": None,
        "acquired_via": "initial_roster" if class_year != "FR" else "recruit", "departure_reason": None,
    }


def _split(rng: random.Random, total: int, n: int) -> list[int]:
    weights = [rng.random() + 0.2 for _ in range(n)]
    parts = [int(total * w / sum(weights)) for w in weights]
    parts[0] += total - sum(parts)
    return parts


def _play_season(conn: sqlite3.Connection, rng: random.Random, season_id: int, opp_ids: list[int]) -> None:
    roster = pd.read_sql_query(
        "SELECT player_id, position FROM player_season WHERE season_id = ?", conn, params=(season_id,)
    )
    by_pos = roster.groupby("position")["player_id"].apply(list).to_dict()
    qb = by_pos["QB"][0]
    rbs = by_pos["HB"][:2]
    receivers = by_pos["WR"][:4] + by_pos["TE"][:1]
    defenders = sum((by_pos.get(p, []) for p in ["LEDG", "REDG", "DT", "SAM", "MIKE", "WILL", "CB", "FS", "SS"]), [])

    for week, opp_id in enumerate(rng.sample(opp_ids, 12), start=1):
        my_score, opp_score = rng.randint(10, 52), rng.randint(3, 42)
        if my_score == opp_score:
            my_score += 3
        game_id = repo.save_game(conn, season_id, {
            "week": week, "opponent_team_id": opp_id, "location": rng.choice(["home", "away"]),
            "game_type": "regular", "is_conference_game": week > 4, "my_score": my_score,
            "opp_score": opp_score, "overtimes": 0, "my_rank": rng.choice([None, rng.randint(1, 25)]),
        })
        opp_wins = rng.randint(0, week - 1)
        repo.save_scouting(conn, game_id, {
            "opp_rank": rng.choice([None, None, rng.randint(1, 25)]),
            "opp_wins": opp_wins, "opp_losses": week - 1 - opp_wins,
            "opp_sos_rank": rng.randint(1, 134), "opp_team_overall": rng.randint(70, 92),
            "opp_offense_overall": rng.randint(68, 94), "opp_defense_overall": rng.randint(68, 94),
            "opp_off_pass_rank": rng.randint(1, 134), "opp_off_rush_rank": rng.randint(1, 134),
            "opp_def_total_rank": rng.randint(1, 134), "opp_def_pass_rank": rng.randint(1, 134),
            "opp_def_rush_rank": rng.randint(1, 134),
            "opp_offense_style": rng.choice(domain.OFFENSE_STYLES[:5]),
            "opp_defense_style": rng.choice(domain.DEFENSE_STYLES[:4]),
        })

        gp = week - 1
        opp_pass, opp_rush = rng.randint(120, 360), rng.randint(50, 240)
        name = lambda: f"{rng.choice(FIRST)} {rng.choice(LAST)}"  # noqa: E731
        att = rng.randint(25, 40)
        repo.replace_opp_key_players(conn, game_id, "passer", pd.DataFrame([{
            "name": name(), "position": "QB", "overall": rng.randint(68, 93), "games": gp,
            "archetype": rng.choice(domain.archetypes_for("QB")).name,
            "completions": rng.randint(15, 24) * gp, "attempts": att * gp, "yards": rng.randint(170, 320) * gp,
            "touchdowns": rng.randint(1, 3) * gp, "interceptions": rng.randint(0, 1) * gp,
            "vs_attempts": att, "vs_completions": int(att * 0.6), "vs_yards": opp_pass,
            "vs_touchdowns": rng.randint(0, 3), "vs_interceptions": rng.randint(0, 2),
        }]))
        repo.replace_opp_key_players(conn, game_id, "rusher", pd.DataFrame([{
            "name": name(), "position": "HB", "overall": rng.randint(66, 92), "games": gp,
            "archetype": rng.choice(domain.archetypes_for("HB")).name,
            "attempts": rng.randint(12, 22) * gp, "yards": rng.randint(50, 130) * gp,
            "touchdowns": rng.randint(0, 2) * gp, "vs_attempts": rng.randint(10, 24),
            "vs_yards": int(opp_rush * 0.6), "vs_touchdowns": rng.randint(0, 2),
        }]))
        repo.replace_opp_key_players(conn, game_id, "receiver", pd.DataFrame([{
            "name": name(), "position": pos, "overall": rng.randint(66, 92), "games": gp,
            "archetype": rng.choice(domain.archetypes_for(pos)).name,
            "receptions": rng.randint(3, 8) * gp, "yards": rng.randint(40, 110) * gp,
            "touchdowns": rng.randint(0, 1) * gp, "vs_receptions": rng.randint(1, 9),
            "vs_yards": rng.randint(15, 140), "vs_touchdowns": rng.randint(0, 2),
        } for pos in ("WR", "WR", "TE")]))

        pass_yds, rush_yds = rng.randint(140, 380), rng.randint(60, 260)
        att = rng.randint(22, 42)
        cmp_ = rng.randint(int(att * 0.5), int(att * 0.75))
        pass_td, ints = rng.randint(0, my_score // 14), rng.randint(0, 2)
        rush_td = max(0, min(rng.randint(0, 3), my_score // 7 - pass_td))
        repo.replace_player_game_stats(conn, "passing", game_id, pd.DataFrame([{
            "player_id": qb, "completions": cmp_, "attempts": att, "yards": pass_yds,
            "touchdowns": pass_td, "interceptions": ints, "sacks": rng.randint(0, 4), "long": rng.randint(20, 70),
        }]))
        carries = _split(rng, rng.randint(25, 40), len(rbs))
        ryds = _split(rng, rush_yds, len(rbs))
        rtds = _split(rng, rush_td, len(rbs))
        repo.replace_player_game_stats(conn, "rushing", game_id, pd.DataFrame([
            {"player_id": p, "attempts": a, "yards": y, "touchdowns": t, "fumbles": 0,
             "long": min(y, rng.randint(8, 60)), "broken_tackles": rng.randint(0, 5)}
            for p, a, y, t in zip(rbs, carries, ryds, rtds)
        ]))
        recs = _split(rng, cmp_, len(receivers))
        recyds = _split(rng, pass_yds, len(receivers))
        rectds = _split(rng, pass_td, len(receivers))
        repo.replace_player_game_stats(conn, "receiving", game_id, pd.DataFrame([
            {"player_id": p, "receptions": r, "yards": y, "touchdowns": t, "long": min(y, rng.randint(10, 60)),
             "drops": rng.randint(0, 1)}
            for p, r, y, t in zip(receivers, recs, recyds, rectds)
        ]))
        repo.replace_player_game_stats(conn, "defense", game_id, pd.DataFrame([
            {"player_id": p, "tackles": rng.randint(0, 10), "tackles_for_loss": rng.choice([0, 0, 1, 1.5]),
             "sacks": rng.choice([0, 0, 0, 1]), "interceptions": rng.choice([0] * 9 + [1]),
             "passes_defended": rng.randint(0, 2)}
            for p in defenders
        ]))

        for side, py, ry, pa, ra in [("my", pass_yds, rush_yds, att, sum(carries)),
                                     ("opp", opp_pass, opp_rush, rng.randint(20, 45), rng.randint(20, 40))]:
            repo.save_team_stats(conn, game_id, side, {
                "first_downs": (py + ry) // 18, "total_yards": py + ry, "pass_attempts": pa,
                "pass_yards": py, "rush_attempts": ra, "rush_yards": ry,
                "interceptions_thrown": ints if side == "my" else rng.randint(0, 2),
                "fumbles_lost": rng.randint(0, 1), "third_down_att": rng.randint(10, 16),
                "third_down_conv": rng.randint(3, 9), "penalties": rng.randint(2, 9),
            }, possession_seconds=rng.randint(1500, 2100))


# Typical OVR gain per half-season by dev trait (in-season XP; offseason gain is the same again).
DEV_GROWTH = {"Normal": (0, 2), "Impact": (1, 3), "Star": (2, 4), "Elite": (3, 5), None: (0, 2)}


def _rate_everyone(conn: sqlite3.Connection, rng: random.Random, season_ids: list[int]) -> None:
    """Pre/mid/postseason snapshots for every player, growing by dev trait across seasons."""
    last_ovr: dict[int, int] = {}
    offsets: dict[int, dict[str, int]] = {}
    for sid in season_ids:
        rows = conn.execute(
            "SELECT player_id, position, dev_trait, overall FROM player_season WHERE season_id = ?", (sid,)
        ).fetchall()
        for r in rows:
            pid = r["player_id"]
            lo, hi = DEV_GROWTH.get(r["dev_trait"], (0, 2))
            ovr = last_ovr[pid] + rng.randint(lo, hi) + 1 if pid in last_ovr else r["overall"]
            attrs = domain.POSITION_ATTRIBUTES[domain.POSITION_GROUPS[r["position"]]]
            off = offsets.setdefault(pid, {a: rng.randint(-8, 8) for a in attrs})
            for phase in domain.RATING_PHASES:
                ovr = min(99, ovr + (0 if phase == "preseason" else rng.randint(lo, hi)))
                ratings = {a: max(40, min(99, ovr + off.get(a, 0) + rng.randint(-1, 1))) for a in attrs}
                ratings["Overall"] = ovr
                repo.save_ratings(conn, pid, sid, phase, ratings)
            last_ovr[pid] = ovr


def build(path: Path, seed: int = 27) -> Path:
    if path.exists():
        path.unlink()
    rng = random.Random(seed)
    conn = db.connect(path)
    my_team = repo.add_team(conn, *MY_TEAM, year=2026)
    opp_ids = [repo.add_team(conn, n) for n in OPPONENTS]

    s1 = repo.create_season(conn, 2026, my_team, "Coach Demo")
    roster = [
        _new_player(rng, pos, rng.choice(domain.CLASS_YEARS))
        for pos, n in ROSTER_SHAPE.items() for _ in range(n)
    ]
    repo.save_roster(conn, s1, pd.DataFrame(roster), [])
    _play_season(conn, rng, s1, opp_ids)

    repo.copy_teams_to_year(conn, 2026, 2027)
    s2 = repo.create_season(conn, 2027, my_team, "Coach Demo")
    repo.rollover_roster(conn, s1, s2)
    # Refill any position group that lost its seniors with freshmen.
    current = pd.read_sql_query("SELECT position FROM player_season WHERE season_id = ?", conn, params=(s2,))
    have = current["position"].value_counts().to_dict()
    roster2 = pd.read_sql_query(
        "SELECT p.*, ps.position, ps.jersey, ps.class_year, ps.redshirting, ps.overall, ps.dev_trait, ps.archetype "
        "FROM player_season ps JOIN player p USING (player_id) WHERE season_id = ?", conn, params=(s2,)
    )
    fresh = [_new_player(rng, pos, "FR") for pos, n in ROSTER_SHAPE.items() for _ in range(n - have.get(pos, 0))]
    repo.save_roster(conn, s2, pd.concat([roster2, pd.DataFrame(fresh)], ignore_index=True), roster2.player_id)
    _play_season(conn, rng, s2, opp_ids)

    _rate_everyone(conn, rng, [s1, s2])
    qb = conn.execute(
        "SELECT player_id FROM player_season WHERE season_id = ? AND position = 'QB' ORDER BY overall DESC", (s2,)
    ).fetchone()[0]
    repo.add_award(conn, s2, qb, "Davey O'Brien Award", "finalist")
    repo.add_all_american(conn, s2, qb, "second", "QB")
    conn.close()
    return path


if __name__ == "__main__":
    target = Path(sys.argv[1]) if len(sys.argv) > 1 else config.PROJECT_ROOT / "data" / "demo.db"
    print(f"Demo database written to {build(target)}")
