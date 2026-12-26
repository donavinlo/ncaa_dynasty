# ncaa_dynasty

A personal stat tracker for an NCAA 27 dynasty. It records game results, opponent scouting, team and player box scores, player ratings over time, and awards. It's a local web app that runs on Mac and Windows: Python + SQLite + Streamlit.

> **New:** a phone-friendly web version (React + Supabase, hosted on GitHub Pages) is being built in [web/](web/README.md). It covers seasons, teams and the roster so far; this Streamlit app keeps working until it covers everything. See [docs/migration-plan.md](docs/migration-plan.md).

## Setup (once per machine)

**1. Install uv** (it manages Python and dependencies for you):

- **Mac:** `curl -LsSf https://astral.sh/uv/install.sh | sh`
- **Windows (PowerShell):** `powershell -ExecutionPolicy ByPass -c "irm https://astral.sh/uv/install.ps1 | iex"`

> On Apple Silicon Macs, if `uv --version` says `bad CPU type in executable`, you have an old Intel build. Delete it (`rm ~/.local/bin/uv ~/.local/bin/uvx`) and rerun the install command above.

**2. Install the project's dependencies.** From the repo folder:

```bash
uv sync
```

## Run it

```bash
uv run streamlit run app.py
```

This opens <http://localhost:8501> in your browser. Stop it with `Ctrl+C`.

**Try it with fake data first:**

```bash
uv run python -m dynasty.demo                      # writes data/demo.db
uv run streamlit run app.py -- --db data/demo.db
```

**Run the tests:**

```bash
uv run pytest
```

## First-time workflow

1. **Setup → Teams:** all 138 FBS teams from College Football 27 are already loaded into the 2026 team list, with their conferences. If you coach a school that isn't on the list (a Team Builder school, for example), add it here as a **custom team**. You can add custom opponents, such as FCS teams, here or while entering a game. Edit a team's name or its conference for a given year in the table, and take a team off a year's list under *Remove teams*.
2. **Setup → Seasons:** create your first season and pick the team you coach from the dropdown (type to search).
3. **Roster:** add your players. Each one gets a permanent `player_id`. Then, under **Archetypes** on the same page, pick each player's archetype from his player card. There is one tab per position, and each dropdown lists only that position's archetypes, with what each one is built on. The archetype decides which ratings come first on the ratings form and powers the matchup notes.
4. **Enter game**, for each game:
   - Save the result.
   - Fill in **Opponent scouting** (their rank, SOS, OVRs, offensive and defensive national ranks, style).
   - Below it, fill in their **key players**: passers, rushers, receivers and (optionally) defensive leaders. Each row has name, position, class, OVR, archetype, season-to-date stats entering the game (GP = games played) and, optionally, what that player did against you. Put their leader in row 1. For receivers, enter both the receptions leader and the yards leader. Once a key player has an archetype, **Matchups by archetype** shows which archetypes beat him, which ones he beats, and which of your players have them.
   - Fill in **Team stats** (both sides).
   - Fill in each player stat tab.
5. **Ratings:** on **Player profile → Enter ratings**, save a preseason, midseason and postseason snapshot for each player (OVR plus the key attributes for their position). The ratings that build the player's archetype are marked ★ and listed first. Hover a rating's **?** to see the numbers where it changes behavior (for example Awareness at 70, 80 and 90). **Player progression** uses these snapshots to show in-season gains, year-over-year jumps, and development broken down by dev trait, class, position, archetype or recruit stars.
6. **Next season:** on Setup → Teams, click **Copy all 2026 teams to 2027** and make any realignment edits for 2027. (Creating the season also offers to copy the list.) Then, on Setup → Seasons, create the next year with "carry over" checked. Returning players keep their `player_id`, their class advances (FR → SO, redshirts become RS FR), and seniors are marked graduated. Before you do this, set *Departure* on the roster for anyone drafted or transferring out.

## Where your data lives

Everything is in **one SQLite file**. The default is `data/dynasty.db`, which is git-ignored. SQLite is free, needs no server, and can handle far more data than a dynasty will ever produce. You can open it in [DB Browser for SQLite](https://sqlitebrowser.org/), DBeaver, DuckDB, or `pandas.read_sql`.

**Using the same data on your Mac and Windows PC.** Put the database file in a folder that syncs between both, such as OneDrive, Dropbox, iCloud Drive or Google Drive. Then create a `local_settings.toml` in the repo root on each machine (it's git-ignored, because the path is different on each):

```toml
# Mac
db_path = "~/Library/CloudStorage/OneDrive-Personal/ncaa_dynasty/dynasty.db"
```

```toml
# Windows. Use single quotes so backslashes are taken literally.
db_path = 'C:\Users\you\OneDrive\ncaa_dynasty\dynasty.db'
```

Only run the app on **one machine at a time**, and let the sync finish before you switch machines. Otherwise you can get a conflicting copy of the file. The sidebar shows which database file is open. **Setup → Backup** saves a timestamped snapshot.

The database location is chosen in this order: the `--db` argument, then the `DYNASTY_DB` environment variable, then `local_settings.toml`, then `data/dynasty.db`.

## Project layout

```text
app.py                  Streamlit entry point: sidebar season picker + page navigation
app_pages/              One file per screen (UI only, no SQL)
src/dynasty/
  schema.sql            The data model. Read this first.
  teams_ncaa27.csv      The 138 FBS teams in College Football 27 (2026 conferences)
  domain.py             Positions, stat categories, ratings per position, formulas (passer rating, ...)
  queries.py            All reads → DataFrames (game / season / career aggregation)
  repo.py               All writes (one transaction each)
  analysis.py           Opponent-split analytics + "did we slow their best players"
  checks.py             Data-quality checks shown on the overview page
  demo.py               Fake-data generator
tests/                  pytest: schema↔config drift, formulas, lineage/rollover, aggregation, checks
```

### Data model in brief

- `team` has one row per school, ever: `team_id`, `name`, `is_custom`. `team_season` has one row per team per year: `team_id`, `year`, `conference`. This is the same identity-plus-snapshot pattern as `player` / `player_season`: an opponent keeps one `team_id` across years, and `queries.games` uses the opponent's conference from the year the game was played. The game's team list is `src/dynasty/teams_ncaa27.csv`; it seeds the 2026 list once per database. `queries.teams(conn, year)` returns one year's teams.
- `player` is a person's permanent identity. `player_season` is one row per season they were on your roster, holding position, class, OVR and dev trait. Together these give a player's lineage across seasons.
- `game` holds one row per game. `game_opponent_scouting` is the opponent's profile at kickoff. `team_game_stats` has one row for each side (`my` / `opp`).
- `opp_key_player` holds one row per (game, role, slot), where role is passer / rusher / receiver / defender and slot 1 is their leader. It stores name, position, class, OVR, season-to-date stats, and `vs_*` columns for that player's line against you. `queries.games` flattens the leaders onto each game row as `opp_top_passer_*`, `opp_top_rusher_*`, `opp_top_rec_by_catches_*`, `opp_top_rec_by_yards_*` and so on. `queries.opp_key_players` returns the long table.
- `player_game_<category>` tables hold box scores. Season and career totals are **computed** in `queries.player_stats`, never stored, so they can't drift.
- `player_rating` uses a long format: (player, season, phase, attribute, value). This lets you snapshot any ratings at preseason, midseason or postseason and model progression.

### Adding a stat

1. Add the column to the table in `schema.sql`. For a database that already exists, also run `ALTER TABLE player_game_rushing ADD COLUMN yards_after_contact INTEGER NOT NULL DEFAULT 0;`.
2. Add a matching `StatColumn` in `domain.py`.
3. Run `uv run pytest`. `test_schema.py` fails if the two don't match. The forms, leaderboards and season/career totals pick up the new stat automatically.

## Analytics outside the app

```python
from dynasty import db, queries
conn = db.connect("data/dynasty.db")
games = queries.games(conn)                                   # one wide row per game, scouting + both box scores
qb = queries.player_stats(conn, "passing", "season")          # per player-season with passer rating
opp = queries.opp_key_players(conn)                           # every opponent key player, long format
prog = queries.ovr_progression(conn)                          # per player-season: start/end OVR, gains, YoY
ratings = queries.rating_history(conn)                        # every rating snapshot, long, with roster context
```

Opening an older database moves its `top_passer_*`, `top_rusher_*` and `top_receiver_*` scouting columns into `opp_key_player` automatically.
