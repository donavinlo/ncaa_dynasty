import pandas as pd
import plotly.express as px
import streamlit as st

from dynasty import checks, queries, ui

conn = ui.conn()
season = ui.require_season(conn)
sid = int(season.season_id)

st.title(f"{season.year} {season.my_team}")
games = queries.games(conn, sid)
rec = queries.record(games)

c = st.columns(5)
c[0].metric("Record", f"{rec['wins']}-{rec['losses']}")
c[1].metric("Conference", f"{rec['conf_wins']}-{rec['conf_losses']}")
c[2].metric("Points / game", rec["ppg"] if rec["ppg"] is not None else "—")
c[3].metric("Allowed / game", rec["papg"] if rec["papg"] is not None else "—")
c[4].metric("Final AP rank", int(season.final_rank) if pd.notna(season.final_rank) else "—")

if games.empty:
    st.info("No games yet. Add one on **Enter game**.")
else:
    st.subheader("Schedule & results")
    view = games.assign(
        opponent=games.apply(
            lambda r: (f"#{int(r.opp_rank)} " if pd.notna(r.opp_rank) else "") + r.opponent, axis=1),
        score=games.apply(
            lambda r: f"{r.result} {int(r.my_score)}-{int(r.opp_score)}" if pd.notna(r.result) else "", axis=1),
        top=games.my_possession_seconds.map(lambda s: f"{int(s) // 60}:{int(s) % 60:02d}" if pd.notna(s) else ""),
    )
    st.dataframe(
        view[["week", "location", "opponent", "score", "opp_offense_style", "opp_defense_style",
              "opp_def_pass_rank", "opp_def_rush_rank", "my_total_yards", "opp_total_yards",
              "turnover_margin", "top"]],
        hide_index=True,
        column_config={
            "opp_offense_style": "Opp offense", "opp_defense_style": "Opp defense",
            "opp_def_pass_rank": "Opp pass D rank", "opp_def_rush_rank": "Opp rush D rank",
            "my_total_yards": "Our yards", "opp_total_yards": "Their yards",
            "turnover_margin": "TO +/-", "top": "TOP",
        },
    )

    played = games[games.result.notna()]
    if not played.empty:
        fig = px.bar(
            played, x="week", y="margin", color="result", hover_data=["opponent", "my_score", "opp_score"],
            color_discrete_map={"W": "#2e7d32", "L": "#c62828", "T": "#9e9e9e"},
            title="Point margin by week",
        )
        fig.update_layout(xaxis=dict(dtick=1), legend_title_text="")
        st.plotly_chart(fig)

with st.expander("Data health checks"):
    issues = checks.run_checks(conn)
    if issues.empty:
        st.success("All checks pass.")
    else:
        st.dataframe(issues, hide_index=True)
