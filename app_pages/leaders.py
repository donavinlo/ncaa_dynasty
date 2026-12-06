import streamlit as st

from dynasty import domain, queries, ui

conn = ui.conn()
season = ui.current_season(conn)
st.title("Leaders & records")

scopes = ["Season leaders", "Career records", "Single-game records"]
if season is None:
    scopes = scopes[1:]
scope = st.radio("Scope", scopes, horizontal=True)
level = {"Season leaders": "season", "Career records": "career", "Single-game records": "game"}[scope]
top_n = st.select_slider("Show top", options=[5, 10, 25, 50], value=10)
if scope == "Season leaders":
    st.caption(f"{season.year} season. Change the season in the sidebar.")

tabs = st.tabs([c.label for c in domain.CATEGORIES.values()])
for tab, cat in zip(tabs, domain.CATEGORIES.values()):
    with tab:
        sid = int(season.season_id) if level == "season" else None
        df = queries.player_stats(conn, cat.key, level, season_id=sid)
        if df.empty:
            st.caption("No stats yet.")
            continue
        numeric = [c for c in df.select_dtypes("number").columns
                   if c not in ("player_id", "game_id", "year", "week")]
        sort_col = st.selectbox("Sort by", numeric, index=numeric.index(cat.sort_by), key=f"sort_{cat.key}")
        st.dataframe(
            df.sort_values(sort_col, ascending=False).head(top_n).drop(columns=["player_id", "game_id"],
                                                                       errors="ignore"),
            hide_index=True,
            column_config={"year": st.column_config.NumberColumn("Year", format="%d")},
        )

st.divider()
st.subheader("Team single-game records")
games = queries.games(conn)
played = games[games.result.notna()]
if played.empty:
    st.caption("No games played yet.")
else:
    records = {
        "Most points scored": ("my_score", False),
        "Biggest win margin": ("margin", False),
        "Most total yards": ("my_total_yards", False),
        "Most rushing yards": ("my_rush_yards", False),
        "Most passing yards": ("my_pass_yards", False),
        "Fewest points allowed": ("opp_score", True),
        "Fewest yards allowed": ("opp_total_yards", True),
    }
    cols = st.columns(2)
    for i, (title, (col, asc)) in enumerate(records.items()):
        with cols[i % 2]:
            st.markdown(f"**{title}**")
            top = played.dropna(subset=[col]).sort_values(col, ascending=asc).head(3)
            st.dataframe(top[["year", "week", "opponent", "result", "my_score", "opp_score", col]]
                         .loc[:, lambda d: ~d.columns.duplicated()],
                         hide_index=True,
                         column_config={"year": st.column_config.NumberColumn("Year", format="%d")})
