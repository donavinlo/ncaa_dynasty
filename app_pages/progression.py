import pandas as pd
import plotly.express as px
import streamlit as st

from dynasty import domain, queries, ui

# Categorical hues in a fixed order (never cycled): one per selected player, max 8.
SERIES = ["#257de0", "#f47230", "#00b894", "#f2a600", "#ee7fac", "#008a17", "#6a4ce2", "#ec4647"]
BAR = SERIES[0]

conn = ui.conn()
st.title("Player progression")
st.caption(
    "OVR and ratings over time for everyone who has been on your roster. More snapshots give finer "
    "progression: enter preseason, midseason and postseason ratings on **Player profile → Enter ratings**."
)

prog = queries.ovr_progression(conn)
if prog.empty:
    st.info("Add players on the **Roster** page first.")
    st.stop()

# --- Filters (one row) ------------------------------------------------------
c1, c2, c3, c4 = st.columns(4)
groups = sorted(prog.position_group.dropna().unique())
chosen_groups = c1.multiselect("Position group", groups, placeholder="All")
years = sorted(prog.year.unique())
chosen_years = c2.multiselect("Seasons", years, default=years)
traits = [t for t in domain.DEV_TRAITS if t in set(prog.dev_trait)]
chosen_traits = c3.multiselect("Dev trait", traits, placeholder="All")
archetypes = sorted(prog.archetype_label.dropna().unique())
chosen_archetypes = c4.multiselect("Archetype", archetypes, placeholder="All")

f = prog[prog.year.isin(chosen_years)]
if chosen_groups:
    f = f[f.position_group.isin(chosen_groups)]
if chosen_traits:
    f = f[f.dev_trait.isin(chosen_traits)]
if chosen_archetypes:
    f = f[f.archetype_label.isin(chosen_archetypes)]
if f.empty:
    st.caption("No players match these filters.")
    st.stop()

# --- Biggest movers ---------------------------------------------------------
st.subheader("Player-seasons")
st.caption("start = preseason snapshot (else roster OVR) · end = latest snapshot that season · "
           "YoY = change in start OVR from the previous season.")
cols = ["player", "year", "position", "archetype", "class_year", "dev_trait", "recruit_stars", "start_ovr",
        "ovr_midseason",
        "end_ovr", "in_season_gain", "yoy_change", "career_gain"]
st.dataframe(
    f[cols].sort_values(["in_season_gain", "end_ovr"], ascending=False), hide_index=True,
    column_config={
        "year": st.column_config.NumberColumn("Year", format="%d"),
        "recruit_stars": st.column_config.NumberColumn("★", format="%d"),
        "start_ovr": st.column_config.NumberColumn("Start OVR", format="%d"),
        "ovr_midseason": st.column_config.NumberColumn("Mid OVR", format="%d"),
        "end_ovr": st.column_config.NumberColumn("End OVR", format="%d"),
        "in_season_gain": st.column_config.NumberColumn("In-season +/-", format="%+d"),
        "yoy_change": st.column_config.NumberColumn("YoY +/-", format="%+d"),
        "career_gain": st.column_config.NumberColumn("Career +/-", format="%+d"),
    },
)

# --- Who develops fastest? -------------------------------------------------
st.subheader("What drives development?")
dims = {"Dev trait": "dev_trait", "Class": "class_year", "Position group": "position_group",
        "Archetype": "archetype_label", "Recruit stars": "recruit_stars", "Season on roster": "season_number",
        "Year": "year"}
c1, c2 = st.columns(2)
dim_label = c1.selectbox("Group by", list(dims))
metric_label = c2.selectbox("Measure", ["In-season gain", "Year-over-year change"])
metric = {"In-season gain": "in_season_gain", "Year-over-year change": "yoy_change"}[metric_label]
dim = dims[dim_label]
agg = (f.dropna(subset=[metric]).assign(**{dim: lambda d: d[dim].astype("string").fillna("Unknown")})
       .groupby(dim)[metric].agg(avg="mean", players="count").reset_index())
if agg.empty:
    st.caption("Needs at least two OVR values per player (two snapshots, or two seasons).")
else:
    order = {"dev_trait": domain.DEV_TRAITS, "class_year": domain.CLASS_YEARS}.get(dim)
    if order:
        agg[dim] = pd.Categorical(agg[dim], categories=[*order, "Unknown"], ordered=True)
    agg = agg.sort_values(dim)
    agg["avg"] = agg["avg"].round(1)
    fig = px.bar(agg.astype({dim: str}), x=dim, y="avg", text="players", color_discrete_sequence=[BAR],
                 labels={dim: dim_label, "avg": f"Avg {metric_label.lower()} (OVR)", "players": "Player-seasons"})
    fig.update_traces(texttemplate="n=%{text}", textposition="outside", marker_cornerradius=4)
    fig.update_layout(bargap=0.4)
    st.plotly_chart(fig)

# --- Individual trajectories -----------------------------------------------
st.subheader("Trajectories")
history = queries.rating_history(conn)
f_ids = set(f.player_id)
latest = f.sort_values("year").drop_duplicates("player_id", keep="last").sort_values("end_ovr", ascending=False)
labels = {int(r.player_id): f"{r.player} · {r.position}" for _, r in latest.iterrows()}
picked = st.multiselect("Players (up to 8)", list(labels), default=list(labels)[:5], format_func=labels.get,
                        max_selections=len(SERIES))

attrs = ["Overall"]
if not history.empty:
    h = history[history.player_id.isin(f_ids)]
    attrs = sorted(h.attribute.unique(), key=lambda a: (a != "Overall", a)) or ["Overall"]
attribute = st.selectbox("Rating", attrs)

if picked:
    if attribute == "Overall":
        # Season-level OVR works even without rating snapshots.
        pts = f[f.player_id.isin(picked)].melt(
            id_vars=["player_id", "player", "year"], value_vars=["start_ovr", "end_ovr"], var_name="point",
            value_name="value").dropna(subset=["value"])
        pts["order"] = pts.year * 10 + pts.point.map({"start_ovr": 0, "end_ovr": 2})
        pts["snapshot"] = pts.year.astype(str) + pts.point.map({"start_ovr": " start", "end_ovr": " end"})
        pts = pts.sort_values("order").drop_duplicates(["player_id", "snapshot"])
    else:
        pts = history[(history.player_id.isin(picked)) & (history.attribute == attribute)].rename(
            columns={"snapshot_order": "order"}).sort_values("order")
    if pts.empty:
        st.caption(f"No {attribute} values for these players yet.")
    else:
        pts["label"] = pts.player_id.map(labels)
        x_order = pts.drop_duplicates("snapshot").sort_values("order").snapshot.tolist()
        fig = px.line(pts, x="snapshot", y="value", color="label", markers=True,
                      category_orders={"snapshot": x_order, "label": [labels[i] for i in picked]},
                      color_discrete_sequence=SERIES, labels={"snapshot": "", "value": attribute, "label": ""})
        fig.update_traces(line_width=2, marker_size=8)
        fig.update_layout(hovermode="x unified")
        st.plotly_chart(fig)

with st.expander("Raw data for your own models"):
    st.caption("`queries.ovr_progression(conn)` and `queries.rating_history(conn)` return these frames.")
    st.download_button("Download player-season progression (CSV)", prog.to_csv(index=False),
                       "ovr_progression.csv", "text/csv")
    if not history.empty:
        st.download_button("Download all rating snapshots (CSV)", history.to_csv(index=False),
                           "rating_history.csv", "text/csv")
