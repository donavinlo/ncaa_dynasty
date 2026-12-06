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
    """Opponent's top passer/rusher per-game average entering the game vs. what their team did against us."""
    df = games[games["result"].notna()].copy()
    gp = (df["opp_wins"].fillna(0) + df["opp_losses"].fillna(0)).where(lambda s: s > 0)
    df["passer_ypg_entering"] = (df["top_passer_yds"] / gp).round(1)
    df["rusher_ypg_entering"] = (df["top_rusher_yds"] / gp).round(1)
    df["pass_yds_vs_us"] = df["opp_pass_yards"]
    df["rush_yds_vs_us"] = df["opp_rush_yards"]
    df["pass_diff"] = df["pass_yds_vs_us"] - df["passer_ypg_entering"]
    df["rush_diff"] = df["rush_yds_vs_us"] - df["rusher_ypg_entering"]
    return df[[
        "year", "week", "opponent", "result",
        "top_passer_name", "passer_ypg_entering", "pass_yds_vs_us", "pass_diff",
        "top_rusher_name", "rusher_ypg_entering", "rush_yds_vs_us", "rush_diff",
    ]]
