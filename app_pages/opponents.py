import plotly.express as px
import streamlit as st

from dynasty import analysis, domain, queries, ui

conn = ui.conn()
st.title("Opponent analysis")
st.caption("How your team performs against different kinds of opponents, across every season you've logged.")

games = queries.games(conn)
played = games[games.result.notna()]
if played.empty:
    st.info("Play some games first. Scouting data on **Enter game** powers this page.")
    st.stop()

years = sorted(played.year.unique())
chosen_years = st.multiselect("Seasons", years, default=years)
played = played[played.year.isin(chosen_years)]
if played.empty:
    st.stop()

# ---------------------------------------------------------------------------
st.subheader("Splits")
dim_label = st.selectbox("Split by", list(analysis.SPLIT_DIMENSIONS))
dim = analysis.SPLIT_DIMENSIONS[dim_label]
summary = analysis.split_summary(played, dim)
st.dataframe(summary, hide_index=True, column_config={dim: dim_label})
fig = px.bar(summary.astype({dim: str}), x=dim, y="win_pct", text="games",
             labels={dim: dim_label, "win_pct": "Win %", "games": "Games"}, range_y=[0, 100])
fig.update_traces(texttemplate="%{text} games", textposition="outside")
st.plotly_chart(fig)

# ---------------------------------------------------------------------------
st.subheader("Matchup scatter")
st.caption("Rank 1 = best in the nation, so further left means a tougher unit.")
x_opts = {
    "Opp rush defense rank": "opp_def_rush_rank", "Opp pass defense rank": "opp_def_pass_rank",
    "Opp total defense rank": "opp_def_total_rank", "Opp rush offense rank": "opp_off_rush_rank",
    "Opp pass offense rank": "opp_off_pass_rank", "Opp SOS rank": "opp_sos_rank",
    "Opp defense OVR": "opp_defense_overall", "Opp offense OVR": "opp_offense_overall",
}
y_opts = {
    "Our rush yards": "my_rush_yards", "Our pass yards": "my_pass_yards", "Our total yards": "my_total_yards",
    "Points scored": "my_score", "Their rush yards": "opp_rush_yards", "Their pass yards": "opp_pass_yards",
    "Points allowed": "opp_score", "Margin": "margin", "Turnover margin": "turnover_margin",
}
c1, c2 = st.columns(2)
x_label = c1.selectbox("X axis", list(x_opts))
y_label = c2.selectbox("Y axis", list(y_opts))
scatter_df = played.dropna(subset=[x_opts[x_label], y_opts[y_label]])
if scatter_df.empty:
    st.caption("No games have both values filled in yet.")
else:
    fig = px.scatter(
        scatter_df, x=x_opts[x_label], y=y_opts[y_label], color="result",
        hover_data=["year", "week", "opponent", "my_score", "opp_score"],
        color_discrete_map={"W": "#2e7d32", "L": "#c62828", "T": "#9e9e9e"},
        labels={x_opts[x_label]: x_label, y_opts[y_label]: y_label},
    )
    st.plotly_chart(fig)

# ---------------------------------------------------------------------------
st.subheader("Did we slow down their best players?")
st.caption(
    "Their top passer's, rusher's and receiver's yards per game *entering* the game vs. yards against us. "
    "Uses the player's own vs-us line when entered (src = player), else their team's total (src = team). "
    "Negative diff = we held them under their average."
)
st.dataframe(analysis.threat_comparison(played), hide_index=True,
             column_config={"year": st.column_config.NumberColumn("Year", format="%d")})

# ---------------------------------------------------------------------------
st.subheader("Opponent key players")
kp = queries.opp_key_players(conn)
kp = kp[kp.year.isin(chosen_years)]
if kp.empty:
    st.caption("No key players entered yet. Add them under **Enter game → Opponent scouting**.")
else:
    role_labels = {k: r.label for k, r in domain.OPP_ROLES.items()}
    role = st.radio("Role", list(role_labels), format_func=role_labels.get, horizontal=True)
    sub = kp[kp.role == role]
    r = domain.OPP_ROLES[role]
    show = ["year", "week", "opponent", "result", "slot", "name", "position", "archetype", "class_year", "overall",
            *r.stat_cols, "yards_per_game", "vs_yards_diff"]
    st.dataframe(sub[[c for c in show if c in sub]], hide_index=True,
                 column_config={"year": st.column_config.NumberColumn("Year", format="%d")})
    plot = sub[sub.slot == 1].dropna(subset=["overall", "vs_yards"])
    if plot.empty:
        st.caption("Enter OVR and a vs-us yards value to see how their leader's rating relates to production vs you.")
    else:
        fig = px.scatter(plot, x="overall", y="vs_yards", color="result", hover_data=["year", "week", "opponent", "name"],
                         color_discrete_map={"W": "#2e7d32", "L": "#c62828", "T": "#9e9e9e"},
                         labels={"overall": f"Their #1 {r.label.lower()[:-1]} OVR", "vs_yards": "Yards vs us"})
        st.plotly_chart(fig)

    st.markdown("**Results by their archetype**")
    by_arch = analysis.results_by_opp_archetype(sub)
    if by_arch.empty:
        st.caption("Enter archetypes for their key players on **Enter game** to see which types hurt you most.")
    else:
        st.caption("avg vs-yards diff = yards against you minus their per-game average entering the game "
                   "(negative = you held them under).")
        st.dataframe(by_arch.drop(columns="role"), hide_index=True,
                     column_config={"win_pct": "Your win %", "avg_vs_yards": "Avg yds vs you",
                                    "avg_vs_yards_diff": "Avg vs-yards diff"})
