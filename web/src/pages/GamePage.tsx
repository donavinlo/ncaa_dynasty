import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { ColDef } from "ag-grid-community";
import { useMemo, useState } from "react";
import type { FormEvent } from "react";
import { Link, useSearchParams } from "react-router";
import { EditGrid } from "../components/EditGrid";
import { SelectCellEditor } from "../components/SelectCellEditor";
import type { SelectEditorParams } from "../components/SelectCellEditor";
import { useSeason } from "../components/SeasonContext";
import { Card, ErrorNote, Notice, numOrNull } from "../components/ui";
import {
  CATEGORIES, CLASS_YEARS, DEFENSE_STYLES, GAME_TYPES, GAME_TYPE_LABELS, LOCATIONS, OFFENSE_STYLES, OPP_PLAYER_STATS, OPP_ROLES, WEATHER,
  SCOUTING_FIELDS, TEAM_STATS, archetypesFor, findArchetype, formatMmss, parseMmss,
} from "../domain";
import type { OppRole, ScoutingField } from "../domain";
import * as api from "../lib/api";
import {
  categoryByKey, gameLabel, matchupBoard, nextWeek, playerLabel, prepareKeyPlayers, preparePlayerStats,
} from "../lib/games";
import type { EditRow, GameInput, GameRow, OppKeyPlayer } from "../lib/games";
import { refreshAnalysis } from "../lib/refresh";
import type { Season } from "../lib/types";

const str = (v: unknown) => (v === null || v === undefined ? "" : String(v));

export function GamePage() {
  const { season } = useSeason();
  const [params, setParams] = useSearchParams();
  const sid = season?.season_id;
  const gamesQ = useQuery({ queryKey: ["games", sid], queryFn: () => api.games(sid!), enabled: !!sid });

  if (!season) return <Notice>Create a season on <Link to="/setup">Setup</Link> first.</Notice>;
  const games = gamesQ.data ?? [];
  const picked = Number(params.get("game"));
  const game = games.find((g) => g.game_id === picked) ?? null;
  const pick = (id: number | null) => setParams(id ? { game: String(id) } : {}, { replace: true });

  return (
    <>
      <h1>{season.year} games</h1>
      <ErrorNote error={gamesQ.error} />
      <label className="game-pick">Game
        <select value={game?.game_id ?? ""} onChange={(e) => pick(numOrNull(e.target.value))}>
          <option value="">➕ New game</option>
          {games.map((g) => <option key={g.game_id} value={g.game_id}>{gameLabel(g)}</option>)}
        </select>
      </label>

      <GameForm key={game?.game_id ?? "new"} season={season} game={game} games={games} onSaved={pick} />
      {game ? <GameDetail key={game.game_id} season={season} game={game} onDeleted={() => pick(null)} />
        : <p className="hint">Save the game first, then you can enter scouting, key players, team and player stats.</p>}
    </>
  );
}

// --- Result -------------------------------------------------------------------
function GameForm({ season, game, games, onSaved }: {
  season: Season; game: GameRow | null; games: GameRow[]; onSaved: (id: number) => void;
}) {
  const qc = useQueryClient();
  const teamsQ = useQuery({ queryKey: ["teams", season.year], queryFn: () => api.teamsForYear(season.year) });
  const opponents = (teamsQ.data ?? []).filter((t) => t.team_id !== season.my_team_id);
  const [f, setF] = useState({
    week: str(game?.week ?? nextWeek(games)), opponent: str(game?.opponent_team_id), custom: "",
    location: game?.location ?? "home", game_type: game?.game_type ?? "regular",
    is_conference_game: game?.is_conference_game ?? false, is_rivalry_game: game?.is_rivalry_game ?? false,
    weather: game?.weather ?? "",
    my_score: str(game?.my_score),
    opp_score: str(game?.opp_score), overtimes: str(game?.overtimes ?? 0), my_rank: str(game?.my_rank),
    opp_rank: str(game?.opp_rank),
    notes: game?.notes ?? "",
  });
  const set = (k: keyof typeof f) => (e: { target: { value: string } }) => setF({ ...f, [k]: e.target.value });

  const save = useMutation({
    mutationFn: async () => {
      const opp = f.custom.trim() ? await api.addTeam(f.custom.trim(), season.year) : numOrNull(f.opponent);
      if (!opp) throw new Error("Pick an opponent or type a new one.");
      const data: GameInput = {
        week: Number(f.week), opponent_team_id: opp, location: f.location as GameInput["location"],
        game_type: f.game_type as GameInput["game_type"], is_conference_game: f.is_conference_game,
        is_rivalry_game: f.is_rivalry_game, weather: f.weather || null,
        my_score: numOrNull(f.my_score), opp_score: numOrNull(f.opp_score), overtimes: numOrNull(f.overtimes) ?? 0,
        my_rank: numOrNull(f.my_rank), notes: f.notes.trim() || null,
      };
      let id: number;
      try {
        id = await api.saveGame(season.season_id, data, game?.game_id);
      } catch (e) {
        if (String(e).includes("game_season_id_week_key")) throw new Error(`There's already a game in week ${f.week}.`);
        throw e;
      }
      if (game || f.opp_rank.trim()) await api.saveOppRank(id, numOrNull(f.opp_rank));
      return id;
    },
    onSuccess: async (id) => {
      qc.invalidateQueries({ queryKey: ["teams"] });
      qc.invalidateQueries({ queryKey: ["scouting"] });
      await qc.invalidateQueries({ queryKey: ["games"] }); // so the picker knows the new game
      onSaved(id);
    },
  });

  function submit(e: FormEvent) {
    e.preventDefault();
    save.mutate();
  }

  return (
    <Card title={game ? "Result" : "New game"}>
      {teamsQ.data && opponents.length === 0 && (
        <Notice kind="warn">There's no {season.year} team list yet. Copy one on <Link to="/setup">Setup</Link>,
          or type a custom opponent below.</Notice>
      )}
      <form className="form-grid" onSubmit={submit}>
        <label>Week<input type="number" required min={0} max={25} value={f.week} onChange={set("week")} /></label>
        <label className="wide">Opponent
          <select value={f.opponent} onChange={set("opponent")} disabled={!!f.custom.trim()}>
            <option value="">Pick…</option>
            {opponents.map((t) => (
              <option key={t.team_id} value={t.team_id}>{t.name}{t.conference ? ` (${t.conference})` : ""}</option>
            ))}
          </select>
        </label>
        <label>…or a custom opponent<input value={f.custom} onChange={set("custom")} placeholder="e.g. an FCS team" /></label>
        <label>Location
          <select value={f.location} onChange={set("location")}>
            {LOCATIONS.map((l) => <option key={l}>{l}</option>)}
          </select>
        </label>
        <label>Weather
          <select value={f.weather} onChange={set("weather")}>
            <option value="">—</option>
            {f.weather && !WEATHER.includes(f.weather) && <option>{f.weather}</option>}
            {WEATHER.map((w) => <option key={w}>{w}</option>)}
          </select>
        </label>
        <label>Game type
          <select value={f.game_type} onChange={set("game_type")}>
            {GAME_TYPES.map((t) => <option key={t} value={t}>{GAME_TYPE_LABELS[t]}</option>)}
          </select>
        </label>
        <label className="check">
          <input type="checkbox" checked={f.is_conference_game}
            onChange={(e) => setF({ ...f, is_conference_game: e.target.checked })} />Conference game
        </label>
        <label className="check">
          <input type="checkbox" checked={f.is_rivalry_game}
            onChange={(e) => setF({ ...f, is_rivalry_game: e.target.checked })} />Rivalry game
        </label>
        <label>{season.my_team} score
          <input type="number" min={0} value={f.my_score} onChange={set("my_score")} placeholder="blank = not played" />
        </label>
        <label>Opponent score<input type="number" min={0} value={f.opp_score} onChange={set("opp_score")} /></label>
        <label>Overtimes<input type="number" min={0} max={10} value={f.overtimes} onChange={set("overtimes")} /></label>
        <label>Your AP rank going in
          <input type="number" min={1} max={25} value={f.my_rank} onChange={set("my_rank")} placeholder="blank = unranked" />
        </label>
        <label>Opponent's AP rank going in
          <input type="number" min={1} max={25} value={f.opp_rank} onChange={set("opp_rank")} placeholder="blank = unranked" />
        </label>
        <label className="wide">Notes<input value={f.notes} onChange={set("notes")} /></label>
        <div className="form-actions">
          <button type="submit" className="primary" disabled={save.isPending}>{game ? "Save result" : "Add game"}</button>
        </div>
      </form>
      {save.isSuccess && <Notice kind="ok">Saved.</Notice>}
      <ErrorNote error={save.error} />
    </Card>
  );
}

// --- Details --------------------------------------------------------------------
const TABS = ["Scouting", "Key players", "Team stats", "Box score"] as const;

function GameDetail({ season, game, onDeleted }: { season: Season; game: GameRow; onDeleted: () => void }) {
  const [tab, setTab] = useState<(typeof TABS)[number]>("Scouting");
  const qc = useQueryClient();
  const del = useMutation({
    mutationFn: () => api.deleteGame(game.game_id),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ["games"] }); onDeleted(); },
  });
  return (
    <>
      <div className="chips tabs">
        {TABS.map((t) => <button key={t} className={t === tab ? "chip active" : "chip"} onClick={() => setTab(t)}>{t}</button>)}
      </div>
      {tab === "Scouting" && <ScoutingForm gameId={game.game_id} />}
      {tab === "Key players" && <KeyPlayers season={season} gameId={game.game_id} />}
      {tab === "Team stats" && <TeamStatsForm season={season} gameId={game.game_id} />}
      {tab === "Box score" && <BoxScore season={season} gameId={game.game_id} />}
      <details className="danger-zone">
        <summary>Delete this game</summary>
        <p className="hint">Deletes the game and every stat entered for it.</p>
        <button disabled={del.isPending}
          onClick={() => window.confirm(`Delete week ${game.week} vs ${game.opponent} and all its stats?`) && del.mutate()}>
          Delete game
        </button>
        <ErrorNote error={del.error} />
      </details>
    </>
  );
}

// --- Scouting -------------------------------------------------------------------
/** The opponent's AP rank is entered on the Result card, so the two forms never overwrite each other. */
const TAB_FIELDS = SCOUTING_FIELDS.filter((f) => f.name !== "opp_rank");

function ScoutingForm({ gameId }: { gameId: number }) {
  const q = useQuery({ queryKey: ["scouting", gameId], queryFn: () => api.scouting(gameId) });
  if (q.isLoading) return <p>Loading…</p>;
  return <ScoutingFields gameId={gameId} saved={q.data ?? {}} />;
}

function ScoutingFields({ gameId, saved }: { gameId: number; saved: Record<string, unknown> }) {
  const qc = useQueryClient();
  const [v, setV] = useState<Record<string, string>>(
    () => Object.fromEntries(TAB_FIELDS.map((f) => [f.name, str(saved[f.name])])));
  const groups = new Map<string, ScoutingField[]>();
  for (const f of TAB_FIELDS) groups.set(f.group, [...(groups.get(f.group) ?? []), f]);
  const save = useMutation({
    mutationFn: () => api.saveScouting(gameId, Object.fromEntries(TAB_FIELDS.map((f) =>
      [f.name, f.kind === "int" ? numOrNull(v[f.name]) : v[f.name].trim() || null]))),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["scouting", gameId] }),
  });

  const input = (f: ScoutingField) => {
    const common = { value: v[f.name], onChange: (e: { target: { value: string } }) => setV({ ...v, [f.name]: e.target.value }) };
    if (f.kind === "int") return <input type="number" min={0} {...common} />;
    if (f.kind === "text") return <input {...common} />;
    return <input list={f.kind} placeholder="Pick or type…" {...common} />;
  };

  return (
    <Card title="Opponent scouting">
      <p className="hint">The opponent's numbers <strong>entering</strong> this game (season to date), from the
        schedule and stats screens. Their AP rank is on the Result card above.</p>
      <datalist id="offense_style">{OFFENSE_STYLES.map((s) => <option key={s} value={s} />)}</datalist>
      <datalist id="defense_style">{DEFENSE_STYLES.map((s) => <option key={s} value={s} />)}</datalist>
      <form onSubmit={(e) => { e.preventDefault(); save.mutate(); }}>
        {[...groups].map(([group, fields]) => (
          <fieldset key={group}>
            <legend>{group}</legend>
            <div className="form-grid">
              {fields.map((f) => <label key={f.name}>{f.label}{input(f)}</label>)}
            </div>
          </fieldset>
        ))}
        <button type="submit" className="primary" disabled={save.isPending}>Save scouting</button>
      </form>
      {save.isSuccess && <Notice kind="ok">Scouting saved.</Notice>}
      <ErrorNote error={save.error} />
    </Card>
  );
}

// --- Opponent key players + matchups ---------------------------------------------
type Col = ColDef<EditRow & { _id: number }>;
const selectCol = (params: SelectEditorParams<EditRow>): Partial<Col> => ({
  cellEditor: SelectCellEditor, cellEditorParams: params, cellEditorPopup: false,
});
const numberCol = (field: string, headerName: string, isFloat: boolean): Col => ({
  field, headerName, width: 82, type: "numericColumn", cellEditor: "agNumberCellEditor",
  cellEditorParams: { min: field.endsWith("yards") ? undefined : 0, precision: isFloat ? 1 : 0, step: isFloat ? 0.5 : 1 },
});

function keyPlayerColumns(role: OppRole): Col[] {
  const roleArchetypes = [...new Set(role.positions.flatMap((p) => archetypesFor(p).map((a) => a.name)))];
  return [
    { field: "name", headerName: "Name", width: 140, pinned: "left" },
    { field: "position", headerName: "Pos", width: 76, ...selectCol({ values: role.positions }) },
    { field: "class_year", headerName: "Class", width: 82, ...selectCol({ values: CLASS_YEARS }) },
    numberCol("overall", "OVR", false),
    {
      field: "archetype", headerName: "Archetype", width: 160,
      ...selectCol({
        values: (row) => (row?.position ? archetypesFor(String(row.position)).map((a) => a.name) : roleArchetypes),
        offListLabel: (v, row) => `${v} (not a ${row?.position} archetype)`,
      }),
      cellClassRules: { "cell-warn": (p) => !!p.value && !!p.data?.position && !findArchetype(String(p.data.position), p.value) },
    },
    ...[...role.seasonCols, ...role.gameCols].map((c) => {
      const s = OPP_PLAYER_STATS.find((x) => x.name === c)!;
      return numberCol(c, s.label, s.isFloat);
    }),
  ];
}

function KeyPlayers({ season, gameId }: { season: Season; gameId: number }) {
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ["oppKP", gameId], queryFn: () => api.oppKeyPlayers(gameId) });
  const rosterQ = useQuery({ queryKey: ["roster", season.season_id], queryFn: () => api.roster(season.season_id) });
  if (q.isLoading) return <p>Loading…</p>;
  const saved = q.data ?? [];

  return (
    <>
      <ErrorNote error={q.error} />
      <p className="hint">Season-to-date numbers <strong>entering</strong> the game (GP = games played), plus what they
        did <strong>vs us</strong> in this game (optional). Row order is the slot, so put their leader first (drag ⋮⋮ to
        reorder). Give each player an archetype to get matchup notes.</p>
      {OPP_ROLES.map((role) => (
        <Card key={role.key} title={role.label}>
          <p className="hint">{role.help}</p>
          <EditGrid
            columns={keyPlayerColumns(role)}
            initialRows={saved.filter((k) => k.role === role.key) as EditRow[]}
            blankRows={role.defaultRows}
            saveLabel={`Save ${role.label.toLowerCase()}`}
            onSave={async (rows) => {
              const n = await api.replaceOppKeyPlayers(gameId, role.key, prepareKeyPlayers(role, rows));
              await qc.invalidateQueries({ queryKey: ["oppKP", gameId] });
              refreshAnalysis(qc);
              return `Saved ${n} ${role.label.toLowerCase()}.`;
            }}
          />
        </Card>
      ))}
      <MatchupBoard keyPlayers={saved} roster={rosterQ.data ?? []} />
    </>
  );
}

function MatchupBoard({ keyPlayers, roster }: { keyPlayers: OppKeyPlayer[]; roster: Parameters<typeof matchupBoard>[1] }) {
  const board = matchupBoard(keyPlayers, roster);
  return (
    <Card title="Matchups by archetype">
      {board.length === 0 ? (
        <p className="hint">Save their key players with an archetype above (and give your players one on
          the <Link to="/roster">Roster</Link>) to see who wins each matchup. Notes come from the CFB 27 ratings paper;
          they are tendencies at similar Overalls, so a large ratings gap still wins.</p>
      ) : (
        <>
          <p className="hint"><strong>Counters</strong> = archetypes that win against him, and your players who have
            one. <strong>He beats</strong> = archetypes he wins against, and your players at risk.</p>
          {board.map(({ player: p, notes }) => (
            <details key={`${p.role}-${p.slot}`} className="matchup" open>
              <summary>{p.name} · {p.position} {p.archetype}{p.overall != null ? ` · ${p.overall} OVR` : ""}</summary>
              <ul>
                {notes.map((n, i) => (
                  <li key={i}>{n.headline}{n.why && <em> {n.why}.</em>}
                    {n.counters && <div>Counters: {n.counters} → {n.yourCounters.length
                      ? <strong>{n.yourCounters.join(", ")}</strong> : "none on your roster"}</div>}
                    {n.heBeats && <div>He beats: {n.heBeats} → {n.yourAtRisk.length
                      ? <>at risk: <strong>{n.yourAtRisk.join(", ")}</strong></> : "none on your roster"}</div>}
                  </li>
                ))}
              </ul>
            </details>
          ))}
        </>
      )}
    </Card>
  );
}

// --- Team stats -----------------------------------------------------------------
function TeamStatsForm({ season, gameId }: { season: Season; gameId: number }) {
  const q = useQuery({ queryKey: ["teamStats", gameId], queryFn: () => api.teamStats(gameId) });
  if (q.isLoading || !q.data) return <><ErrorNote error={q.error} />{q.isLoading && <p>Loading…</p>}</>;
  return <TeamStatsFields season={season} gameId={gameId} saved={q.data} />;
}

function TeamStatsFields({ season, gameId, saved }: { season: Season; gameId: number; saved: api.TeamStats }) {
  const qc = useQueryClient();
  const init = (side: "my" | "opp"): Record<string, string> => ({
    ...Object.fromEntries(TEAM_STATS.map((s) => [s.name, str(saved[side][s.name])])),
    possession: formatMmss(saved[side].possession_seconds),
  });
  const [v, setV] = useState({ my: init("my"), opp: init("opp") });
  const set = (side: "my" | "opp", name: string) => (e: { target: { value: string } }) =>
    setV({ ...v, [side]: { ...v[side], [name]: e.target.value } });

  const save = useMutation({
    mutationFn: () => {
      const side = (s: "my" | "opp") => {
        const top = v[s].possession.trim();
        const seconds = parseMmss(top);
        if (top && seconds === null) throw new Error(`Time of possession "${top}" should look like 31:24.`);
        return { ...Object.fromEntries(TEAM_STATS.map((t) => [t.name, numOrNull(v[s][t.name])])), possession_seconds: seconds };
      };
      return api.saveTeamStats(gameId, { my: side("my"), opp: side("opp") });
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ["teamStats", gameId] }),
  });

  return (
    <Card title="Team stats">
      <form onSubmit={(e) => { e.preventDefault(); save.mutate(); }}>
        <div className="table-scroll">
          <table className="stat-table">
            <thead><tr><th>Stat</th><th>{season.my_team}</th><th>Opponent</th></tr></thead>
            <tbody>
              {TEAM_STATS.map((s) => (
                <tr key={s.name}>
                  <td>{s.label}</td>
                  <td><input className="narrow" type="number" inputMode="numeric" value={v.my[s.name]} onChange={set("my", s.name)} /></td>
                  <td><input className="narrow" type="number" inputMode="numeric" value={v.opp[s.name]} onChange={set("opp", s.name)} /></td>
                </tr>
              ))}
              <tr>
                <td>Time of possession</td>
                <td><input className="narrow" placeholder="MM:SS" value={v.my.possession} onChange={set("my", "possession")} /></td>
                <td><input className="narrow" placeholder="MM:SS" value={v.opp.possession} onChange={set("opp", "possession")} /></td>
              </tr>
            </tbody>
          </table>
        </div>
        <button type="submit" className="primary" disabled={save.isPending}>Save team stats</button>
      </form>
      {save.isSuccess && <Notice kind="ok">Team stats saved.</Notice>}
      <ErrorNote error={save.error} />
    </Card>
  );
}

// --- Player box score -------------------------------------------------------------
function BoxScore({ season, gameId }: { season: Season; gameId: number }) {
  const [catKey, setCatKey] = useState(CATEGORIES[0].key);
  const cat = categoryByKey(catKey);
  const qc = useQueryClient();
  const rosterQ = useQuery({ queryKey: ["roster", season.season_id], queryFn: () => api.roster(season.season_id) });
  const q = useQuery({ queryKey: ["pstats", catKey, gameId], queryFn: () => api.playerGameStats(catKey, gameId) });

  // Label ↔ id for the player dropdown, plus anyone with saved stats who has since left the roster.
  const { labels, idFor, rows } = useMemo(() => {
    const byLabel = new Map<string, number>();
    const byId = new Map<number, string>();
    for (const p of rosterQ.data ?? []) {
      byLabel.set(playerLabel(p), p.player_id);
      byId.set(p.player_id, playerLabel(p));
    }
    const rows: EditRow[] = (q.data ?? []).map((r) => {
      let label = byId.get(r.player_id);
      if (!label) {
        label = `${r.player?.first_name ?? "?"} ${r.player?.last_name ?? ""} (not on roster)`;
        byLabel.set(label, r.player_id);
        byId.set(r.player_id, label);
      }
      return { player: label, ...Object.fromEntries(cat.columns.map((c) => [c.name, r[c.name]])) };
    });
    return { labels: [...byLabel.keys()], idFor: (l: string) => byLabel.get(l), rows };
  }, [rosterQ.data, q.data, cat]);

  const columns: Col[] = [
    { field: "player", headerName: "Player", width: 200, pinned: "left",
      ...selectCol({ values: labels, nullable: false }) },
    ...cat.columns.map((c) => numberCol(c.name, c.label, c.isFloat)),
  ];

  return (
    <Card title="Player box score">
      <div className="chips">
        {CATEGORIES.map((c) => (
          <button key={c.key} className={c.key === catKey ? "chip active" : "chip"} onClick={() => setCatKey(c.key)}>{c.label}</button>
        ))}
      </div>
      <ErrorNote error={q.error ?? rosterQ.error} />
      {rosterQ.data && rosterQ.data.length === 0 ? (
        <Notice kind="warn">Add players on the <Link to="/roster">Roster</Link> before entering player stats.</Notice>
      ) : q.isLoading || rosterQ.isLoading ? <p>Loading…</p> : (
        <>
          <p className="hint">A row per player with {cat.label.toLowerCase()} stats. Blank cells count as 0.</p>
          <EditGrid
            key={catKey}
            columns={columns}
            initialRows={rows}
            blankRows={1}
            saveLabel={`Save ${cat.label.toLowerCase()}`}
            onSave={async (edited) => {
              const n = await api.replacePlayerGameStats(cat.key, gameId, preparePlayerStats(cat, edited, idFor));
              await qc.invalidateQueries({ queryKey: ["pstats", catKey, gameId] });
              refreshAnalysis(qc);
              return `Saved ${n} ${cat.label.toLowerCase()} row${n === 1 ? "" : "s"}.`;
            }}
          />
        </>
      )}
    </Card>
  );
}
