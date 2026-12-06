# ncaa_dynasty

A personal stat tracker for an NCAA 27 dynasty. It records game results, opponent scouting, team and player box scores, player ratings over time, and awards. It's a local web app that runs on Mac and Windows: Python + SQLite + Streamlit.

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

1. **Setup → Teams:** add your school. You can add opponents here or while entering a game.
2. **Setup → Seasons:** create your first season and pick the team you coach.
3. **Roster:** add your players. Each one gets a permanent `player_id`.
4. **Enter game**, for each game:
   - Save the result.
   - Fill in **Opponent scouting** (their rank, SOS, OVRs, offensive and defensive national ranks, style, and top passer/rusher/receiver entering the game).
   - Fill in **Team stats** (both sides).
   - Fill in each player stat tab.
5. **Next season:** on Setup → Seasons, create the next year with "carry over" checked. Returning players keep their `player_id`, their class advances (FR → SO, redshirts become RS FR), and seniors are marked graduated. Before you do this, set *Departure* on the roster for anyone drafted or transferring out.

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
  domain.py             Positions, stat categories, ratings per position, formulas (passer rating, ...)
  queries.py            All reads → DataFrames (game / season / career aggregation)
  repo.py               All writes (one transaction each)
  analysis.py           Opponent-split analytics
  checks.py             Data-quality checks shown on the overview page
  demo.py               Fake-data generator
tests/                  pytest: schema↔config drift, formulas, lineage/rollover, aggregation, checks
```

### Data model in brief

- `player` is a person's permanent identity. `player_season` is one row per season they were on your roster, holding position, class, OVR and dev trait. Together these give a player's lineage across seasons.
- `game` holds one row per game. `game_opponent_scouting` is the opponent's profile at kickoff. `team_game_stats` has one row for each side (`my` / `opp`).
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
```
