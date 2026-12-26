import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { Link } from "react-router";
import { DataTable } from "../components/DataTable";
import type { Column } from "../components/DataTable";
import { useSeason } from "../components/SeasonContext";
import { Card, ErrorNote } from "../components/ui";
import { CATEGORIES } from "../domain";
import * as api from "../lib/api";
import { TEAM_RECORDS, teamRecord } from "../lib/analysis";
import { result } from "../lib/games";
import { statColumns, statLines, statTableColumns, topBy } from "../lib/stats";
import type { StatLine } from "../lib/stats";

const SCOPES = [
  { key: "season", label: "Season leaders" },
  { key: "career", label: "Career records" },
  { key: "game", label: "Single-game records" },
] as const;

const playerLink = (r: StatLine) => <Link to={`/players?id=${r.player_id}`}>{r.player}</Link>;

export function LeadersPage() {
  const { season } = useSeason();
  const [scope, setScope] = useState<(typeof SCOPES)[number]["key"]>(season ? "season" : "career");
  const [catKey, setCatKey] = useState(CATEGORIES[0].key);
  const [top, setTop] = useState(10);
  const cat = CATEGORIES.find((c) => c.key === catKey)!;
  const [sortBy, setSortBy] = useState<Record<string, string>>({});
  const sort = sortBy[catKey] ?? cat.sortBy;
  const seasonId = scope === "season" ? season?.season_id : undefined;
  const logQ = useQuery({
    queryKey: ["log", catKey, scope === "season" ? "season" : "all", seasonId ?? "all"],
    queryFn: () => api.gameLog(catKey, seasonId ? { seasonId } : {}),
    enabled: scope !== "season" || !!seasonId,
  });
  const lines = topBy(statLines(cat, logQ.data ?? [], scope), sort, top);

  const lead: Column<StatLine>[] = [
    { key: "rank", label: "#", value: (r) => lines.indexOf(r) + 1 },
    { key: "player", label: "Player", value: (r) => r.player, render: playerLink },
    scope === "game" ? { key: "when", label: "Game", value: (r) => `${r.when} vs ${r.opponent}` }
      : { key: "when", label: scope === "career" ? "Years" : "Year", value: (r) => r.when },
    ...(scope !== "game" ? [{ key: "games", label: "G", value: (r: StatLine) => r.games }] : []),
  ];

  return (
    <>
      <h1>Leaders & records</h1>
      <div className="chips">
        {SCOPES.map((s) => (
          <button key={s.key} className={s.key === scope ? "chip active" : "chip"} disabled={s.key === "season" && !season}
            onClick={() => setScope(s.key)}>{s.label}</button>
        ))}
      </div>
      {scope === "season" && season && <p className="hint">{season.year} season. Change it with the season picker at the top.</p>}

      <Card>
        <div className="chips">
          {CATEGORIES.map((c) => (
            <button key={c.key} className={c.key === catKey ? "chip active" : "chip"} onClick={() => setCatKey(c.key)}>{c.label}</button>
          ))}
        </div>
        <div className="row">
          <label>Rank by
            <select value={sort} onChange={(e) => setSortBy({ ...sortBy, [catKey]: e.target.value })}>
              {statColumns(cat).map((c) => <option key={c.name} value={c.name}>{c.label}</option>)}
            </select>
          </label>
          <label>Show top
            <select value={top} onChange={(e) => setTop(Number(e.target.value))}>
              {[5, 10, 25, 50].map((n) => <option key={n}>{n}</option>)}
            </select>
          </label>
        </div>
        <ErrorNote error={logQ.error} />
        {logQ.isLoading ? <p>Loading…</p> : (
          <DataTable rows={lines} rowKey={(r) => r.key} columns={statTableColumns(cat, lead)} empty="No stats yet." />
        )}
      </Card>

      <TeamRecords />
    </>
  );
}

function TeamRecords() {
  const q = useQuery({ queryKey: ["gamesFull", "all"], queryFn: () => api.allGames() });
  const games = q.data ?? [];
  return (
    <Card title="Team single-game records">
      <ErrorNote error={q.error} />
      {q.isLoading ? <p>Loading…</p> : games.every((g) => !result(g)) ? <p className="hint">No games played yet.</p> : (
        <div className="records">
          {TEAM_RECORDS.map((rec) => (
            <div key={rec.title}>
              <h3>{rec.title}</h3>
              <ol className="plain">
                {teamRecord(games, rec).map((g) => (
                  <li key={g.game_id}><strong>{rec.value(g)}</strong> · {g.year} W{g.week} vs {g.opponent} ({result(g)} {g.my_score}-{g.opp_score})</li>
                ))}
              </ol>
            </div>
          ))}
        </div>
      )}
    </Card>
  );
}
