import pandas as pd
import plotly.express as px
import streamlit as st

from dynasty import domain, queries, repo, ui

conn = ui.conn()
players = queries.players(conn)
if players.empty:
    st.info("No players yet. Add them on the **Roster** page.")
    st.stop()

labels = {
    int(r.player_id): f"{r['name']} · {r.position or '?'} · "
                      f"{'' if pd.isna(r.first_year) else f'{int(r.first_year)}-{int(r.last_year)}'}"
    for _, r in players.iterrows()
}
pid = st.selectbox("Player", list(labels), format_func=labels.get)
p = queries.player(conn, pid)
lineage = queries.player_seasons(conn, pid)

st.title(f"{p['first_name']} {p['last_name']}")
bio = [
    f"{'★' * int(p['recruit_stars'])} recruit" if p.get("recruit_stars") else None,
    f"{p['hometown']}, {p['home_state']}" if p.get("hometown") else None,
    f"via {p['acquired_via'].replace('_', ' ')}" if p.get("acquired_via") else None,
    f"departed: {p['departure_reason']}" if p.get("departure_reason") else None,
    f"player_id {pid}",
]
st.caption(" · ".join(b for b in bio if b))

if not lineage.empty:
    latest = lineage.iloc[-1]
    c = st.columns(5)
    c[0].metric("Seasons", len(lineage))
    c[1].metric("Current OVR", ui.int_or_none(latest.overall) or "—",
                delta=(int(latest.overall - lineage.iloc[0].overall)
                       if len(lineage) > 1 and lineage.overall.notna().all() else None))
    c[2].metric("Position", latest.position)
    c[3].metric("Dev trait", latest.dev_trait or "—")
    c[4].metric("Archetype", latest.archetype if isinstance(latest.archetype, str) else "—")
    arch = domain.find_archetype(latest.position, latest.archetype)
    if arch:
        st.caption(f"**{arch.name}** · built on {', '.join(arch.built_on)} · "
                   f"good at: {arch.strength.lower()} · weak spot: {arch.weakness.lower()}")

    st.subheader("Career path")
    st.dataframe(lineage.drop(columns=["season_id"]), hide_index=True,
                 column_config={"year": st.column_config.NumberColumn("Year", format="%d")})

# ---------------------------------------------------------------------------
st.subheader("Stats")
any_stats = False
for cat in domain.CATEGORIES.values():
    seasons_df = queries.player_stats(conn, cat.key, "season", player_id=pid)
    if seasons_df.empty:
        continue
    any_stats = True
    career = queries.player_stats(conn, cat.key, "career", player_id=pid)
    st.markdown(f"**{cat.label}**")
    table = pd.concat(
        [seasons_df.drop(columns=["player_id", "player"]).astype({"year": str}),
         career.drop(columns=["player_id", "player", "seasons"]).rename(columns={"years": "year"})
               .assign(year=lambda d: "Career " + d.year)],
        ignore_index=True,
    )
    st.dataframe(table, hide_index=True)
    with st.expander(f"{cat.label} game log"):
        log = queries.player_stats(conn, cat.key, "game", player_id=pid)
        st.dataframe(log.drop(columns=["player_id", "player", "game_id"]), hide_index=True)
        if len(log) > 1:
            stat_opts = {c.label: c.name for c in cat.columns}
            stat_label = st.selectbox("Trend", list(stat_opts), key=f"trend_{cat.key}",
                                      index=list(stat_opts.values()).index(cat.sort_by))
            trend = log.assign(game=log.year.astype(str) + " W" + log.week.astype(str))
            fig = px.line(trend, x="game", y=stat_opts[stat_label], markers=True, hover_data=["opponent"],
                          color_discrete_sequence=["#257de0"], labels={"game": "", stat_opts[stat_label]: stat_label})
            fig.update_traces(line_width=2, marker_size=8)
            fig.update_xaxes(type="category")
            st.plotly_chart(fig, key=f"trend_chart_{cat.key}")
if not any_stats:
    st.caption("No game stats yet.")

# ---------------------------------------------------------------------------
st.subheader("Ratings")
tab_prog, tab_enter = st.tabs(["Progression", "Enter ratings"])
ratings = queries.ratings(conn, pid)
with tab_prog:
    if ratings.empty:
        st.caption("No rating snapshots yet. Add one in **Enter ratings**.")
    else:
        attrs = sorted(ratings.attribute.unique(), key=lambda a: (a != "Overall", a))
        chosen = st.multiselect("Attributes", attrs, default=attrs[: min(5, len(attrs))])
        fig = px.line(ratings[ratings.attribute.isin(chosen)], x="snapshot", y="value", color="attribute",
                      markers=True)
        fig.update_layout(xaxis_title="", yaxis_title="Rating", legend_title_text="")
        st.plotly_chart(fig)
        st.dataframe(ratings.pivot_table(index="attribute", columns="snapshot", values="value", sort=False))

with tab_enter:
    if lineage.empty:
        st.caption("Put the player on a roster first.")
    else:
        year_to_sid = dict(zip(lineage.year, lineage.season_id))
        c1, c2 = st.columns(2)
        year = c1.selectbox("Season", list(year_to_sid)[::-1])
        phase = c2.selectbox("Phase", domain.RATING_PHASES)
        r_sid = int(year_to_sid[year])
        season_row = lineage.set_index("year").loc[year]
        position, archetype = season_row["position"], season_row["archetype"]
        existing = ratings[(ratings.season_id == r_sid) & (ratings.phase == phase)].set_index("attribute")["value"] \
            if not ratings.empty else pd.Series(dtype=int)
        attrs = domain.rating_form_attributes(position, archetype, list(existing.index))
        with st.form(f"ratings_{pid}_{r_sid}_{phase}"):
            arch = domain.find_archetype(position, archetype)
            st.caption(
                (f"★ = ratings that build a {arch.name}'s Overall, listed first. " if arch else
                 "Set an archetype on the Roster page to list its key ratings first. ")
                + f"Key {position} ratings come from `src/dynasty/domain.py` → POSITION_ATTRIBUTES. "
                "Hover the ? for the numbers where a rating changes behavior."
            )
            values = {}
            cols = st.columns(4)
            for i, (attr, is_driver) in enumerate(attrs):
                values[attr] = cols[i % 4].number_input(
                    f"★ {attr}" if is_driver else attr, min_value=0, max_value=99, step=1,
                    value=int(existing[attr]) if attr in existing else None,
                    help=domain.RATING_HELP.get(attr), key=f"r_{pid}_{r_sid}_{phase}_{attr}",
                )
            if st.form_submit_button("Save ratings", type="primary"):
                n = repo.save_ratings(conn, pid, r_sid, phase, values)
                ui.saved(f"Saved {n} ratings for {year} {phase}.")

# ---------------------------------------------------------------------------
st.subheader("Honors")
c1, c2 = st.columns(2)
with c1:
    aw = queries.awards(conn, pid)
    if aw.empty:
        st.caption("No awards yet.")
    else:
        st.dataframe(aw.drop(columns="player"), hide_index=True)
with c2:
    aa = queries.all_americans(conn, pid)
    if aa.empty:
        st.caption("No All-American teams yet.")
    else:
        st.dataframe(aa.drop(columns="player"), hide_index=True)

if not lineage.empty:
    with st.expander("Add an award or All-American selection"):
        year_to_sid = dict(zip(lineage.year, lineage.season_id))
        with st.form(f"award_{pid}"):
            c1, c2, c3 = st.columns(3)
            a_year = c1.selectbox("Season", list(year_to_sid)[::-1], key="aw_year")
            a_name = c2.selectbox("Award", domain.AWARDS, index=None, accept_new_options=True,
                                  placeholder="Pick or type…")
            a_result = c3.selectbox("Result", domain.AWARD_RESULTS)
            if st.form_submit_button("Add award"):
                try:
                    repo.add_award(conn, int(year_to_sid[a_year]), pid, a_name, a_result)
                except ValueError as e:
                    st.error(str(e))
                else:
                    ui.saved("Award added.")
        with st.form(f"aa_{pid}"):
            c1, c2 = st.columns(2)
            aa_year = c1.selectbox("Season", list(year_to_sid)[::-1], key="aa_year")
            aa_team = c2.selectbox("Team", domain.ALL_AMERICAN_TEAMS)
            if st.form_submit_button("Add All-American"):
                pos = lineage.set_index("year").loc[aa_year, "position"]
                repo.add_all_american(conn, int(year_to_sid[aa_year]), pid, aa_team, pos)
                ui.saved("All-American selection added.")
