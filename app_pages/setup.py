import pandas as pd
import streamlit as st

from dynasty import config, db, queries, repo, ui

conn = ui.conn()
st.title("Setup")

tab_teams, tab_seasons, tab_backup = st.tabs(["Teams", "Seasons", "Backup"])

with tab_teams:
    st.caption(
        "Each year has its own team list. The 138 FBS teams from College Football 27 are preloaded for "
        f"{db.TEAM_CATALOG_YEAR}. When a season ends, copy the list to the next year, then edit conferences "
        "or add teams for realignment. A team keeps one ID across years, so its history stays linked."
    )
    years = queries.team_years(conn)
    season_years = queries.seasons(conn).year.astype(int).tolist()
    latest = max(years) if years else db.TEAM_CATALOG_YEAR

    # --- Copy a year's list forward ------------------------------------------
    with st.container(border=True):
        st.markdown("**Copy teams to a new year**")
        c1, c2, c3 = st.columns([1, 1, 1], vertical_alignment="bottom")
        from_year = c1.selectbox("From", years[::-1], key="copy_from") if years else None
        to_year = c2.number_input("To", min_value=2000, max_value=2200, step=1, value=latest + 1, key="copy_to")
        if c3.button(f"Copy all {from_year} teams to {int(to_year)}", type="primary", disabled=from_year is None):
            try:
                n = repo.copy_teams_to_year(conn, from_year, int(to_year))
            except ValueError as e:
                st.error(str(e))
            else:
                st.session_state["teams_year"] = int(to_year)
                ui.saved(f"Copied {n} teams to {int(to_year)}." if n else f"{int(to_year)} already had every team.")

    # --- Pick a year to view / edit -------------------------------------------
    if years and st.session_state.get("teams_year") not in years:
        st.session_state["teams_year"] = latest
    year = st.segmented_control("Year", years, key="teams_year") if years else latest
    year = year or latest
    teams = queries.teams(conn, year)

    with st.form("add_team", clear_on_submit=True):
        st.markdown(f"**Add a custom team to {year}**")
        st.caption("A Team Builder school, an FCS opponent, or a program new to the game. "
                   "Typing the name of an existing team adds that team to this year instead.")
        c1, c2 = st.columns(2)
        name = c1.text_input("Team name")
        conferences = sorted(queries.teams(conn).conference.dropna().unique())
        conference = c2.selectbox("Conference (optional)", conferences, index=None, accept_new_options=True,
                                  placeholder="Pick or type…")
        if st.form_submit_button("Add team"):
            if (name or "").strip():
                repo.add_team(conn, name, conference, year=year, is_custom=True)
                ui.saved(f"Added {name.strip()} to {year}.")
            else:
                st.error("Team name is required.")

    st.markdown(f"**Edit {year} teams**")
    c1, c2 = st.columns([1, 2])
    which = c1.segmented_control("Show", ["All", "Custom", "Game teams"], default="All", key="teams_which")
    search = c2.text_input("Search", placeholder="Team or conference", label_visibility="collapsed")
    view = teams
    if which == "Custom":
        view = view[view.is_custom == 1]
    elif which == "Game teams":
        view = view[view.is_custom == 0]
    if search:
        hit = view.name.str.contains(search, case=False) | view.conference.fillna("").str.contains(search, case=False)
        view = view[hit]
    st.caption(f"{len(view)} of {len(teams)} teams. Renaming a team renames it in every year; "
               f"a conference change applies to {year} only.")
    editor_key = f"teams_editor_{year}_{which}_{search}"
    edited = st.data_editor(
        view.assign(is_custom=view.is_custom.astype(bool)), hide_index=True, key=editor_key,
        disabled=["team_id", "year", "is_custom"],
        column_config={
            "team_id": st.column_config.NumberColumn("ID", format="%d"),
            "name": st.column_config.TextColumn("Team", required=True),
            "year": None,
            "conference": st.column_config.SelectboxColumn("Conference", options=conferences),
            "is_custom": st.column_config.CheckboxColumn("Custom"),
        },
    )
    if st.button("Save team edits"):
        try:
            repo.update_teams(conn, edited)
        except Exception as e:  # noqa: BLE001 — surface DB errors (e.g. duplicate name) in the UI
            st.error(f"Couldn't save: {e}")
        else:
            ui.saved("Teams saved.", editor_key)

    with st.expander(f"Remove teams from {year}"):
        st.caption(f"Takes them off the {year} list only. Teams you coach or played in {year} can't be removed.")
        labels = {int(r.team_id): queries.team_label(r) for _, r in teams.iterrows()}
        to_remove = st.multiselect("Teams", list(labels), format_func=labels.get, placeholder="Type to search…")
        if st.button("Remove", disabled=not to_remove):
            errors = []
            for tid in to_remove:
                try:
                    repo.remove_team_from_year(conn, tid, year)
                except ValueError as e:
                    errors.append(str(e))
            if errors:
                st.error("\n\n".join(errors))
            else:
                ui.saved(f"Removed {len(to_remove)} team(s) from {year}.")

with tab_seasons:
    teams = queries.all_teams(conn)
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
            team_years = queries.team_years(conn)
            copy_from = max(team_years) if team_years else None
            copy_teams = st.checkbox(
                f"Copy the {copy_from} team list to this year (skips teams already on it)",
                value=True, disabled=copy_from is None,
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
                        if copy_teams and copy_from is not None and copy_from != year:
                            msg += f" Copied {repo.copy_teams_to_year(conn, copy_from, year)} teams."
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
