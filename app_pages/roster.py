import streamlit as st

from dynasty import domain, queries, repo, ui

conn = ui.conn()
season = ui.require_season(conn)
sid = int(season.season_id)
st.title(f"{season.year} {season.my_team} roster")

roster = queries.roster(conn, sid)
prev_sid = queries.previous_season_id(conn, sid)
returners = queries.pending_returners(conn, sid)

if not returners.empty:
    st.info(
        f"**{len(returners)} returning players** from last season aren't on this roster yet. "
        "Carrying them over pre-fills position, jersey, OVR, dev trait, and archetype from last season "
        "and advances their class. Players already on this roster are left untouched."
    )
    with st.expander("Who's coming back"):
        st.dataframe(returners.drop(columns="player_id"), hide_index=True,
                     column_config={"class_year": "Last season", "next_class": "This season"})
    if st.button("Carry over returning players", type="primary"):
        counts = repo.rollover_roster(conn, prev_sid, sid)
        ui.saved(f"Carried over {counts['carried_over']} players; {counts['graduated']} graduated.",
                 f"roster_editor_{sid}")

st.caption(
    "Edit cells directly. **Add** a row at the bottom for a new player (recruit, transfer). "
    "**Delete** a row to take a player off *this season's* roster. Their stats and history stay. "
    "Set *Departure* when someone is drafted or transfers out so they aren't carried into next season."
)

col = st.column_config
edited = st.data_editor(
    roster,
    num_rows="dynamic",
    hide_index=True,
    key=f"roster_editor_{sid}",
    column_order=[
        "player_id", "first_name", "last_name", "position", "jersey", "class_year", "redshirting",
        "overall", "dev_trait", "archetype", "recruit_stars", "hometown", "home_state",
        "acquired_via", "departure_reason",
    ],
    column_config={
        "player_id": col.NumberColumn("ID", disabled=True, help="Permanent player id (lineage across seasons)"),
        "first_name": col.TextColumn("First", required=True),
        "last_name": col.TextColumn("Last", required=True),
        "position": col.SelectboxColumn("Pos", options=domain.POSITIONS, required=True),
        "jersey": col.NumberColumn("#", min_value=0, max_value=99, step=1),
        "class_year": col.SelectboxColumn("Class", options=domain.CLASS_YEARS, required=True),
        "redshirting": col.CheckboxColumn("Redshirting", help="Redshirting THIS season"),
        "overall": col.NumberColumn("OVR", min_value=0, max_value=99, step=1),
        "dev_trait": col.SelectboxColumn("Dev", options=domain.DEV_TRAITS),
        "archetype": col.TextColumn("Archetype"),
        "recruit_stars": col.NumberColumn("Stars", min_value=1, max_value=5, step=1),
        "hometown": col.TextColumn("Hometown"),
        "home_state": col.TextColumn("State"),
        "acquired_via": col.SelectboxColumn("Acquired", options=domain.ACQUIRED_VIA),
        "departure_reason": col.SelectboxColumn("Departure", options=domain.DEPARTURE_REASONS),
    },
)

if st.button("Save roster", type="primary"):
    try:
        counts = repo.save_roster(conn, sid, edited, roster["player_id"].tolist())
    except ValueError as e:
        st.error(str(e))
    else:
        ui.saved(
            f"Roster saved: {counts['added']} added, {counts['updated']} updated, {counts['removed']} removed.",
            f"roster_editor_{sid}",
        )

# Re-attach a player who already exists (keeps the same player_id, so lineage stays intact).
others = queries.players(conn)
others = others[~others.player_id.isin(roster.player_id)]
if not others.empty:
    with st.expander("Add a returning player who isn't on this roster"):
        def _years(r):
            return "" if r.first_year is None or r.first_year != r.first_year else f", {int(r.first_year)}-{int(r.last_year)}"

        labels = {int(r.player_id): f"{r['name']} ({r.position or '?'}{_years(r)})" for _, r in others.iterrows()}
        # Outside the form so the fields below re-fill as soon as you pick someone.
        pid = st.selectbox("Player", list(labels), format_func=labels.get)
        d = queries.returning_defaults(conn, pid, sid)
        st.caption("Pre-filled from their most recent season (class advanced). Adjust anything that changed."
                   if d else "No earlier season on file, so fill these in.")

        def _idx(options, value):
            return options.index(value) if value in options else None

        with st.form(f"add_existing_{pid}"):
            c = st.columns(6)
            pos = c[0].selectbox("Position", domain.POSITIONS, index=_idx(domain.POSITIONS, d.get("position")))
            cls = c[1].selectbox("Class", domain.CLASS_YEARS, index=_idx(domain.CLASS_YEARS, d.get("class_year")))
            jersey = c[2].number_input("Jersey", min_value=0, max_value=99, step=1, value=d.get("jersey"))
            ovr = c[3].number_input("OVR", min_value=0, max_value=99, step=1, value=d.get("overall"))
            dev = c[4].selectbox("Dev trait", domain.DEV_TRAITS, index=_idx(domain.DEV_TRAITS, d.get("dev_trait")))
            arch = c[5].text_input("Archetype", value=d.get("archetype") or "")
            if st.form_submit_button("Add to roster"):
                if pos is None or cls is None:
                    st.error("Position and class are required.")
                else:
                    repo.add_player_season(conn, pid, sid, pos, cls, jersey, ovr, dev, arch)
                    ui.saved(f"Added {labels[pid]}.", f"roster_editor_{sid}")
