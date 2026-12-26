import { useMutation, useQueries, useQuery, useQueryClient } from "@tanstack/react-query";
import { useMemo, useState } from "react";
import type { FormEvent } from "react";
import { Link, useSearchParams } from "react-router";
import { DataTable } from "../components/DataTable";
import type { Column } from "../components/DataTable";
import { LinesChart, SERIES, assignColors } from "../components/charts";
import { useSeason } from "../components/SeasonContext";
import { Card, ErrorNote, Notice } from "../components/ui";
import {
  ALL_AMERICAN_TEAMS, AWARDS, AWARD_RESULTS, CATEGORIES, RATING_HELP, RATING_PHASES, TEAM_HONOR_LABELS, findArchetype,
  ratingFormAttributes,
} from "../domain";
import type { RatingPhase, StatCategory } from "../domain";
import * as api from "../lib/api";
import { statColumns, statLines, statTableColumns } from "../lib/stats";
import type { LogRow } from "../lib/games";
import type { RosterRow } from "../lib/types";

const nice = (v: string) => v.replaceAll("_", " ");
const teamLabel = (level: string) => TEAM_HONOR_LABELS[level as keyof typeof TEAM_HONOR_LABELS] ?? `${nice(level)} team`;
const snapshotOrder = (year: number, phase: string) => year * 10 + RATING_PHASES.indexOf(phase as RatingPhase);

/** Every player ever, newest first: the latest season's row plus the span of years. */
function playerList(rows: RosterRow[]) {
  const byPlayer = new Map<number, RosterRow[]>();
  for (const r of rows) byPlayer.set(r.player_id, [...(byPlayer.get(r.player_id) ?? []), r]);
  return [...byPlayer.values()].map((rs) => {
    const sorted = [...rs].sort((a, b) => a.year - b.year);
    const last = sorted[sorted.length - 1];
    const span = sorted[0].year === last.year ? String(last.year) : `${sorted[0].year}-${last.year}`;
    return { id: last.player_id, latest: last, seasons: sorted, label: `${last.first_name} ${last.last_name} · ${last.position} · ${span}` };
  }).sort((a, b) => b.latest.year - a.latest.year || a.latest.last_name.localeCompare(b.latest.last_name));
}

export function PlayerPage() {
  const [params, setParams] = useSearchParams();
  const rosterQ = useQuery({ queryKey: ["rosterAll"], queryFn: api.allRoster });
  const players = useMemo(() => playerList(rosterQ.data ?? []), [rosterQ.data]);
  const [search, setSearch] = useState("");

  if (rosterQ.isLoading) return <p>Loading…</p>;
  if (!players.length) return <><ErrorNote error={rosterQ.error} /><Notice>No players yet. Add them on the <Link to="/roster">Roster</Link>.</Notice></>;
  const id = Number(params.get("id")) || players[0].id;
  const picked = players.find((p) => p.id === id) ?? players[0];
  const matches = search.trim() ? players.filter((p) => p.label.toLowerCase().includes(search.trim().toLowerCase())) : players;

  return (
    <>
      <div className="row player-pick">
        <label className="grow">Player
          <select value={picked.id} onChange={(e) => setParams({ id: e.target.value }, { replace: true })}>
            {!matches.includes(picked) && <option value={picked.id}>{picked.label}</option>}
            {matches.map((p) => <option key={p.id} value={p.id}>{p.label}</option>)}
          </select>
        </label>
        <label>Filter<input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Name or position" /></label>
      </div>
      <PlayerProfile key={picked.id} playerId={picked.id} seasons={picked.seasons} />
    </>
  );
}

function PlayerProfile({ playerId, seasons }: { playerId: number; seasons: RosterRow[] }) {
  const { seasons: allSeasons } = useSeason();
  const playerQ = useQuery({ queryKey: ["player", playerId], queryFn: () => api.player(playerId) });
  const p = playerQ.data;
  const latest = seasons[seasons.length - 1];
  const first = seasons[0];
  const arch = findArchetype(latest.position, latest.archetype);
  const teamOf = (seasonId: number) => allSeasons.find((s) => s.season_id === seasonId)?.my_team ?? "";
  const ovrDelta = seasons.length > 1 && latest.overall != null && first.overall != null ? latest.overall - first.overall : null;

  const bio = p ? [
    p.recruit_stars ? `${"★".repeat(p.recruit_stars)} recruit` : null,
    p.hometown ? `${p.hometown}${p.home_state ? `, ${p.home_state}` : ""}` : null,
    p.acquired_via ? `via ${nice(p.acquired_via)}` : null,
    p.departure_reason ? `departed: ${nice(p.departure_reason)}` : null,
  ].filter(Boolean).join(" · ") : "";

  const pathColumns: Column<RosterRow>[] = [
    { key: "year", label: "Year", value: (r) => r.year },
    { key: "team", label: "Team", value: (r) => teamOf(r.season_id) },
    { key: "position", label: "Pos", value: (r) => r.position },
    { key: "jersey", label: "#", value: (r) => r.jersey },
    { key: "class", label: "Class", value: (r) => `${r.class_year}${r.redshirting ? " (RS)" : ""}` },
    { key: "overall", label: "OVR", value: (r) => r.overall },
    { key: "dev", label: "Dev", value: (r) => r.dev_trait },
    { key: "arch", label: "Archetype", value: (r) => r.archetype },
  ];

  return (
    <>
      <h1>{latest.first_name} {latest.last_name}</h1>
      <ErrorNote error={playerQ.error} />
      {bio && <p className="hint">{bio}</p>}
      <div className="tiles">
        <div className="tile"><span>Seasons</span><strong>{seasons.length}</strong></div>
        <div className="tile"><span>Current OVR</span><strong>{latest.overall ?? "—"}</strong>
          {ovrDelta !== null && <small className={ovrDelta >= 0 ? "up" : "down"}>{ovrDelta >= 0 ? "▲ +" : "▼ "}{ovrDelta} since {first.year}</small>}</div>
        <div className="tile"><span>Position</span><strong>{latest.position}</strong></div>
        <div className="tile"><span>Dev trait</span><strong>{latest.dev_trait ?? "—"}</strong></div>
        <div className="tile"><span>Archetype</span><strong>{latest.archetype ?? "—"}</strong></div>
      </div>
      {arch && <p className="hint"><strong>{arch.name}</strong> · built on {arch.builtOn.join(", ")} · good at: {arch.strength.toLowerCase()}
        {" "}· weak spot: {arch.weakness.toLowerCase()}</p>}

      <Card title="Career path">
        <DataTable rows={seasons} columns={pathColumns} rowKey={(r) => r.season_id} />
      </Card>
      <PlayerStats playerId={playerId} />
      <Ratings playerId={playerId} seasons={seasons} />
      <Honors playerId={playerId} seasons={seasons} />
    </>
  );
}

// --- Stats -------------------------------------------------------------------------
function PlayerStats({ playerId }: { playerId: number }) {
  const logs = useQueries({
    queries: CATEGORIES.map((c) => ({ queryKey: ["log", c.key, "player", playerId], queryFn: () => api.gameLog(c.key, { playerId }) })),
  });
  const loading = logs.some((q) => q.isLoading);
  const withRows = CATEGORIES.map((cat, i) => ({ cat, rows: logs[i].data ?? [] })).filter((x) => x.rows.length);
  return (
    <Card title="Stats">
      <ErrorNote error={logs.find((q) => q.error)?.error} />
      {loading ? <p>Loading…</p> : withRows.length === 0 ? <p className="hint">No game stats yet.</p>
        : withRows.map(({ cat, rows }) => <CategoryStats key={cat.key} cat={cat} rows={rows} />)}
    </Card>
  );
}

function CategoryStats({ cat, rows }: { cat: StatCategory; rows: LogRow[] }) {
  const seasonLines = statLines(cat, rows, "season");
  const career = statLines(cat, rows, "career").map((l) => ({ ...l, key: "career", when: `Career ${l.when}` }));
  const games = statLines(cat, rows, "game");
  const cols = statColumns(cat);
  const [trend, setTrend] = useState(cat.sortBy);
  const trendLabel = cols.find((c) => c.name === trend)?.label ?? trend;

  return (
    <div className="stat-block">
      <h3>{cat.label}</h3>
      <DataTable rows={[...seasonLines, ...career]} rowKey={(r) => r.key}
        columns={statTableColumns(cat, [{ key: "when", label: "Year", value: (r) => r.when }, { key: "games", label: "G", value: (r) => r.games }])} />
      <details>
        <summary>{cat.label} game log ({games.length})</summary>
        {games.length > 1 && (
          <>
            <label className="inline">Trend
              <select value={trend} onChange={(e) => setTrend(e.target.value)}>
                {cols.map((c) => <option key={c.name} value={c.name}>{c.label}</option>)}
              </select>
            </label>
            <LinesChart title={`${trendLabel} by game`} valueLabel={trendLabel} x={games.map((g) => g.when)}
              series={[{ id: "v", label: trendLabel, color: SERIES[0],
                points: new Map(games.filter((g) => g.stats[trend] != null).map((g) => [g.when, g.stats[trend]!])) }]} />
          </>
        )}
        <DataTable rows={games} rowKey={(r) => r.key} limit={15} columns={statTableColumns(cat, [
          { key: "when", label: "Game", value: (r) => r.when }, { key: "opp", label: "Opponent", value: (r) => r.opponent },
        ])} />
      </details>
    </div>
  );
}

// --- Ratings ---------------------------------------------------------------------------
function Ratings({ playerId, seasons }: { playerId: number; seasons: RosterRow[] }) {
  const q = useQuery({ queryKey: ["ratings", playerId], queryFn: () => api.ratingsFor(playerId) });
  const [tab, setTab] = useState<"progression" | "enter">("progression");
  const ratings = q.data ?? [];
  return (
    <Card title="Ratings">
      <div className="chips">
        <button className={tab === "progression" ? "chip active" : "chip"} onClick={() => setTab("progression")}>Progression</button>
        <button className={tab === "enter" ? "chip active" : "chip"} onClick={() => setTab("enter")}>Enter ratings</button>
      </div>
      <ErrorNote error={q.error} />
      {q.isLoading ? <p>Loading…</p> : tab === "progression"
        ? <RatingProgression ratings={ratings} seasons={seasons} onEnter={() => setTab("enter")} />
        : <EnterRatings playerId={playerId} seasons={seasons} ratings={ratings} />}
    </Card>
  );
}

function RatingProgression({ ratings, seasons, onEnter }: { ratings: api.RatingRow[]; seasons: RosterRow[]; onEnter: () => void }) {
  const yearOf = (sid: number) => seasons.find((s) => s.season_id === sid)?.year ?? 0;
  const attrs = [...new Set(ratings.map((r) => r.attribute))].sort((a, b) => Number(b === "Overall") - Number(a === "Overall") || a.localeCompare(b));
  const [picked, setPicked] = useState<string[]>(() => attrs.slice(0, 5));
  const [colors, setColors] = useState(() => assignColors(attrs.slice(0, 5), new Map()));
  if (!ratings.length) {
    return <p className="hint">No rating snapshots yet. <button className="link" onClick={onEnter}>Enter some</button>: a preseason
      and a postseason snapshot each season show how much he developed.</p>;
  }
  const snaps = [...new Map(ratings.map((r) => [`${yearOf(r.season_id)} ${r.phase}`, snapshotOrder(yearOf(r.season_id), r.phase)]))]
    .sort((a, b) => a[1] - b[1]).map(([label]) => label);
  const value = (attr: string, snap: string) =>
    ratings.find((r) => r.attribute === attr && `${yearOf(r.season_id)} ${r.phase}` === snap)?.value ?? null;

  function toggle(a: string) {
    const next = picked.includes(a) ? picked.filter((x) => x !== a) : picked.length < SERIES.length ? [...picked, a] : picked;
    setPicked(next);
    setColors(assignColors(next, colors));
  }

  return (
    <>
      <p className="hint">Pick up to {SERIES.length} ratings to chart.</p>
      <div className="chips">
        {attrs.map((a) => (
          <button key={a} className={picked.includes(a) ? "chip active" : "chip"} onClick={() => toggle(a)}>
            {picked.includes(a) && <span className="key-dot" style={{ background: colors.get(a) }} />}{a}
          </button>
        ))}
      </div>
      {picked.length > 0 && snaps.length > 1 && (
        <LinesChart title="Ratings by snapshot" valueLabel="Rating" x={snaps} series={picked.map((a) => ({
          id: a, label: a, color: colors.get(a)!,
          points: new Map(snaps.map((s) => [s, value(a, s)]).filter((e): e is [string, number] => e[1] !== null)),
        }))} />
      )}
      <DataTable rows={attrs} rowKey={(a) => a} columns={[
        { key: "attr", label: "Rating", value: (a) => a },
        ...snaps.map((s) => ({ key: s, label: s, value: (a: string) => value(a, s) })),
      ]} />
    </>
  );
}

function EnterRatings({ playerId, seasons, ratings }: { playerId: number; seasons: RosterRow[]; ratings: api.RatingRow[] }) {
  const newestFirst = [...seasons].reverse();
  const [seasonId, setSeasonId] = useState(newestFirst[0].season_id);
  const [phase, setPhase] = useState<RatingPhase>("preseason");
  const season = seasons.find((s) => s.season_id === seasonId)!;
  const saved = ratings.filter((r) => r.season_id === seasonId && r.phase === phase);
  return (
    <>
      <div className="row">
        <label>Season
          <select value={seasonId} onChange={(e) => setSeasonId(Number(e.target.value))}>
            {newestFirst.map((s) => <option key={s.season_id} value={s.season_id}>{s.year} · {s.position}</option>)}
          </select>
        </label>
        <label>Phase
          <select value={phase} onChange={(e) => setPhase(e.target.value as RatingPhase)}>
            {RATING_PHASES.map((p) => <option key={p}>{p}</option>)}
          </select>
        </label>
      </div>
      <RatingForm key={`${seasonId}-${phase}`} playerId={playerId} season={season} phase={phase} saved={saved} />
    </>
  );
}

function RatingForm({ playerId, season, phase, saved }: { playerId: number; season: RosterRow; phase: RatingPhase; saved: api.RatingRow[] }) {
  const qc = useQueryClient();
  const attrs = ratingFormAttributes(season.position, season.archetype, saved.map((r) => r.attribute));
  const [v, setV] = useState<Record<string, string>>(() =>
    Object.fromEntries(attrs.map((a) => [a.rating, String(saved.find((r) => r.attribute === a.rating)?.value ?? "")])));
  const arch = findArchetype(season.position, season.archetype);
  const save = useMutation({
    mutationFn: () => {
      const out: Record<string, number | null> = {};
      for (const [k, s] of Object.entries(v)) {
        const n = s.trim() === "" ? null : Number(s);
        if (n !== null && !(Number.isInteger(n) && n >= 0 && n <= 99)) throw new Error(`${k} should be a whole number from 0 to 99.`);
        out[k] = n;
      }
      return api.saveRatings(playerId, season.season_id, phase, out);
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["ratings", playerId] });
      qc.invalidateQueries({ queryKey: ["roster"] });
      qc.invalidateQueries({ queryKey: ["rosterAll"] });
      qc.invalidateQueries({ queryKey: ["ratingHistory"] });
    },
  });

  function submit(e: FormEvent) {
    e.preventDefault();
    save.mutate();
  }

  return (
    <form onSubmit={submit}>
      <p className="hint">
        {arch ? <>★ = the ratings that build a {arch.name}'s Overall, listed first. </>
          : <>Give him an archetype on the <Link to="/roster">Roster</Link> to list its key ratings first. </>}
        Then the key {season.position} ratings. Tap a ⓘ for the numbers where a rating changes behavior. Blank = not recorded.
      </p>
      <div className="rating-grid">
        {attrs.map(({ rating, star }) => (
          <label key={rating} className={star ? "star" : undefined}>
            <span>{star ? "★ " : ""}{rating}
              {RATING_HELP[rating] && <span className="help" title={RATING_HELP[rating]} tabIndex={0}
                onClick={(e) => { e.preventDefault(); window.alert(`${rating}: ${RATING_HELP[rating]}`); }}> ⓘ</span>}
            </span>
            <input type="number" inputMode="numeric" min={0} max={99} value={v[rating]}
              onChange={(e) => setV({ ...v, [rating]: e.target.value })} />
          </label>
        ))}
      </div>
      <button type="submit" className="primary" disabled={save.isPending}>Save {season.year} {phase} ratings</button>
      {save.isSuccess && <Notice kind="ok">Saved {save.data} ratings.</Notice>}
      <ErrorNote error={save.error} />
    </form>
  );
}

// --- Honors -------------------------------------------------------------------------
function Honors({ playerId, seasons }: { playerId: number; seasons: RosterRow[] }) {
  const qc = useQueryClient();
  const awardsQ = useQuery({ queryKey: ["awards", playerId], queryFn: () => api.awards(playerId) });
  const aaQ = useQuery({ queryKey: ["allAmericans", playerId], queryFn: () => api.allAmericans(playerId) });
  const newestFirst = [...seasons].reverse();
  const [a, setA] = useState({ season: String(newestFirst[0].season_id), name: "", result: "winner" });
  const [aa, setAa] = useState({ season: String(newestFirst[0].season_id), level: "first" });
  const refresh = () => {
    qc.invalidateQueries({ queryKey: ["awards", playerId] });
    qc.invalidateQueries({ queryKey: ["allAmericans", playerId] });
  };
  const addAward = useMutation({
    mutationFn: () => {
      if (!a.name.trim()) throw new Error("Pick or type an award.");
      return api.addAward({ season_id: Number(a.season), player_id: playerId, award_name: a.name, result: a.result });
    },
    onSuccess: () => { setA({ ...a, name: "" }); refresh(); },
  });
  const addAa = useMutation({
    mutationFn: () => api.addAllAmerican({ season_id: Number(aa.season), player_id: playerId, team_level: aa.level,
      position: seasons.find((s) => s.season_id === Number(aa.season))?.position ?? null }),
    onSuccess: refresh,
  });
  const remove = useMutation({
    mutationFn: (fn: () => Promise<void>) => fn(),
    onSuccess: refresh,
  });
  const awards = [...(awardsQ.data ?? [])].sort((x, y) => (y.season?.year ?? 0) - (x.season?.year ?? 0));
  const order = (level: string) => ALL_AMERICAN_TEAMS.indexOf(level as (typeof ALL_AMERICAN_TEAMS)[number]);
  const aas = [...(aaQ.data ?? [])].sort((x, y) => (y.season?.year ?? 0) - (x.season?.year ?? 0) || order(x.team_level) - order(y.team_level));

  return (
    <Card title="Honors">
      <ErrorNote error={awardsQ.error ?? aaQ.error ?? remove.error} />
      <div className="two-col">
        <div>
          <h3>Awards</h3>
          {awards.length === 0 ? <p className="hint">No awards yet.</p> : (
            <ul className="plain">
              {awards.map((w) => (
                <li key={w.award_id}>{w.season?.year} · <strong>{w.award_name}</strong> · {w.result}{" "}
                  <button className="link" onClick={() => window.confirm(`Remove ${w.award_name} (${w.season?.year})?`)
                    && remove.mutate(() => api.deleteAward(w.award_id))}>remove</button></li>
              ))}
            </ul>
          )}
          <form className="form-grid" onSubmit={(e) => { e.preventDefault(); addAward.mutate(); }}>
            <label>Season<select value={a.season} onChange={(e) => setA({ ...a, season: e.target.value })}>
              {newestFirst.map((s) => <option key={s.season_id} value={s.season_id}>{s.year}</option>)}</select></label>
            <label>Award<input list="awards" value={a.name} onChange={(e) => setA({ ...a, name: e.target.value })} placeholder="Pick or type…" /></label>
            <datalist id="awards">{AWARDS.map((w) => <option key={w} value={w} />)}</datalist>
            <label>Result<select value={a.result} onChange={(e) => setA({ ...a, result: e.target.value })}>
              {AWARD_RESULTS.map((r) => <option key={r}>{r}</option>)}</select></label>
            <div className="form-actions"><button type="submit" disabled={addAward.isPending}>Add award</button></div>
          </form>
          <ErrorNote error={addAward.error} />
        </div>
        <div>
          <h3>All-American & All-Conference</h3>
          {aas.length === 0 ? <p className="hint">No All-American or All-Conference teams yet.</p> : (
            <ul className="plain">
              {aas.map((x) => (
                <li key={`${x.season_id}-${x.team_level}`}>{x.season?.year} · <strong>{teamLabel(x.team_level)}</strong>{x.position ? ` · ${x.position}` : ""}{" "}
                  <button className="link" onClick={() => window.confirm(`Remove ${x.season?.year} ${teamLabel(x.team_level)}?`)
                    && remove.mutate(() => api.deleteAllAmerican(x))}>remove</button></li>
              ))}
            </ul>
          )}
          <form className="form-grid" onSubmit={(e) => { e.preventDefault(); addAa.mutate(); }}>
            <label>Season<select value={aa.season} onChange={(e) => setAa({ ...aa, season: e.target.value })}>
              {newestFirst.map((s) => <option key={s.season_id} value={s.season_id}>{s.year}</option>)}</select></label>
            <label>Team<select value={aa.level} onChange={(e) => setAa({ ...aa, level: e.target.value })}>
              <optgroup label="All-American">
                {ALL_AMERICAN_TEAMS.filter((t) => !t.startsWith("conference")).map((t) => <option key={t} value={t}>{TEAM_HONOR_LABELS[t]}</option>)}
              </optgroup>
              <optgroup label="All-Conference">
                {ALL_AMERICAN_TEAMS.filter((t) => t.startsWith("conference")).map((t) => <option key={t} value={t}>{TEAM_HONOR_LABELS[t]}</option>)}
              </optgroup>
            </select></label>
            <div className="form-actions"><button type="submit" disabled={addAa.isPending}>Add team</button></div>
          </form>
          <ErrorNote error={addAa.error} />
        </div>
      </div>
    </Card>
  );
}
