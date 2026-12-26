import { useQuery } from "@tanstack/react-query";
import { Link } from "react-router";
import { DataTable } from "../components/DataTable";
import { MarginChart } from "../components/charts";
import { Card, ErrorNote } from "../components/ui";
import { GAME_TYPE_LABELS, formatMmss } from "../domain";
import * as api from "../lib/api";
import { dataChecks, margin, played, record, turnoverMargin } from "../lib/analysis";
import { result } from "../lib/games";
import type { GameFull } from "../lib/games";
import type { RosterRow, Season } from "../lib/types";

const AT = { home: "vs", away: "@", neutral: "vs (N)" } as const;

export function SeasonSummary({ season, roster }: { season: Season; roster: RosterRow[] }) {
  const sid = season.season_id;
  const gamesQ = useQuery({ queryKey: ["gamesFull", sid], queryFn: () => api.allGames(sid) });
  const passQ = useQuery({ queryKey: ["log", "passing", "season", sid], queryFn: () => api.gameLog("passing", { seasonId: sid }) });
  const rushQ = useQuery({ queryKey: ["log", "rushing", "season", sid], queryFn: () => api.gameLog("rushing", { seasonId: sid }) });
  const games = gamesQ.data ?? [];
  const rec = record(games);
  const done = played(games);

  if (gamesQ.isLoading) return <p>Loading…</p>;
  const issues = passQ.data && rushQ.data ? dataChecks(games, passQ.data, rushQ.data, roster) : [];

  return (
    <>
      <ErrorNote error={gamesQ.error ?? passQ.error ?? rushQ.error} />
      <div className="tiles">
        <div className="tile"><span>Record</span><strong>{rec.wins}-{rec.losses}{rec.ties ? `-${rec.ties}` : ""}</strong></div>
        <div className="tile"><span>Conference</span><strong>{rec.confWins}-{rec.confLosses}</strong></div>
        <div className="tile"><span>Points / game</span><strong>{rec.ppg ?? "—"}</strong></div>
        <div className="tile"><span>Allowed / game</span><strong>{rec.papg ?? "—"}</strong></div>
        <div className="tile"><span>Final AP rank</span><strong>{season.final_rank ?? "—"}</strong></div>
      </div>

      <Card title="Schedule & results" actions={<Link to="/games">Enter a game →</Link>}>
        <DataTable<GameFull> rows={games} rowKey={(g) => g.game_id} empty="No games yet."
          columns={[
            { key: "week", label: "Wk", value: (g) => g.week },
            { key: "opp", label: "Opponent", value: (g) => `${AT[g.location]} ${g.opp_rank ? `#${g.opp_rank} ` : ""}${g.opponent}`,
              render: (g) => <Link to={`/games?game=${g.game_id}`}>{AT[g.location]} {g.opp_rank ? `#${g.opp_rank} ` : ""}{g.opponent}</Link> },
            { key: "score", label: "Result", value: (g) => (result(g) ? `${result(g)} ${g.my_score}-${g.opp_score}` : "") },
            { key: "type", label: "Type", value: (g) => (g.game_type === "regular" ? "" : GAME_TYPE_LABELS[g.game_type]) },
            { key: "tags", label: "", value: (g) => [g.is_rivalry_game && "Rivalry", g.is_conference_game && "Conf", g.weather].filter(Boolean).join(" · ") },
            { key: "offStyle", label: "Opp offense", value: (g) => (g.sc.opp_offense_style as string) ?? null },
            { key: "defStyle", label: "Opp defense", value: (g) => (g.sc.opp_defense_style as string) ?? null },
            { key: "myYds", label: "Our yds", value: (g) => g.my.total_yards ?? null },
            { key: "oppYds", label: "Their yds", value: (g) => g.opp.total_yards ?? null },
            { key: "to", label: "TO +/-", value: turnoverMargin, signed: true },
            { key: "top", label: "TOP", value: (g) => (g.my.possession_seconds != null ? formatMmss(g.my.possession_seconds) : null) },
          ]} />
        {done.length > 0 && (
          <MarginChart games={done.map((g) => ({ week: g.week, label: `${AT[g.location]} ${g.opponent}, ${g.my_score}-${g.opp_score}`,
            margin: margin(g), result: result(g)! }))} />
        )}
      </Card>

      <details className="card checks">
        <summary><strong>Data checks</strong> · {issues.length === 0 ? "all pass" : `${issues.length} to look at`}</summary>
        {issues.length === 0 ? <p className="hint">Box scores, team stats and scores agree.</p> : (
          <DataTable rows={issues} rowKey={(i) => `${i.check}-${i.week}-${i.detail}`} columns={[
            { key: "sev", label: "", value: (i) => i.severity,
              render: (i) => <span className={`sev sev-${i.severity}`}>{{ error: "✖ Error", warning: "▲ Warning", info: "ℹ Info" }[i.severity]}</span> },
            { key: "week", label: "Wk", value: (i) => i.week },
            { key: "check", label: "Check", value: (i) => i.check },
            { key: "detail", label: "Detail", value: (i) => i.detail },
          ]} />
        )}
      </details>
    </>
  );
}
