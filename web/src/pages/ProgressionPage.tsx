import { useQuery } from "@tanstack/react-query";
import { useMemo, useState } from "react";
import { Link } from "react-router";
import { DataTable } from "../components/DataTable";
import { CategoryBars, LinesChart, SERIES, assignColors } from "../components/charts";
import { Card, ErrorNote, Notice } from "../components/ui";
import { DEV_TRAITS, POSITION_ATTRIBUTES, RATING_PHASES } from "../domain";
import * as api from "../lib/api";
import { DEVELOPMENT_DIMS, development, ovrProgression } from "../lib/analysis";
import type { ProgressionRow } from "../lib/analysis";

const ALL_RATINGS = ["Overall", ...[...new Set(Object.values(POSITION_ATTRIBUTES).flat())].filter((r) => r !== "Overall").sort()];

/** Toggle chips for a multi-select filter. Nothing picked = everything. */
function ChipFilter({ label, options, picked, onChange }: { label: string; options: string[]; picked: string[]; onChange: (v: string[]) => void }) {
  return (
    <div className="filter">
      <span className="filter-label">{label}</span>
      <div className="chips">
        {options.map((o) => (
          <button key={o} className={picked.includes(o) ? "chip active" : "chip"}
            onClick={() => onChange(picked.includes(o) ? picked.filter((x) => x !== o) : [...picked, o])}>{o}</button>
        ))}
      </div>
    </div>
  );
}

function toCsv(rows: ProgressionRow[]): string {
  const cols = Object.keys(rows[0]) as (keyof ProgressionRow)[];
  const cell = (v: unknown) => (v == null ? "" : /[",\n]/.test(String(v)) ? `"${String(v).replaceAll('"', '""')}"` : String(v));
  return [cols.join(","), ...rows.map((r) => cols.map((c) => cell(r[c])).join(","))].join("\n");
}

export function ProgressionPage() {
  const rosterQ = useQuery({ queryKey: ["rosterAll"], queryFn: api.allRoster });
  const ovrQ = useQuery({ queryKey: ["ratingHistory", "Overall"], queryFn: () => api.ratingHistory("Overall") });
  const prog = useMemo(() => ovrProgression(rosterQ.data ?? [], ovrQ.data ?? []), [rosterQ.data, ovrQ.data]);
  const [groups, setGroups] = useState<string[]>([]);
  const [years, setYears] = useState<string[]>([]);
  const [traits, setTraits] = useState<string[]>([]);
  const [archetype, setArchetype] = useState("");

  if (rosterQ.isLoading || ovrQ.isLoading) return <p>Loading…</p>;
  if (!prog.length) return <><ErrorNote error={rosterQ.error ?? ovrQ.error} /><Notice>Add players on the <Link to="/roster">Roster</Link> first.</Notice></>;

  const allGroups = [...new Set(prog.map((r) => r.positionGroup))].sort();
  const allYears = [...new Set(prog.map((r) => String(r.year)))].sort();
  const allTraits = DEV_TRAITS.filter((t) => prog.some((r) => r.dev_trait === t));
  const allArchetypes = [...new Set(prog.map((r) => r.archetypeLabel).filter((a): a is string => !!a))].sort();
  const f = prog.filter((r) => (!groups.length || groups.includes(r.positionGroup)) && (!years.length || years.includes(String(r.year)))
    && (!traits.length || traits.includes(r.dev_trait ?? "")) && (!archetype || r.archetypeLabel === archetype));

  return (
    <>
      <h1>Player progression</h1>
      <p className="hint">OVR and ratings over time for everyone who has been on your roster. More snapshots give finer progression:
        enter preseason, midseason and postseason ratings on a <Link to="/players">player's profile</Link>.</p>
      <ErrorNote error={rosterQ.error ?? ovrQ.error} />
      <Card>
        <ChipFilter label="Position group" options={allGroups} picked={groups} onChange={setGroups} />
        <ChipFilter label="Season" options={allYears} picked={years} onChange={setYears} />
        <ChipFilter label="Dev trait" options={allTraits} picked={traits} onChange={setTraits} />
        <label className="inline">Archetype
          <select value={archetype} onChange={(e) => setArchetype(e.target.value)}>
            <option value="">All</option>
            {allArchetypes.map((a) => <option key={a}>{a}</option>)}
          </select>
        </label>
      </Card>

      {f.length === 0 ? <p className="hint">No players match these filters.</p> : (
        <>
          <Card title="Player-seasons">
            <p className="hint">Start = preseason snapshot (else roster OVR) · End = latest snapshot that season · YoY = change in start
              OVR from the previous season.</p>
            <DataTable rows={f} rowKey={(r) => `${r.player_id}-${r.season_id}`} sort={{ key: "gain", desc: true }} limit={25} columns={[
              { key: "player", label: "Player", value: (r) => r.player, render: (r) => <Link to={`/players?id=${r.player_id}`}>{r.player}</Link> },
              { key: "year", label: "Year", value: (r) => r.year },
              { key: "pos", label: "Pos", value: (r) => r.position },
              { key: "arch", label: "Archetype", value: (r) => r.archetype },
              { key: "class", label: "Class", value: (r) => r.class_year },
              { key: "dev", label: "Dev", value: (r) => r.dev_trait },
              { key: "stars", label: "★", value: (r) => r.recruit_stars },
              { key: "start", label: "Start", value: (r) => r.startOvr },
              { key: "mid", label: "Mid", value: (r) => r.ovrMid },
              { key: "end", label: "End", value: (r) => r.endOvr },
              { key: "gain", label: "In-season", value: (r) => r.inSeasonGain, signed: true },
              { key: "yoy", label: "YoY", value: (r) => r.yoyChange, signed: true },
              { key: "career", label: "Career", value: (r) => r.careerGain, signed: true },
            ]} />
          </Card>
          <Drivers rows={f} />
          <Trajectories rows={f} />
          <details className="card">
            <summary><strong>Raw data for your own models</strong></summary>
            <p className="hint">One row per player-season, with every OVR snapshot and the gains above.</p>
            <a className="button" download="ovr_progression.csv"
              href={`data:text/csv;charset=utf-8,${encodeURIComponent(toCsv(prog))}`}>Download CSV</a>
          </details>
        </>
      )}
    </>
  );
}

function Drivers({ rows }: { rows: ProgressionRow[] }) {
  const [dimLabel, setDimLabel] = useState(DEVELOPMENT_DIMS[0].label);
  const [metric, setMetric] = useState<"inSeasonGain" | "yoyChange">("inSeasonGain");
  const dim = DEVELOPMENT_DIMS.find((d) => d.label === dimLabel)!;
  const data = development(rows, dim, metric).map((d) => ({ key: d.key, value: d.avg, n: d.n }));
  const metricLabel = metric === "inSeasonGain" ? "in-season gain" : "year-over-year change";
  return (
    <Card title="What drives development?">
      <div className="row">
        <label>Group by<select value={dimLabel} onChange={(e) => setDimLabel(e.target.value)}>
          {DEVELOPMENT_DIMS.map((d) => <option key={d.label}>{d.label}</option>)}</select></label>
        <label>Measure<select value={metric} onChange={(e) => setMetric(e.target.value as typeof metric)}>
          <option value="inSeasonGain">In-season gain</option><option value="yoyChange">Year-over-year change</option></select></label>
      </div>
      {data.length === 0 ? <p className="hint">Needs at least two OVR values per player (two snapshots, or two seasons).</p> : (
        <>
          <CategoryBars title={`Average ${metricLabel} (OVR) by ${dimLabel.toLowerCase()}`} valueLabel={`avg ${metricLabel}`} data={data} />
          <DataTable rows={data} rowKey={(d) => d.key} columns={[
            { key: "key", label: dimLabel, value: (d) => d.key },
            { key: "avg", label: `Avg ${metricLabel}`, value: (d) => d.value, digits: 1, signed: true },
            { key: "n", label: "Player-seasons", value: (d) => d.n },
          ]} />
        </>
      )}
    </Card>
  );
}

function Trajectories({ rows }: { rows: ProgressionRow[] }) {
  const latest = useMemo(() => {
    const m = new Map<number, ProgressionRow>();
    for (const r of [...rows].sort((a, b) => a.year - b.year)) m.set(r.player_id, r);
    return [...m.values()].sort((a, b) => (b.endOvr ?? -1) - (a.endOvr ?? -1));
  }, [rows]);
  const [picked, setPicked] = useState<number[]>(() => latest.slice(0, 5).map((r) => r.player_id));
  const [colors, setColors] = useState(() => assignColors(latest.slice(0, 5).map((r) => String(r.player_id)), new Map()));
  const [rating, setRating] = useState("Overall");
  const histQ = useQuery({ queryKey: ["ratingHistory", rating], queryFn: () => api.ratingHistory(rating), enabled: rating !== "Overall" });
  const shown = picked.filter((id) => latest.some((r) => r.player_id === id));
  const label = (id: number) => { const r = latest.find((x) => x.player_id === id); return r ? `${r.player} · ${r.position}` : String(id); };

  function setPlayers(next: number[]) {
    setPicked(next);
    setColors(assignColors(next.map(String), colors));
  }

  // Overall works without snapshots (season start and end); other ratings come from the snapshots.
  const points = new Map<number, Map<string, number>>();
  const order = new Map<string, number>();
  if (rating === "Overall") {
    for (const r of rows.filter((x) => shown.includes(x.player_id))) {
      const m = points.get(r.player_id) ?? new Map<string, number>();
      if (r.startOvr !== null) { m.set(`${r.year} start`, r.startOvr); order.set(`${r.year} start`, r.year * 10); }
      if (r.endOvr !== null && (r.ovrMid !== null || r.ovrPost !== null)) { m.set(`${r.year} end`, r.endOvr); order.set(`${r.year} end`, r.year * 10 + 5); }
      points.set(r.player_id, m);
    }
  } else {
    const yearOf = new Map(rows.map((r) => [`${r.player_id}-${r.season_id}`, r.year]));
    for (const h of histQ.data ?? []) {
      const year = yearOf.get(`${h.player_id}-${h.season_id}`);
      if (!shown.includes(h.player_id) || year === undefined) continue;
      const key = `${year} ${h.phase}`;
      order.set(key, year * 10 + RATING_PHASES.indexOf(h.phase));
      points.set(h.player_id, (points.get(h.player_id) ?? new Map()).set(key, h.value));
    }
  }
  const x = [...order].sort((a, b) => a[1] - b[1]).map(([k]) => k);

  return (
    <Card title="Trajectories">
      <div className="row">
        <label>Rating<select value={rating} onChange={(e) => setRating(e.target.value)}>
          {ALL_RATINGS.map((r) => <option key={r}>{r}</option>)}</select></label>
        <label>Add a player
          <select value="" disabled={shown.length >= SERIES.length} onChange={(e) => setPlayers([...shown, Number(e.target.value)])}>
            <option value="">{shown.length >= SERIES.length ? `Up to ${SERIES.length} players` : "Pick…"}</option>
            {latest.filter((r) => !shown.includes(r.player_id)).map((r) => <option key={r.player_id} value={r.player_id}>{label(r.player_id)}</option>)}
          </select>
        </label>
      </div>
      <div className="chips">
        {shown.map((id) => (
          <button key={id} className="chip" onClick={() => setPlayers(shown.filter((p) => p !== id))} title="Remove">
            <span className="key-dot" style={{ background: colors.get(String(id)) }} />{label(id)} ×
          </button>
        ))}
      </div>
      <ErrorNote error={histQ.error} />
      {histQ.isLoading ? <p>Loading…</p> : x.length === 0 || shown.length === 0
        ? <p className="hint">No {rating} values for these players yet.</p>
        : <LinesChart title={`${rating} over time`} valueLabel={rating} x={x}
            series={shown.map((id) => ({ id: String(id), label: label(id), color: colors.get(String(id)) ?? SERIES[0], points: points.get(id) ?? new Map() }))} />}
    </Card>
  );
}
