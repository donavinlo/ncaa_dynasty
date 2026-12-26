import { useQuery } from "@tanstack/react-query";
import { Suspense, lazy } from "react";
import { Link } from "react-router";
import { useSeason } from "../components/SeasonContext";
import { Card, ErrorNote, Notice } from "../components/ui";
import { POSITION_GROUPS, findArchetype } from "../domain";
import * as api from "../lib/api";

// The season summary has charts; it loads after the welcome screen so sign-in stays fast.
const SeasonSummary = lazy(() => import("./SeasonSummary").then((m) => ({ default: m.SeasonSummary })));

export function HomePage() {
  const { season, loading } = useSeason();
  const teamsQ = useQuery({ queryKey: ["teams", 2026], queryFn: () => api.teamsForYear(2026) });
  const rosterQ = useQuery({ queryKey: ["roster", season?.season_id], queryFn: () => api.roster(season!.season_id),
    enabled: !!season });

  if (loading) return <p>Loading…</p>;
  if (!season) {
    return (
      <>
        <h1>Welcome</h1>
        <ErrorNote error={teamsQ.error} />
        {teamsQ.data?.length === 0 ? (
          <Notice kind="warn">No teams are visible. Your account probably isn't on the allowlist yet: see
            {" "}<Link to="/setup">Setup → Account</Link>.</Notice>
        ) : (
          <Notice>Start on <Link to="/setup">Setup</Link>: create your first season and pick your team.</Notice>
        )}
      </>
    );
  }

  const rows = rosterQ.data ?? [];
  const counts = new Map<string, number>();
  for (const r of rows) counts.set(POSITION_GROUPS[r.position], (counts.get(POSITION_GROUPS[r.position]) ?? 0) + 1);
  const noArchetype = rows.filter((r) => !findArchetype(r.position, r.archetype)).length;

  return (
    <>
      <h1>{season.year} {season.my_team}</h1>
      <Suspense fallback={<p>Loading…</p>}>
        <SeasonSummary season={season} roster={rows} />
      </Suspense>
      <Card title="Roster">
        <p>{rows.length} players{season.head_coach ? ` · Coach ${season.head_coach}` : ""}</p>
        <div className="chips">{[...counts].map(([g, n]) => <span key={g} className="chip">{g} {n}</span>)}</div>
        {noArchetype > 0 && (
          <p className="hint">{noArchetype === 1 ? "1 player has" : `${noArchetype} players have`} no archetype (or one
            that doesn't fit his position).
            {" "}<Link to="/roster">Set them on the roster</Link>.</p>
        )}
      </Card>
    </>
  );
}
