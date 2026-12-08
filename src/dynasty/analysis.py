"""Opponent-split analytics: how does my team perform against different kinds of teams?"""

from __future__ import annotations

import pandas as pd

from . import domain

# label -> column added by add_dimensions()
SPLIT_DIMENSIONS: dict[str, str] = {
    "Opponent offensive style": "opp_offense_style",
    "Opponent defensive style": "opp_defense_style",
    "Opponent ranked?": "dim_opp_ranked",
    "Opponent pass defense rank": "dim_def_pass_bucket",
    "Opponent rush defense rank": "dim_def_rush_bucket",
    "Opponent total defense rank": "dim_def_total_bucket",
    "Opponent pass offense rank": "dim_off_pass_bucket",
    "Opponent rush offense rank": "dim_off_rush_bucket",
    "Opponent SOS rank": "dim_sos_bucket",
    "Opponent defense OVR": "dim_def_ovr_bucket",
    "Opponent offense OVR": "dim_off_ovr_bucket",
    "Opponent QB OVR": "dim_opp_qb_ovr_bucket",
    "Opponent top rusher OVR": "dim_opp_rb_ovr_bucket",
    "Location": "location",
    "Game type": "game_type",
    "Season": "year",
}

BUCKET_ORDER = ["1-25", "26-50", "51-100", "101+", "90+", "85-89", "80-84", "<80", "Ranked", "Unranked", "Unknown"]


def add_dimensions(games: pd.DataFrame) -> pd.DataFrame:
    df = games.copy()
    df["dim_opp_ranked"] = df["opp_rank"].map(lambda r: "Ranked" if pd.notna(r) else "Unranked")
    for src, dst in [
        ("opp_def_pass_rank", "dim_def_pass_bucket"),
        ("opp_def_rush_rank", "dim_def_rush_bucket"),
        ("opp_def_total_rank", "dim_def_total_bucket"),
        ("opp_off_pass_rank", "dim_off_pass_bucket"),
        ("opp_off_rush_rank", "dim_off_rush_bucket"),
        ("opp_sos_rank", "dim_sos_bucket"),
    ]:
        df[dst] = df[src].map(domain.rank_bucket)
    df["dim_def_ovr_bucket"] = df["opp_defense_overall"].map(domain.overall_bucket)
    df["dim_off_ovr_bucket"] = df["opp_offense_overall"].map(domain.overall_bucket)
    for src, dst in [("opp_top_passer_overall", "dim_opp_qb_ovr_bucket"),
                     ("opp_top_rusher_overall", "dim_opp_rb_ovr_bucket")]:
        df[dst] = df[src].map(domain.overall_bucket) if src in df else "Unknown"
    return df


def split_summary(games: pd.DataFrame, by: str) -> pd.DataFrame:
    """Win/loss and box-score averages for played games, grouped by one dimension."""
    played = add_dimensions(games[games["result"].notna()])
    if played.empty:
        return pd.DataFrame()
    played[by] = played[by].fillna("Unknown")
    played["win"] = (played["result"] == "W").astype(int)
    played["loss"] = (played["result"] == "L").astype(int)
    out = played.groupby(by).agg(
        games=("game_id", "count"),
        wins=("win", "sum"),
        losses=("loss", "sum"),
        pts_for=("my_score", "mean"),
        pts_against=("opp_score", "mean"),
        avg_margin=("margin", "mean"),
        my_pass_yds=("my_pass_yards", "mean"),
        my_rush_yds=("my_rush_yards", "mean"),
        opp_pass_yds=("opp_pass_yards", "mean"),
        opp_rush_yds=("opp_rush_yards", "mean"),
        turnover_margin=("turnover_margin", "mean"),
    )
    out.insert(3, "win_pct", (out["wins"] / out["games"] * 100).round(1))
    out = out.round(1).reset_index()
    order = {b: i for i, b in enumerate(BUCKET_ORDER)}
    return out.sort_values(by, key=lambda s: s.map(lambda v: order.get(v, -1) if isinstance(v, str) else v))


def threat_comparison(games: pd.DataFrame) -> pd.DataFrame:
    """Opponent's top passer / rusher / receiver: yards per game entering vs. yards against us.

    Uses the player's own "vs us" line when entered. For the passer and rusher it falls back
    to their team's pass/rush yards against us; *_src says which one was used.
    """
    df = games[games["result"].notna()].copy()
    team_gp = (df["opp_wins"].fillna(0) + df["opp_losses"].fillna(0)).where(lambda s: s > 0)
    cols = ["year", "week", "opponent", "result"]
    for role, team_col in [("passer", "opp_pass_yards"), ("rusher", "opp_rush_yards"), ("receiver", None)]:
        p = f"opp_top_{role}_"
        for c in ["name", "overall", "yards", "games", "vs_yards"]:
            if p + c not in df:
                df[p + c] = None
        num = lambda c: pd.to_numeric(df[p + c], errors="coerce")  # noqa: E731
        gp = num("games").where(num("games") > 0).fillna(team_gp)
        df[f"{role}_ypg_entering"] = (num("yards") / gp).round(1)
        vs = num("vs_yards")
        src = pd.Series(["player"] * len(df), index=df.index).where(vs.notna())
        if team_col:
            src = src.where(vs.notna(), pd.Series("team", index=df.index).where(df[team_col].notna()))
            vs = vs.fillna(df[team_col])
        df[f"{role}_yds_vs_us"] = vs
        df[f"{role}_src"] = src
        df[f"{role}_diff"] = (vs - df[f"{role}_ypg_entering"]).round(1)
        df = df.rename(columns={p + "name": f"{role}", p + "overall": f"{role}_ovr"})
        cols += [role, f"{role}_ovr", f"{role}_ypg_entering", f"{role}_yds_vs_us", f"{role}_src", f"{role}_diff"]
    return df[cols]
