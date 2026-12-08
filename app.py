"""Entry point:  uv run streamlit run app.py"""

import streamlit as st

from dynasty import config, queries, ui

st.set_page_config(page_title="Dynasty Tracker", page_icon="🏈", layout="wide")

conn = ui.conn()
seasons = queries.seasons(conn)

with st.sidebar:
    if seasons.empty:
        st.caption("No seasons yet. Start on **Setup**.")
    else:
        ids = seasons["season_id"].tolist()
        labels = dict(zip(ids, seasons["year"].astype(str) + " · " + seasons["my_team"]))
        if "_select_season" in st.session_state:
            st.session_state["season_id"] = st.session_state.pop("_select_season")
        if st.session_state.get("season_id") not in ids:
            st.session_state["season_id"] = ids[-1]
        st.selectbox("Season", ids, format_func=labels.get, key="season_id")
    st.caption(f"Database: `{config.db_path()}`")

pages = {
    "Dashboard": [
        st.Page("app_pages/home.py", title="Season overview", icon="🏠", default=True),
        st.Page("app_pages/opponents.py", title="Opponent analysis", icon="🔍"),
    ],
    "Stats": [
        st.Page("app_pages/player.py", title="Player profile", icon="👤"),
        st.Page("app_pages/progression.py", title="Player progression", icon="📈"),
        st.Page("app_pages/leaders.py", title="Leaders & records", icon="🏆"),
    ],
    "Data entry": [
        st.Page("app_pages/enter_game.py", title="Enter game", icon="📝"),
        st.Page("app_pages/roster.py", title="Roster", icon="📋"),
        st.Page("app_pages/setup.py", title="Setup", icon="⚙️"),
    ],
}

ui.show_flash()
st.navigation(pages).run()
