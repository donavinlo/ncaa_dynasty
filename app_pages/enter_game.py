import pandas as pd
import streamlit as st

from dynasty import analysis, domain, queries, repo, ui

conn = ui.conn()
season = ui.require_season(conn)
sid = int(season.season_id)
my_team_id = int(season.my_team_id)
st.title(f"Enter game · {season.year}")

# ---------------------------------------------------------------------------
# Pick a game
# ---------------------------------------------------------------------------
games = queries.games(conn, sid)
game_ids = [None] + games["game_id"].astype(int).tolist()
labels = {None: "➕ New game"}
for _, g in games.iterrows():
    at = {"home": "vs", "away": "@", "neutral": "vs (N)"}[g.location]
    score = f"{g.result} {int(g.my_score)}-{int(g.opp_score)}" if pd.notna(g.result) else "not played"
    labels[int(g.game_id)] = f"Week {g.week}: {at} {g.opponent} ({score})"

if "_select_game" in st.session_state:
    st.session_state["game_pick"] = st.session_state.pop("_select_game")
if st.session_state.get("game_pick") not in game_ids:
    st.session_state["game_pick"] = None
game_id = st.selectbox("Game", game_ids, format_func=labels.get, key="game_pick")

# ---------------------------------------------------------------------------
# Game header (result)
# ---------------------------------------------------------------------------
teams = queries.teams(conn, int(season.year))
if teams[teams.team_id != my_team_id].empty:
    st.warning(f"There's no {season.year} team list yet. Copy one on **Setup → Teams**. "
               "Showing every team for now.")
    teams = queries.all_teams(conn)
opps = teams[teams.team_id != my_team_id]
opp_names = {int(r.team_id): queries.team_label(r) for _, r in opps.iterrows()}
g = queries.game(conn, game_id) if game_id else {}
next_week = int(games.week.max()) + 1 if not games.empty else 1


def _index(options, value):
    return options.index(value) if value in options else None


with st.form(f"game_form_{game_id}"):
    c = st.columns(4)
    week = c[0].number_input("Week", min_value=0, max_value=25, step=1, value=g.get("week", min(next_week, 25)))
    opp_options = list(opp_names)
    opp = c[1].selectbox("Opponent", opp_options, index=_index(opp_options, g.get("opponent_team_id")),
                         format_func=opp_names.get, placeholder="Type to search…")
    new_opp = c[1].text_input("…or add a custom opponent", placeholder="e.g. an FCS team")
    location = c[2].selectbox("Location", domain.LOCATIONS, index=_index(domain.LOCATIONS, g.get("location", "home")))
    weather = c[2].selectbox("Weather", domain.WEATHER, index=_index(domain.WEATHER, g.get("weather")),
                             placeholder="Not recorded")
    game_type = c[3].selectbox("Game type", domain.GAME_TYPES,
                               index=_index(domain.GAME_TYPES, g.get("game_type", "regular")))
    is_conf = c[3].checkbox("Conference game", value=bool(g.get("is_conference_game", 0)))
    is_rival = c[3].checkbox("Rivalry game", value=bool(g.get("is_rivalry_game", 0)))

    c = st.columns(4)
    my_score = c[0].number_input(f"{season.my_team} score", min_value=0, step=1, value=g.get("my_score"),
                                 placeholder="blank = not played")
    opp_score = c[1].number_input("Opponent score", min_value=0, step=1, value=g.get("opp_score"))
    overtimes = c[2].number_input("Overtimes", min_value=0, max_value=10, step=1, value=g.get("overtimes", 0))
    my_rank = c[3].number_input("Your AP rank going in", min_value=1, max_value=25, step=1,
                                value=g.get("my_rank"), placeholder="blank = unranked")
    notes = st.text_input("Notes", value=g.get("notes") or "")
    submitted = st.form_submit_button("Save game", type="primary")

if submitted:
    opp_id = repo.add_team(conn, new_opp, year=int(season.year)) if new_opp.strip() else opp
    if opp_id is None:
        st.error("Pick an opponent or type a new one.")
    else:
        try:
            gid = repo.save_game(conn, sid, {
                "week": week, "opponent_team_id": opp_id, "location": location, "game_type": game_type,
                "is_conference_game": is_conf, "is_rivalry_game": is_rival, "weather": weather, "my_score": my_score, "opp_score": opp_score,
                "overtimes": overtimes, "my_rank": my_rank, "notes": notes,
            }, game_id)
        except Exception as e:  # noqa: BLE001
            st.error(f"Couldn't save. Is there already a game in week {week}? ({e})")
        else:
            st.session_state["_select_game"] = gid
            ui.saved("Game saved.")

if game_id is None:
    st.info("Save the game first, then you can enter scouting, team, and player stats.")
    st.stop()

# ---------------------------------------------------------------------------
# Detail tabs
# ---------------------------------------------------------------------------
cat_list = list(domain.CATEGORIES.values())
tabs = st.tabs(["Opponent scouting", "Team stats", *[c.label for c in cat_list]])

# --- Opponent scouting ------------------------------------------------------
with tabs[0]:
    sc = queries.scouting(conn, game_id)
    st.caption("The opponent's numbers **entering** this game (season to date), from the schedule/stats screens.")
    with st.form(f"scouting_{game_id}"):
        values = {}
        groups: dict[str, list[domain.Field]] = {}
        for f in domain.SCOUTING_FIELDS:
            groups.setdefault(f.group, []).append(f)
        for group, fields in groups.items():
            st.markdown(f"**{group}**")
            cols = st.columns(6)
            for col, f in zip(cols, fields):
                current = sc.get(f.name)
                key = f"sc_{game_id}_{f.name}"
                if f.kind == "int":
                    values[f.name] = col.number_input(f.label, min_value=0, step=1, value=current, key=key)
                elif f.kind == "text":
                    values[f.name] = col.text_input(f.label, value=current or "", key=key)
                else:
                    options = domain.OFFENSE_STYLES if f.kind == "offense_style" else domain.DEFENSE_STYLES
                    if current and current not in options:
                        options = [*options, current]
                    values[f.name] = col.selectbox(
                        f.label, options, index=_index(options, current), key=key,
                        accept_new_options=True, placeholder="Pick or type…",
                    )
        if st.form_submit_button("Save scouting", type="primary"):
            try:
                repo.save_scouting(conn, game_id, values)
            except Exception as e:  # noqa: BLE001
                st.error(f"Couldn't save: {e}")
            else:
                ui.saved("Scouting saved.")

    st.markdown("#### Key players")
    st.caption(
        "Season-to-date numbers **entering** the game (GP = games played), plus what they did **vs us** "
        "in this game (optional, from the box score). Row order = slot, so put their leader first. "
        "Add each player's **archetype** to get matchup notes below."
    )
    kp = queries.opp_key_players(conn, game_id)
    for role in domain.OPP_ROLES.values():
        cur = kp[kp.role == role.key]
        cols = [*domain.OPP_PLAYER_ID_COLS, *role.stat_cols]
        df = cur[cols].reset_index(drop=True) if not cur.empty else pd.DataFrame(
            [{c: None for c in cols} for _ in range(role.default_rows)])
        for c in ["name", "position", "class_year", "archetype"]:
            df[c] = df[c].astype(object)
        arch_options = list(dict.fromkeys(a.name for pos in role.positions for a in domain.archetypes_for(pos)))
        arch_options += sorted(set(df["archetype"].dropna()) - set(arch_options))
        for c in ["overall", *role.stat_cols]:
            df[c] = pd.to_numeric(df[c], errors="coerce").astype(float)
        editor_key = f"opp_{role.key}_{game_id}"
        with st.form(f"form_{editor_key}"):
            st.markdown(f"**{role.label}** · {role.help}")
            edited = st.data_editor(
                df, num_rows="dynamic", hide_index=True, key=editor_key,
                column_config={
                    "name": st.column_config.TextColumn("Name", width="medium"),
                    "position": st.column_config.SelectboxColumn("Pos", options=list(role.positions)),
                    "class_year": st.column_config.SelectboxColumn("Class", options=domain.CLASS_YEARS),
                    "overall": st.column_config.NumberColumn("OVR", min_value=0, max_value=99, step=1, format="%d"),
                    "archetype": st.column_config.SelectboxColumn("Archetype", options=arch_options),
                    **{c: st.column_config.NumberColumn(
                        domain.OPP_PLAYER_STATS[c].label,
                        step=0.5 if domain.OPP_PLAYER_STATS[c].is_float else 1,
                        format="%.1f" if domain.OPP_PLAYER_STATS[c].is_float else "%d")
                       for c in role.stat_cols},
                },
            )
            if st.form_submit_button(f"Save {role.label.lower()}"):
                try:
                    n = repo.replace_opp_key_players(conn, game_id, role.key, edited)
                except Exception as e:  # noqa: BLE001
                    st.error(f"Couldn't save: {e}")
                else:
                    ui.saved(f"Saved {n} opponent {role.label.lower()}.", editor_key)

    st.markdown("#### Matchups by archetype")
    board = analysis.matchup_board(queries.opp_key_players(conn, game_id), queries.roster(conn, sid))
    if board.empty:
        st.caption("Give their key players an archetype above (and your players one on the **Roster** page) to see "
                   "who wins each matchup. Notes come from the CFB 27 ratings paper; they are tendencies at "
                   "similar Overalls, so a large ratings gap still wins.")
    else:
        st.caption("**Counters** = archetypes that win against him, and your players who have one. "
                   "**He beats** = archetypes he wins against, and your players at risk. "
                   "These are tendencies at similar Overalls; a large ratings gap still wins.")
        for (role_key, slot), notes in board.groupby(["role", "slot"], sort=False):
            first = notes.iloc[0]
            ovr = "" if pd.isna(first.overall) else f" · {int(first.overall)} OVR"
            with st.expander(f"{first['name']} · {first.position} {first.archetype}{ovr}", expanded=True):
                for n in notes.itertuples():
                    st.markdown(f"- {n.note}" + (f" *{n.why}.*" if n.why else ""))
                    if n.counters:
                        st.markdown(f"  - Counters: {n.counters} → "
                                    + (f"**{n.your_counters}**" if n.your_counters else "none on your roster"))
                    if n.he_beats:
                        st.markdown(f"  - He beats: {n.he_beats} → "
                                    + (f"at risk: **{n.your_at_risk}**" if n.your_at_risk else "none on your roster"))

# --- Team stats ---------------------------------------------------------------
with tabs[1]:
    ts = queries.team_stats(conn, game_id)
    df = pd.DataFrame({
        "stat": [label for _, label in domain.TEAM_STATS],
        "my": [ts["my"].get(name) for name, _ in domain.TEAM_STATS],
        "opp": [ts["opp"].get(name) for name, _ in domain.TEAM_STATS],
    })
    df["my"] = pd.to_numeric(df["my"], errors="coerce")
    df["opp"] = pd.to_numeric(df["opp"], errors="coerce")
    editor_key = f"team_stats_{game_id}"
    with st.form(f"team_form_{game_id}"):
        edited = st.data_editor(
            df, hide_index=True, disabled=["stat"], key=editor_key, height=35 * (len(df) + 1) + 3,
            column_config={
                "stat": st.column_config.TextColumn("Stat"),
                "my": st.column_config.NumberColumn(season.my_team, step=1, format="%d"),
                "opp": st.column_config.NumberColumn("Opponent", step=1, format="%d"),
            },
        )
        c1, c2 = st.columns(2)
        my_top = c1.text_input("Your time of possession (MM:SS)",
                               value=domain.format_mmss(ts["my"].get("possession_seconds")))
        opp_top = c2.text_input("Opponent time of possession (MM:SS)",
                                value=domain.format_mmss(ts["opp"].get("possession_seconds")))
        if st.form_submit_button("Save team stats", type="primary"):
            try:
                tops = {"my": domain.parse_mmss(my_top), "opp": domain.parse_mmss(opp_top)}
                for side in ("my", "opp"):
                    data = {name: edited.loc[i, side] for i, (name, _) in enumerate(domain.TEAM_STATS)}
                    repo.save_team_stats(conn, game_id, side, data, tops[side])
            except Exception as e:  # noqa: BLE001
                st.error(f"Couldn't save: {e}")
            else:
                ui.saved("Team stats saved.", editor_key)

# --- Player box scores ------------------------------------------------------
label_to_id = queries.roster_labels(conn, sid)
for tab, cat in zip(tabs[2:], cat_list):
    with tab:
        if not label_to_id:
            st.warning("Add players on the **Roster** page before entering player stats.")
            continue
        existing = queries.player_game_stats(conn, cat.key, game_id)
        id_to_label = {v: k for k, v in label_to_id.items()}
        options = dict(label_to_id)
        for _, r in existing.iterrows():  # a player who was later removed from the roster
            if int(r.player_id) not in id_to_label:
                lbl = f"{r['name']} (not on roster)"
                id_to_label[int(r.player_id)] = lbl
                options[lbl] = int(r.player_id)
        df = existing.assign(player=existing.player_id.map(id_to_label))[["player", *cat.column_names]]
        df["player"] = df["player"].astype(object)
        for c in cat.column_names:
            df[c] = pd.to_numeric(df[c], errors="coerce").astype(float)

        editor_key = f"{cat.key}_{game_id}"
        with st.form(f"form_{editor_key}"):
            edited = st.data_editor(
                df, num_rows="dynamic", hide_index=True, key=editor_key,
                column_config={
                    "player": st.column_config.SelectboxColumn("Player", options=list(options), required=True,
                                                               width="large"),
                    **{c.name: st.column_config.NumberColumn(
                        c.label, step=0.5 if c.is_float else 1, format="%.1f" if c.is_float else "%d")
                       for c in cat.columns},
                },
            )
            st.caption("Blank cells count as 0. Add a row per player with stats in this category.")
            if st.form_submit_button(f"Save {cat.label.lower()}", type="primary"):
                rows = edited.dropna(subset=["player"]).assign(player_id=lambda d: d.player.map(options))
                try:
                    n = repo.replace_player_game_stats(conn, cat.key, game_id, rows)
                except Exception as e:  # noqa: BLE001
                    st.error(f"Couldn't save: {e}")
                else:
                    ui.saved(f"Saved {n} {cat.label.lower()} rows.", editor_key)

# ---------------------------------------------------------------------------
with st.expander("Delete this game"):
    st.warning("Deletes the game and every stat entered for it.")
    if st.button("Delete game", type="secondary"):
        repo.delete_game(conn, game_id)
        st.session_state["_select_game"] = None
        ui.saved("Game deleted.")
