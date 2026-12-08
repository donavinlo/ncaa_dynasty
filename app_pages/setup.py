import pandas as pd
import streamlit as st

from dynasty import config, db, queries, repo, ui

conn = ui.conn()
st.title("Setup")

tab_teams, tab_seasons, tab_backup = st.tabs(["Teams", "Seasons", "Backup"])

with tab_teams:
    teams = queries.teams(conn)
    catalog_n = int((teams.is_custom == 0).sum())
    st.caption(
        f"All {catalog_n} FBS teams from College Football 27 are preloaded. Add a **custom team** for anything "
        "else: a Team Builder school, an FCS opponent, or a renamed program. You can also add opponents on the "
        "fly when entering a game."
    )
    with st.form("add_team", clear_on_submit=True):
        st.markdown("**Add a custom team**")
        c1, c2, c3 = st.columns(3)
        name = c1.text_input("Team name")
        conferences = sorted(teams.conference.dropna().unique())
        conference = c2.selectbox("Conference (optional)", conferences, index=None, accept_new_options=True,
                                  placeholder="Pick or type…")
        latest_year = queries.seasons(conn).year.max()
        year = c3.number_input("First season", min_value=2000, max_value=2200, step=1,
                               value=int(latest_year) if pd.notna(latest_year) else db.TEAM_CATALOG_YEAR)
        if st.form_submit_button("Add team"):
            if clean_name := (name or "").strip():
                if clean_name in set(teams.name):
                    st.error(f"{clean_name} already exists.")
                else:
                    repo.add_team(conn, clean_name, conference, year=year, is_custom=True)
                    ui.saved(f"Added {clean_name}.")
            else:
                st.error("Team name is required.")

    c1, c2 = st.columns([1, 2])
    which = c1.segmented_control("Show", ["All", "Custom", "College Football 27"], default="All")
    search = c2.text_input("Search", placeholder="Team or conference", label_visibility="collapsed")
    view = teams
    if which == "Custom":
        view = view[view.is_custom == 1]
    elif which == "College Football 27":
        view = view[view.is_custom == 0]
    if search:
        hit = view.name.str.contains(search, case=False) | view.conference.fillna("").str.contains(search, case=False)
        view = view[hit]
    st.caption(f"{len(view)} teams")
    edited = st.data_editor(
        view.assign(is_custom=view.is_custom.astype(bool)), hide_index=True, disabled=["team_id", "is_custom"],
        key=f"teams_editor_{which}_{search}",
        column_config={
            "team_id": st.column_config.NumberColumn("ID", format="%d"),
            "name": st.column_config.TextColumn("Team", required=True),
            "year": st.column_config.NumberColumn("Year", format="%d", step=1, required=True),
            "conference": st.column_config.TextColumn("Conference"),
            "is_custom": st.column_config.CheckboxColumn("Custom"),
        },
    )
    if st.button("Save team edits"):
        try:
            repo.update_teams(conn, edited)
        except Exception as e:  # noqa: BLE001 — surface DB errors (e.g. duplicate name) in the UI
            st.error(str(e))
        else:
            ui.saved("Teams saved.", f"teams_editor_{which}_{search}")

with tab_seasons:
    teams = queries.teams(conn)
    seasons = queries.seasons(conn)
    if teams.empty:
        st.info("Add your team on the **Teams** tab first.")
    else:
        names = queries.team_labels(conn)
        last = seasons.iloc[-1] if not seasons.empty else None
        with st.form("new_season"):
            st.subheader("Start a season")
            c1, c2, c3 = st.columns(3)
            year = c1.number_input("Year", min_value=2000, max_value=2200, step=1,
                                   value=int(last.year) + 1 if last is not None else 2026)
            team_ids = teams.team_id.tolist()
            default_idx = team_ids.index(int(last.my_team_id)) if last is not None else None
            my_team = c2.selectbox("Team you coach", team_ids, index=default_idx, format_func=names.get,
                                   placeholder="Type to search…")
            coach = c3.text_input("Head coach", value=(last.head_coach or "") if last is not None else "")
            carry = st.checkbox(
                "Carry over returning players from the previous season (classes advance, seniors graduate)",
                value=True, disabled=last is None,
            )
            if st.form_submit_button("Create season", type="primary"):
                if my_team is None:
                    st.error("Pick the team you coach.")
                else:
                    try:
                        sid = repo.create_season(conn, year, my_team, coach)
                    except Exception as e:  # noqa: BLE001
                        st.error(f"Couldn't create season (does {year} already exist?): {e}")
                    else:
                        msg = f"Season {year} created."
                        if carry and last is not None:
                            counts = repo.rollover_roster(conn, int(last.season_id), sid)
                            msg += (f" Carried over {counts['carried_over']} players; "
                                    f"{counts['graduated']} graduated.")
                        ui.select_season_next_run(sid)
                        ui.saved(msg)

        if not seasons.empty:
            st.subheader("Seasons")
            edited = st.data_editor(
                seasons, hide_index=True, key="seasons_editor",
                disabled=["season_id", "year", "my_team_id", "my_team"],
                column_config={
                    "season_id": None, "my_team_id": None,
                    "year": st.column_config.NumberColumn("Year", format="%d"),
                    "final_rank": st.column_config.NumberColumn("Final AP rank", min_value=1, max_value=25, step=1),
                },
            )
            if st.button("Save season edits"):
                repo.update_seasons(conn, edited)
                ui.saved("Seasons saved.", "seasons_editor")

with tab_backup:
    st.write(f"Your data lives in one file: `{config.db_path()}`")
    st.caption("Backups are timestamped copies written to a `backups` folder next to it.")
    if st.button("Back up now"):
        dest = db.backup(conn, config.db_path().parent / "backups")
        st.success(f"Backed up to `{dest}`")
