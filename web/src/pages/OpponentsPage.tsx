import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { Link } from "react-router";
import { DataTable } from "../components/DataTable";
import { CategoryBars, ResultScatter } from "../components/charts";
import { Card, ErrorNote, Notice } from "../components/ui";
import { OPP_PLAYER_STATS, OPP_ROLES } from "../domain";
import * as api from "../lib/api";
import {
  SPLITS, keyPlayerResults, margin, played, resultsByArchetype, splitSummary, threats, turnoverMargin,
} from "../lib/analysis";
import type { SplitRow } from "../lib/analysis";
import { result } from "../lib/games";
import type { GameFull } from "../lib/games";

const X_AXES: { label: string; value: (g: GameFull) => number | null }[] = [
  ["Opp rush defense rank", "opp_def_rush_rank"], ["Opp pass defense rank", "opp_def_pass_rank"],
  ["Opp total defense rank", "opp_def_total_rank"], ["Opp rush offense rank", "opp_off_rush_rank"],
  ["Opp pass offense rank", "opp_off_pass_rank"], ["Opp SOS rank", "opp_sos_rank"],
  ["Opp defense OVR", "opp_defense_overall"], ["Opp offense OVR", "opp_offense_overall"],
].map(([label, col]) => ({ label, value: (g: GameFull) => (typeof g.sc[col] === "number" ? (g.sc[col] as number) : null) }));

const Y_AXES: { label: string; value: (g: GameFull) => number | null }[] = [
  { label: "Our rush yards", value: (g) => g.my.rush_yards ?? null },
  { label: "Our pass yards", value: (g) => g.my.pass_yards ?? null },
  { label: "Our total yards", value: (g) => g.my.total_yards ?? null },
  { label: "Points scored", value: (g) => g.my_score },
  { label: "Their rush yards", value: (g) => g.opp.rush_yards ?? null },
  { label: "Their pass yards", value: (g) => g.opp.pass_yards ?? null },
  { label: "Points allowed", value: (g) => g.opp_score },
  { label: "Margin", value: margin },
  { label: "Turnover margin", value: turnoverMargin },
];

export function OpponentsPage() {
  const q = useQuery({ queryKey: ["gamesFull", "all"], queryFn: () => api.allGames() });
  const [years, setYears] = useState<number[] | null>(null);
  if (q.isLoading) return <p>Loading…</p>;
  const all = played(q.data ?? []);
  if (!all.length) {
    return <><ErrorNote error={q.error} /><Notice>Play some games first. Scouting on <Link to="/games">Games</Link> powers this page.</Notice></>;
  }
  const allYears = [...new Set(all.map((g) => g.year))].sort();
  const chosen = years ?? allYears;
  const games = all.filter((g) => chosen.includes(g.year));

  return (
    <>
      <h1>Opponent analysis</h1>
      <p className="hint">How your team does against different kinds of opponents, across every season you've logged.</p>
      <div className="chips">
        {allYears.map((y) => (
          <button key={y} className={chosen.includes(y) ? "chip active" : "chip"}
            onClick={() => setYears(chosen.includes(y) ? chosen.filter((x) => x !== y) : [...chosen, y].sort())}>{y}</button>
        ))}
      </div>
      {games.length === 0 ? <p className="hint">Pick at least one season.</p> : (
        <>
          <Splits games={games} />
          <Scatter games={games} />
          <Threats games={games} />
          <KeyPlayers games={games} />
        </>
      )}
    </>
  );
}

function Splits({ games }: { games: GameFull[] }) {
  const [label, setLabel] = useState(SPLITS[0].label);
  const split = SPLITS.find((s) => s.label === label)!;
  const rows = splitSummary(games, split);
  const avgCol = (key: keyof SplitRow, l: string) => ({ key, label: l, value: (r: SplitRow) => r[key] as number | null, digits: 1 });
  return (
    <Card title="Splits">
      <label className="inline">Split by<select value={label} onChange={(e) => setLabel(e.target.value)}>
        {SPLITS.map((s) => <option key={s.label}>{s.label}</option>)}</select></label>
      <CategoryBars title={`Win % by ${label.toLowerCase()}`} valueLabel="win %" unit="%" domain={[0, 100]}
        data={rows.map((r) => ({ key: r.key, value: r.winPct, n: r.games }))} />
      <DataTable rows={rows} rowKey={(r) => r.key} columns={[
        { key: "key", label, value: (r) => r.key },
        { key: "games", label: "G", value: (r) => r.games },
        { key: "rec", label: "W-L", value: (r) => `${r.wins}-${r.losses}` },
        { key: "winPct", label: "Win %", value: (r) => r.winPct, digits: 1 },
        avgCol("ptsFor", "Pts for"), avgCol("ptsAgainst", "Pts against"),
        { ...avgCol("avgMargin", "Margin"), signed: true },
        avgCol("myPass", "Our pass"), avgCol("myRush", "Our rush"), avgCol("oppPass", "Their pass"), avgCol("oppRush", "Their rush"),
        { ...avgCol("toMargin", "TO +/-"), signed: true },
      ]} />
    </Card>
  );
}

function Scatter({ games }: { games: GameFull[] }) {
  const [xi, setXi] = useState(0);
  const [yi, setYi] = useState(0);
  const x = X_AXES[xi];
  const y = Y_AXES[yi];
  const points = games.filter((g) => x.value(g) !== null && y.value(g) !== null)
    .map((g) => ({ x: x.value(g)!, y: y.value(g)!, result: result(g), label: `${g.year} W${g.week} vs ${g.opponent} (${g.my_score}-${g.opp_score})` }));
  return (
    <Card title="Matchup scatter">
      <p className="hint">Rank 1 = best in the nation, so further left means a tougher unit.</p>
      <div className="row">
        <label>X axis<select value={xi} onChange={(e) => setXi(Number(e.target.value))}>
          {X_AXES.map((a, i) => <option key={a.label} value={i}>{a.label}</option>)}</select></label>
        <label>Y axis<select value={yi} onChange={(e) => setYi(Number(e.target.value))}>
          {Y_AXES.map((a, i) => <option key={a.label} value={i}>{a.label}</option>)}</select></label>
      </div>
      {points.length === 0 ? <p className="hint">No games have both values filled in yet.</p>
        : <ResultScatter title={`${y.label} vs ${x.label.toLowerCase()}`} points={points} xLabel={x.label} yLabel={y.label} />}
    </Card>
  );
}

function Threats({ games }: { games: GameFull[] }) {
  const rows = games.flatMap((g) => threats(g).map((t) => ({ ...t, g })));
  return (
    <Card title="Did we slow down their best players?">
      <p className="hint">Their #1 passer, rusher and receiver: yards per game <em>entering</em> the game vs yards against us. Uses his own
        vs-us line when entered (src = player), else his team's passing or rushing total (src = team). Negative = held under his average.</p>
      <DataTable rows={rows} rowKey={(r) => `${r.g.game_id}-${r.role}`} limit={15} empty="Enter their key players on Games → Key players." columns={[
        { key: "game", label: "Game", value: (r) => `${r.g.year} W${r.g.week} ${r.g.opponent}` },
        { key: "res", label: "Result", value: (r) => result(r.g) },
        { key: "role", label: "Role", value: (r) => r.role },
        { key: "name", label: "Player", value: (r) => r.name },
        { key: "ovr", label: "OVR", value: (r) => r.overall },
        { key: "ypg", label: "Yds/G entering", value: (r) => r.ypgEntering, digits: 1 },
        { key: "vs", label: "Yds vs us", value: (r) => r.vsUs },
        { key: "src", label: "Src", value: (r) => r.source },
        { key: "diff", label: "Diff", value: (r) => r.diff, digits: 1, signed: true },
      ]} />
    </Card>
  );
}

function KeyPlayers({ games }: { games: GameFull[] }) {
  const [roleKey, setRoleKey] = useState<string>(OPP_ROLES[0].key);
  const role = OPP_ROLES.find((r) => r.key === roleKey)!;
  const rows = keyPlayerResults(games).filter((k) => k.role === roleKey);
  const statLabel = (c: string) => OPP_PLAYER_STATS.find((s) => s.name === c)?.label ?? c;
  const leaders = rows.filter((k) => k.slot === 1 && k.overall != null && typeof k.vs_yards === "number");
  const byArch = resultsByArchetype(rows);
  return (
    <Card title="Opponent key players">
      <div className="chips">
        {OPP_ROLES.map((r) => <button key={r.key} className={r.key === roleKey ? "chip active" : "chip"} onClick={() => setRoleKey(r.key)}>{r.label}</button>)}
      </div>
      <DataTable rows={rows} rowKey={(k) => `${k.game_id}-${k.slot}`} limit={15} empty="No key players entered yet." columns={[
        { key: "game", label: "Game", value: (k) => `${k.year} W${k.week} ${k.opponent}` },
        { key: "res", label: "Result", value: (k) => k.result },
        { key: "slot", label: "#", value: (k) => k.slot },
        { key: "name", label: "Name", value: (k) => k.name },
        { key: "pos", label: "Pos", value: (k) => k.position },
        { key: "arch", label: "Archetype", value: (k) => k.archetype },
        { key: "ovr", label: "OVR", value: (k) => k.overall },
        ...[...role.seasonCols, ...role.gameCols].map((c) => ({ key: c, label: statLabel(c), value: (k: typeof rows[number]) => (k[c] as number | null) ?? null })),
        { key: "ypg", label: "Yds/G", value: (k) => k.ypg, digits: 1 },
        { key: "diff", label: "Vs-us diff", value: (k) => k.vsDiff, digits: 1, signed: true },
      ]} />
      {leaders.length > 0 ? (
        <ResultScatter title={`Their #1 ${role.label.toLowerCase().replace(/s$/, "")}: OVR vs yards against us`} xLabel="OVR" yLabel="Yards vs us"
          points={leaders.map((k) => ({ x: k.overall!, y: k.vs_yards as number, result: k.result, label: `${k.name} · ${k.year} W${k.week} ${k.opponent}` }))} />
      ) : <p className="hint">Enter OVR and a vs-us yards value to see how their leader's rating relates to production against you.</p>}

      <h3>Results by their archetype</h3>
      {byArch.length === 0 ? <p className="hint">Give their key players archetypes on <Link to="/games">Games</Link> to see which types hurt you most.</p> : (
        <DataTable rows={byArch} rowKey={(r) => r.archetype} columns={[
          { key: "arch", label: "Archetype", value: (r) => r.archetype },
          { key: "n", label: "Players", value: (r) => r.players },
          { key: "win", label: "Your win %", value: (r) => r.winPct, digits: 1 },
          { key: "vs", label: "Avg yds vs you", value: (r) => r.avgVsYards, digits: 1 },
          { key: "diff", label: "Avg vs-yards diff", value: (r) => r.avgVsDiff, digits: 1, signed: true },
        ]} />
      )}
    </Card>
  );
}
