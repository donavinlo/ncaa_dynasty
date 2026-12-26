-- =====================================================================
-- NCAA Dynasty Tracker — SQLite schema
--
-- Grain cheat-sheet
--   team                     1 row per school, ever: the game's 138 FBS teams + your custom teams
--   team_season              1 row per team per year (conference that year)
--   season                   1 row per dynasty year; my_team_id = school you coached that year
--   player                   1 row per person, EVER  (stable id = lineage across seasons)
--   player_season            1 row per player per season (position/class/OVR snapshot)
--   player_rating            1 row per player/season/phase/attribute (long format)
--   game                     1 row per game your team played
--   game_opponent_scouting   1 row per game: opponent profile *entering* the game
--   opp_key_player           1 row per game/role/slot: opponent's top passer, rushers, receivers, defenders
--   team_game_stats          2 rows per game: side = 'my' | 'opp'
--   player_game_<category>   1 row per player per game per stat category
--   award / all_american     season honors
--
-- Everything uses CREATE ... IF NOT EXISTS so this file is safe to run on
-- every app start. Season/career totals are computed in queries.py, not stored.
-- =====================================================================

-- team: one row per school, EVER (stable team_id, like player). The game's FBS teams are
-- seeded from teams_ncaa27.csv; is_custom = 1 for teams you add yourself.
CREATE TABLE IF NOT EXISTS team (
    team_id     INTEGER PRIMARY KEY,
    name        TEXT NOT NULL UNIQUE,
    is_custom   INTEGER NOT NULL DEFAULT 0 CHECK (is_custom IN (0, 1))
);

-- team_season: which teams exist in a given year, and their conference that year.
-- Copy a whole year forward with "Copy teams to next year" (repo.copy_teams_to_year).
CREATE TABLE IF NOT EXISTS team_season (
    team_id     INTEGER NOT NULL REFERENCES team(team_id) ON DELETE CASCADE,
    year        INTEGER NOT NULL,
    conference  TEXT,
    PRIMARY KEY (team_id, year)
);
CREATE INDEX IF NOT EXISTS ix_team_season_year ON team_season(year);

CREATE TABLE IF NOT EXISTS season (
    season_id   INTEGER PRIMARY KEY,
    year        INTEGER NOT NULL UNIQUE,
    my_team_id  INTEGER NOT NULL REFERENCES team(team_id),
    head_coach  TEXT,
    final_rank  INTEGER CHECK (final_rank BETWEEN 1 AND 25),
    notes       TEXT
);

-- ---------------------------------------------------------------------
-- Players: identity vs. per-season snapshot
-- ---------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS player (
    player_id        INTEGER PRIMARY KEY,
    first_name       TEXT NOT NULL,
    last_name        TEXT NOT NULL,
    hometown         TEXT,
    home_state       TEXT,
    recruit_stars    INTEGER CHECK (recruit_stars BETWEEN 1 AND 5),
    acquired_via     TEXT CHECK (acquired_via IN ('initial_roster', 'recruit', 'transfer', 'walk_on')),
    departure_reason TEXT CHECK (departure_reason IN ('graduated', 'drafted', 'transferred', 'other')),
    notes            TEXT
);

CREATE TABLE IF NOT EXISTS player_season (
    player_id   INTEGER NOT NULL REFERENCES player(player_id) ON DELETE CASCADE,
    season_id   INTEGER NOT NULL REFERENCES season(season_id) ON DELETE CASCADE,
    position    TEXT NOT NULL,
    jersey      INTEGER CHECK (jersey BETWEEN 0 AND 99),
    class_year  TEXT NOT NULL CHECK (class_year IN ('FR', 'RS FR', 'SO', 'RS SO', 'JR', 'RS JR', 'SR', 'RS SR')),
    redshirting INTEGER NOT NULL DEFAULT 0 CHECK (redshirting IN (0, 1)),
    overall     INTEGER CHECK (overall BETWEEN 0 AND 99),
    dev_trait   TEXT CHECK (dev_trait IN ('Normal', 'Impact', 'Star', 'Elite')),
    archetype   TEXT,
    PRIMARY KEY (player_id, season_id)
);
CREATE INDEX IF NOT EXISTS ix_player_season_season ON player_season(season_id);

CREATE TABLE IF NOT EXISTS player_rating (
    player_id  INTEGER NOT NULL,
    season_id  INTEGER NOT NULL,
    phase      TEXT NOT NULL CHECK (phase IN ('preseason', 'postseason')),
    attribute  TEXT NOT NULL,
    value      INTEGER NOT NULL CHECK (value BETWEEN 0 AND 99),
    PRIMARY KEY (player_id, season_id, phase, attribute),
    FOREIGN KEY (player_id, season_id) REFERENCES player_season(player_id, season_id) ON DELETE CASCADE
);

-- ---------------------------------------------------------------------
-- Games
-- ---------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS game (
    game_id            INTEGER PRIMARY KEY,
    season_id          INTEGER NOT NULL REFERENCES season(season_id) ON DELETE CASCADE,
    week               INTEGER NOT NULL CHECK (week BETWEEN 0 AND 25),
    opponent_team_id   INTEGER NOT NULL REFERENCES team(team_id),
    location           TEXT NOT NULL CHECK (location IN ('home', 'away', 'neutral')),
    game_type          TEXT NOT NULL DEFAULT 'regular'
                       CHECK (game_type IN ('regular', 'conference_championship', 'bowl', 'playoff_first_round',
                                             'playoff_quarterfinal', 'playoff_semifinal', 'national_championship')),
    is_conference_game INTEGER NOT NULL DEFAULT 0 CHECK (is_conference_game IN (0, 1)),
    is_rivalry_game    INTEGER NOT NULL DEFAULT 0 CHECK (is_rivalry_game IN (0, 1)),
    weather            TEXT,
    my_score           INTEGER CHECK (my_score >= 0),     -- NULL = not played yet
    opp_score          INTEGER CHECK (opp_score >= 0),
    overtimes          INTEGER NOT NULL DEFAULT 0 CHECK (overtimes >= 0),
    my_rank            INTEGER CHECK (my_rank BETWEEN 1 AND 25),  -- NULL = unranked
    notes              TEXT,
    UNIQUE (season_id, week)
);

-- Opponent profile as of kickoff (season-to-date numbers from the game's screens)
CREATE TABLE IF NOT EXISTS game_opponent_scouting (
    game_id              INTEGER PRIMARY KEY REFERENCES game(game_id) ON DELETE CASCADE,
    opp_rank             INTEGER CHECK (opp_rank BETWEEN 1 AND 25),
    opp_wins             INTEGER CHECK (opp_wins >= 0),
    opp_losses           INTEGER CHECK (opp_losses >= 0),
    opp_sos_rank         INTEGER CHECK (opp_sos_rank >= 1),
    opp_team_overall     INTEGER CHECK (opp_team_overall BETWEEN 0 AND 99),
    opp_offense_overall  INTEGER CHECK (opp_offense_overall BETWEEN 0 AND 99),
    opp_defense_overall  INTEGER CHECK (opp_defense_overall BETWEEN 0 AND 99),
    opp_off_pass_rank    INTEGER CHECK (opp_off_pass_rank >= 1),
    opp_off_rush_rank    INTEGER CHECK (opp_off_rush_rank >= 1),
    opp_def_total_rank   INTEGER CHECK (opp_def_total_rank >= 1),
    opp_def_pass_rank    INTEGER CHECK (opp_def_pass_rank >= 1),
    opp_def_rush_rank    INTEGER CHECK (opp_def_rush_rank >= 1),
    opp_offense_style    TEXT,
    opp_defense_style    TEXT
);

-- Opponent key players: 1 row per game x role x slot (slot 1 = their leader).
-- Season-to-date stats are as of kickoff; vs_* columns are what they did in this game.
-- A role only uses some stat columns (see domain.OPP_ROLES); the rest stay NULL.
CREATE TABLE IF NOT EXISTS opp_key_player (
    game_id            INTEGER NOT NULL REFERENCES game(game_id) ON DELETE CASCADE,
    role               TEXT NOT NULL CHECK (role IN ('passer', 'rusher', 'receiver', 'defender')),
    slot               INTEGER NOT NULL CHECK (slot >= 1),
    name               TEXT NOT NULL,
    position           TEXT,
    class_year         TEXT,
    overall            INTEGER CHECK (overall BETWEEN 0 AND 99),
    games              INTEGER CHECK (games >= 0),
    completions        INTEGER CHECK (completions >= 0),
    attempts           INTEGER CHECK (attempts >= 0),
    yards              INTEGER,
    touchdowns         INTEGER CHECK (touchdowns >= 0),
    interceptions      INTEGER CHECK (interceptions >= 0),
    receptions         INTEGER CHECK (receptions >= 0),
    tackles            INTEGER CHECK (tackles >= 0),
    sacks              REAL    CHECK (sacks >= 0),
    vs_completions     INTEGER CHECK (vs_completions >= 0),
    vs_attempts        INTEGER CHECK (vs_attempts >= 0),
    vs_yards           INTEGER,
    vs_touchdowns      INTEGER CHECK (vs_touchdowns >= 0),
    vs_interceptions   INTEGER CHECK (vs_interceptions >= 0),
    vs_receptions      INTEGER CHECK (vs_receptions >= 0),
    vs_tackles         INTEGER CHECK (vs_tackles >= 0),
    vs_sacks           REAL    CHECK (vs_sacks >= 0),
    archetype          TEXT,   -- last so older databases (ALTER TABLE ... ADD) have the same column order
    PRIMARY KEY (game_id, role, slot)
);

CREATE TABLE IF NOT EXISTS team_game_stats (
    game_id               INTEGER NOT NULL REFERENCES game(game_id) ON DELETE CASCADE,
    side                  TEXT NOT NULL CHECK (side IN ('my', 'opp')),
    first_downs           INTEGER,
    total_yards           INTEGER,
    pass_completions      INTEGER,
    pass_attempts         INTEGER,
    pass_yards            INTEGER,
    pass_tds              INTEGER,
    rush_attempts         INTEGER,
    rush_yards            INTEGER,
    rush_tds              INTEGER,
    sacks_allowed         INTEGER,
    interceptions_thrown  INTEGER,
    fumbles_lost          INTEGER,
    third_down_conv       INTEGER,
    third_down_att        INTEGER,
    fourth_down_conv      INTEGER,
    fourth_down_att       INTEGER,
    red_zone_tds          INTEGER,
    red_zone_att          INTEGER,
    penalties             INTEGER,
    penalty_yards         INTEGER,
    possession_seconds    INTEGER CHECK (possession_seconds BETWEEN 0 AND 3600),
    PRIMARY KEY (game_id, side)
);

-- ---------------------------------------------------------------------
-- Player box scores (your team only). Columns must match domain.CATEGORIES.
-- ---------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS player_game_passing (
    game_id        INTEGER NOT NULL REFERENCES game(game_id) ON DELETE CASCADE,
    player_id      INTEGER NOT NULL REFERENCES player(player_id) ON DELETE CASCADE,
    completions    INTEGER NOT NULL DEFAULT 0 CHECK (completions >= 0),
    attempts       INTEGER NOT NULL DEFAULT 0 CHECK (attempts >= completions),
    yards          INTEGER NOT NULL DEFAULT 0,
    touchdowns     INTEGER NOT NULL DEFAULT 0 CHECK (touchdowns >= 0),
    interceptions  INTEGER NOT NULL DEFAULT 0 CHECK (interceptions >= 0),
    sacks          INTEGER NOT NULL DEFAULT 0 CHECK (sacks >= 0),
    long           INTEGER NOT NULL DEFAULT 0,
    PRIMARY KEY (game_id, player_id)
);

CREATE TABLE IF NOT EXISTS player_game_rushing (
    game_id         INTEGER NOT NULL REFERENCES game(game_id) ON DELETE CASCADE,
    player_id       INTEGER NOT NULL REFERENCES player(player_id) ON DELETE CASCADE,
    attempts        INTEGER NOT NULL DEFAULT 0 CHECK (attempts >= 0),
    yards           INTEGER NOT NULL DEFAULT 0,
    touchdowns      INTEGER NOT NULL DEFAULT 0 CHECK (touchdowns >= 0),
    fumbles         INTEGER NOT NULL DEFAULT 0 CHECK (fumbles >= 0),
    long            INTEGER NOT NULL DEFAULT 0,
    broken_tackles  INTEGER NOT NULL DEFAULT 0 CHECK (broken_tackles >= 0),
    PRIMARY KEY (game_id, player_id)
);

CREATE TABLE IF NOT EXISTS player_game_receiving (
    game_id     INTEGER NOT NULL REFERENCES game(game_id) ON DELETE CASCADE,
    player_id   INTEGER NOT NULL REFERENCES player(player_id) ON DELETE CASCADE,
    receptions  INTEGER NOT NULL DEFAULT 0 CHECK (receptions >= 0),
    yards       INTEGER NOT NULL DEFAULT 0,
    touchdowns  INTEGER NOT NULL DEFAULT 0 CHECK (touchdowns >= 0),
    long        INTEGER NOT NULL DEFAULT 0,
    drops       INTEGER NOT NULL DEFAULT 0 CHECK (drops >= 0),
    PRIMARY KEY (game_id, player_id)
);

CREATE TABLE IF NOT EXISTS player_game_defense (
    game_id            INTEGER NOT NULL REFERENCES game(game_id) ON DELETE CASCADE,
    player_id          INTEGER NOT NULL REFERENCES player(player_id) ON DELETE CASCADE,
    tackles            INTEGER NOT NULL DEFAULT 0 CHECK (tackles >= 0),
    tackles_for_loss   REAL    NOT NULL DEFAULT 0 CHECK (tackles_for_loss >= 0),
    sacks              REAL    NOT NULL DEFAULT 0 CHECK (sacks >= 0),
    interceptions      INTEGER NOT NULL DEFAULT 0 CHECK (interceptions >= 0),
    int_return_yards   INTEGER NOT NULL DEFAULT 0,
    passes_defended    INTEGER NOT NULL DEFAULT 0 CHECK (passes_defended >= 0),
    forced_fumbles     INTEGER NOT NULL DEFAULT 0 CHECK (forced_fumbles >= 0),
    fumble_recoveries  INTEGER NOT NULL DEFAULT 0 CHECK (fumble_recoveries >= 0),
    defensive_tds      INTEGER NOT NULL DEFAULT 0 CHECK (defensive_tds >= 0),
    PRIMARY KEY (game_id, player_id)
);

CREATE TABLE IF NOT EXISTS player_game_kicking (
    game_id      INTEGER NOT NULL REFERENCES game(game_id) ON DELETE CASCADE,
    player_id    INTEGER NOT NULL REFERENCES player(player_id) ON DELETE CASCADE,
    fg_made      INTEGER NOT NULL DEFAULT 0 CHECK (fg_made >= 0),
    fg_attempts  INTEGER NOT NULL DEFAULT 0 CHECK (fg_attempts >= fg_made),
    fg_long      INTEGER NOT NULL DEFAULT 0,
    xp_made      INTEGER NOT NULL DEFAULT 0 CHECK (xp_made >= 0),
    xp_attempts  INTEGER NOT NULL DEFAULT 0 CHECK (xp_attempts >= xp_made),
    PRIMARY KEY (game_id, player_id)
);

CREATE TABLE IF NOT EXISTS player_game_punting (
    game_id     INTEGER NOT NULL REFERENCES game(game_id) ON DELETE CASCADE,
    player_id   INTEGER NOT NULL REFERENCES player(player_id) ON DELETE CASCADE,
    punts       INTEGER NOT NULL DEFAULT 0 CHECK (punts >= 0),
    punt_yards  INTEGER NOT NULL DEFAULT 0,
    punt_long   INTEGER NOT NULL DEFAULT 0,
    inside_20   INTEGER NOT NULL DEFAULT 0 CHECK (inside_20 >= 0),
    touchbacks  INTEGER NOT NULL DEFAULT 0 CHECK (touchbacks >= 0),
    PRIMARY KEY (game_id, player_id)
);

CREATE TABLE IF NOT EXISTS player_game_returns (
    game_id            INTEGER NOT NULL REFERENCES game(game_id) ON DELETE CASCADE,
    player_id          INTEGER NOT NULL REFERENCES player(player_id) ON DELETE CASCADE,
    kick_returns       INTEGER NOT NULL DEFAULT 0 CHECK (kick_returns >= 0),
    kick_return_yards  INTEGER NOT NULL DEFAULT 0,
    kick_return_tds    INTEGER NOT NULL DEFAULT 0 CHECK (kick_return_tds >= 0),
    punt_returns       INTEGER NOT NULL DEFAULT 0 CHECK (punt_returns >= 0),
    punt_return_yards  INTEGER NOT NULL DEFAULT 0,
    punt_return_tds    INTEGER NOT NULL DEFAULT 0 CHECK (punt_return_tds >= 0),
    PRIMARY KEY (game_id, player_id)
);

CREATE INDEX IF NOT EXISTS ix_pg_passing_player   ON player_game_passing(player_id);
CREATE INDEX IF NOT EXISTS ix_pg_rushing_player   ON player_game_rushing(player_id);
CREATE INDEX IF NOT EXISTS ix_pg_receiving_player ON player_game_receiving(player_id);
CREATE INDEX IF NOT EXISTS ix_pg_defense_player   ON player_game_defense(player_id);
CREATE INDEX IF NOT EXISTS ix_pg_kicking_player   ON player_game_kicking(player_id);
CREATE INDEX IF NOT EXISTS ix_pg_punting_player   ON player_game_punting(player_id);
CREATE INDEX IF NOT EXISTS ix_pg_returns_player   ON player_game_returns(player_id);

-- ---------------------------------------------------------------------
-- Honors
-- ---------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS award (
    award_id    INTEGER PRIMARY KEY,
    season_id   INTEGER NOT NULL REFERENCES season(season_id) ON DELETE CASCADE,
    player_id   INTEGER NOT NULL REFERENCES player(player_id) ON DELETE CASCADE,
    award_name  TEXT NOT NULL,
    result      TEXT NOT NULL DEFAULT 'winner' CHECK (result IN ('winner', 'finalist', 'semifinalist')),
    UNIQUE (season_id, player_id, award_name)
);

CREATE TABLE IF NOT EXISTS all_american (
    season_id   INTEGER NOT NULL REFERENCES season(season_id) ON DELETE CASCADE,
    player_id   INTEGER NOT NULL REFERENCES player(player_id) ON DELETE CASCADE,
    team_level  TEXT NOT NULL CHECK (team_level IN ('first', 'second', 'third', 'freshman', 'conference_first',
                                                    'conference_second', 'conference_third', 'conference_freshman')),
    position    TEXT,
    PRIMARY KEY (season_id, player_id, team_level)
);
