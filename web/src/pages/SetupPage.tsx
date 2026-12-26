import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { CellValueChangedEvent, ColDef } from "ag-grid-community";
import { AgGridReact } from "ag-grid-react";
import "../lib/grid";
import { useMemo, useState } from "react";
import type { FormEvent } from "react";
import { useSession } from "../components/AuthGate";
import { SelectCellEditor } from "../components/SelectCellEditor";
import { useSeason } from "../components/SeasonContext";
import { Card, ErrorNote, Notice, numOrNull } from "../components/ui";
import * as api from "../lib/api";
import { supabase } from "../lib/supabase";
import type { Season, TeamYear } from "../lib/types";

export function SetupPage() {
  const [tab, setTab] = useState<"seasons" | "teams" | "account">("seasons");
  return (
    <>
      <h1>Setup</h1>
      <div className="chips">
        {(["seasons", "teams", "account"] as const).map((t) => (
          <button key={t} className={t === tab ? "chip active" : "chip"} onClick={() => setTab(t)}>
            {t[0].toUpperCase() + t.slice(1)}
          </button>
        ))}
      </div>
      {tab === "seasons" && <Seasons />}
      {tab === "teams" && <Teams />}
      {tab === "account" && <Account />}
    </>
  );
}

// ---------------------------------------------------------------------------
function Seasons() {
  const { seasons, setSeasonId } = useSeason();
  const qc = useQueryClient();
  const latest = seasons.at(-1);
  const [year, setYear] = useState(String((latest?.year ?? 2025) + 1));
  const [teamId, setTeamId] = useState<string>(latest ? String(latest.my_team_id) : "");
  const [coach, setCoach] = useState(latest?.head_coach ?? "");
  const [carryOver, setCarryOver] = useState(true);
  const [message, setMessage] = useState<string | null>(null);

  const teamsQ = useQuery({ queryKey: ["teams", Number(year)], queryFn: () => api.teamsForYear(Number(year)),
    enabled: Number(year) > 1900 });
  // Fall back to every team ever (custom teams too) if the year has no list yet.
  const allQ = useQuery({ queryKey: ["teams", "latest"], queryFn: async () => {
    const years = await api.teamYears();
    return years.length ? api.teamsForYear(years.at(-1)!) : [];
  } });
  const teamOptions = (teamsQ.data?.length ? teamsQ.data : allQ.data) ?? [];

  const create = useMutation({
    mutationFn: async () => {
      const sid = await api.createSeason(Number(year), Number(teamId), coach);
      const prev = latest && latest.year < Number(year) ? latest : null;
      let carried = "";
      if (carryOver && prev) {
        const r = await api.rolloverRoster(prev.season_id, sid);
        carried = ` Carried over ${r.carried_over} players; ${r.graduated} graduated.`;
      }
      return { sid, carried };
    },
    onSuccess: ({ sid, carried }) => {
      setMessage(`Created the ${year} season.${carried}`);
      qc.invalidateQueries({ queryKey: ["seasons"] });
      qc.invalidateQueries({ queryKey: ["roster"] });
      setSeasonId(sid);
    },
  });

  function submit(e: FormEvent) {
    e.preventDefault();
    create.mutate();
  }

  return (
    <>
      {message && <Notice kind="ok">{message}</Notice>}
      <Card title="Your seasons">
        {seasons.length === 0 ? <p className="hint">No seasons yet. Create your first one below.</p> : (
          <div className="table-scroll">
            <table>
              <thead><tr><th>Year</th><th>Team</th><th>Head coach</th><th>Final AP rank</th><th>Notes</th></tr></thead>
              <tbody>{seasons.map((s) => <SeasonRow key={s.season_id} s={s} />)}</tbody>
            </table>
          </div>
        )}
      </Card>

      <Card title="Create a season">
        <form className="form-grid" onSubmit={submit}>
          <label>Year<input type="number" required min={2000} max={2200} value={year}
            onChange={(e) => setYear(e.target.value)} /></label>
          <label className="wide">Your team
            <select required value={teamId} onChange={(e) => setTeamId(e.target.value)}>
              <option value="" disabled>Pick your school…</option>
              {teamOptions.map((t) => <option key={t.team_id} value={t.team_id}>{t.name}{t.conference ? ` (${t.conference})` : ""}</option>)}
            </select>
          </label>
          <label>Head coach<input value={coach} onChange={(e) => setCoach(e.target.value)} /></label>
          {latest && Number(year) > latest.year && (
            <label className="check"><input type="checkbox" checked={carryOver}
              onChange={(e) => setCarryOver(e.target.checked)} /> Carry over returning players from {latest.year}</label>
          )}
          <div className="form-actions"><button type="submit" className="primary" disabled={create.isPending}>
            Create season</button></div>
        </form>
        <p className="hint">Not on the list (a Team Builder school)? Add it under <strong>Teams</strong> first.
          Before carrying over, set <em>Departure</em> on the roster for anyone drafted or transferring out.</p>
        <ErrorNote error={create.error} />
      </Card>
    </>
  );
}

function SeasonRow({ s }: { s: Season }) {
  const qc = useQueryClient();
  const save = useMutation({
    mutationFn: (patch: Partial<Season>) => api.updateSeason(s.season_id, patch),
    onSettled: () => qc.invalidateQueries({ queryKey: ["seasons"] }),
  });
  return (
    <tr>
      <td>{s.year}</td>
      <td>{s.my_team}</td>
      <td><input defaultValue={s.head_coach ?? ""} onBlur={(e) => e.target.value !== (s.head_coach ?? "")
        && save.mutate({ head_coach: e.target.value.trim() || null })} /></td>
      <td><input type="number" min={1} max={25} className="narrow" defaultValue={s.final_rank ?? ""}
        onBlur={(e) => numOrNull(e.target.value) !== s.final_rank && save.mutate({ final_rank: numOrNull(e.target.value) })} /></td>
      <td><input defaultValue={s.notes ?? ""} onBlur={(e) => e.target.value !== (s.notes ?? "")
        && save.mutate({ notes: e.target.value.trim() || null })} />
        {save.error && <span className="error"> {save.error.message}</span>}</td>
    </tr>
  );
}

// ---------------------------------------------------------------------------
function Teams() {
  const qc = useQueryClient();
  const yearsQ = useQuery({ queryKey: ["team-years"], queryFn: api.teamYears });
  const years = yearsQ.data ?? [];
  const [picked, setPicked] = useState<number | null>(null);
  const year = picked ?? years.at(-1) ?? 2026;
  const teamsQ = useQuery({ queryKey: ["teams", year], queryFn: () => api.teamsForYear(year) });
  const [filter, setFilter] = useState("");
  const [message, setMessage] = useState<string | null>(null);
  const [toYear, setToYear] = useState(String(year + 1));
  const [newName, setNewName] = useState("");
  const [newConf, setNewConf] = useState("");

  const refresh = () => {
    qc.invalidateQueries({ queryKey: ["teams"] });
    qc.invalidateQueries({ queryKey: ["team-years"] });
  };
  const conferences = useMemo(
    () => [...new Set((teamsQ.data ?? []).map((t) => t.conference).filter(Boolean) as string[])].sort(),
    [teamsQ.data]);

  const copy = useMutation({
    mutationFn: () => api.copyTeamsToYear(year, Number(toYear)),
    onSuccess: (n) => {
      setMessage(n ? `Copied ${n} teams to ${toYear}.` : `${toYear} already had every team.`);
      setPicked(Number(toYear));
      refresh();
    },
  });
  const add = useMutation({
    mutationFn: () => api.addTeam(newName, year, newConf || null),
    onSuccess: () => {
      setMessage(`Added ${newName.trim()} to ${year}.`);
      setNewName("");
      refresh();
    },
  });
  const edit = useMutation({
    mutationFn: async ({ row, field, value }: { row: TeamYear; field: "name" | "conference"; value: string | null }) => {
      if (field === "name") {
        if (!value?.trim()) throw new Error("Team name can't be blank.");
        await api.renameTeam(row.team_id, value);
      } else {
        await api.setConference(row.team_id, row.year, value || null);
      }
    },
    onSettled: refresh,
  });
  const remove = useMutation({
    mutationFn: (row: TeamYear) => api.removeTeamFromYear(row.team_id, row.year),
    onSuccess: (_d, row) => {
      setMessage(`Removed ${row.name} from ${row.year}.`);
      refresh();
    },
  });

  const columns = useMemo<ColDef<TeamYear>[]>(() => [
    { field: "name", headerName: "Team", flex: 2, minWidth: 160, editable: true },
    { field: "conference", headerName: "Conference", flex: 1, minWidth: 140, editable: true,
      cellEditor: SelectCellEditor, cellEditorParams: { values: conferences } },
    { field: "is_custom", headerName: "Custom", width: 90, cellDataType: "boolean" },
    { headerName: "", width: 100, sortable: false,
      cellRenderer: (p: { data?: TeamYear }) => p.data && (
        <button className="link" onClick={() => window.confirm(`Take ${p.data!.name} off the ${year} list?`)
          && remove.mutate(p.data!)}>Remove</button>) },
  ], [conferences, year, remove]);

  return (
    <>
      {message && <Notice kind="ok">{message}</Notice>}
      <ErrorNote error={copy.error ?? add.error ?? edit.error ?? remove.error ?? teamsQ.error} />
      <Card title="Team lists by year">
        <p className="hint">Each year has its own team list, with conferences for realignment. A team keeps one id
          across years, so its history stays linked. Renaming a team renames it in every year; a conference change
          applies to that year only.</p>
        <div className="row">
          <label>Year
            <select value={year} onChange={(e) => setPicked(Number(e.target.value))}>
              {years.map((y) => <option key={y}>{y}</option>)}
            </select>
          </label>
          <label>Copy to<input type="number" className="narrow" value={toYear} onChange={(e) => setToYear(e.target.value)} /></label>
          <button className="primary" disabled={copy.isPending || Number(toYear) === year} onClick={() => copy.mutate()}>
            Copy all {year} teams to {toYear}</button>
        </div>
      </Card>

      <Card title={`Add a custom team to ${year}`}>
        <form className="row" onSubmit={(e) => { e.preventDefault(); add.mutate(); }}>
          <label>Name<input required value={newName} onChange={(e) => setNewName(e.target.value)}
            placeholder="Team Builder school, FCS opponent…" /></label>
          <label>Conference<input list="conferences" value={newConf} onChange={(e) => setNewConf(e.target.value)} /></label>
          <datalist id="conferences">{conferences.map((c) => <option key={c} value={c} />)}</datalist>
          <button type="submit" disabled={add.isPending}>Add team</button>
        </form>
      </Card>

      <Card title={`${year} teams (${teamsQ.data?.length ?? 0})`}>
        <input className="search" placeholder="Search team or conference" value={filter}
          onChange={(e) => setFilter(e.target.value)} />
        <div className="grid-wrap">
          <AgGridReact<TeamYear>
            rowData={teamsQ.data ?? []}
            columnDefs={columns}
            quickFilterText={filter}
            getRowId={(p) => `${p.data.team_id}-${p.data.year}`}
            singleClickEdit
            stopEditingWhenCellsLoseFocus
            onCellValueChanged={(e: CellValueChangedEvent<TeamYear>) =>
              edit.mutate({ row: e.data, field: e.colDef.field as "name" | "conference", value: e.newValue ?? null })}
            loading={teamsQ.isLoading}
            domLayout="autoHeight"
          />
        </div>
      </Card>
    </>
  );
}

// ---------------------------------------------------------------------------
function Account() {
  const session = useSession();
  const qc = useQueryClient();
  const user = session?.user;
  return (
    <Card title="Account">
      <p>Signed in as <strong>{user?.email}</strong>.</p>
      <p className="hint">If the app shows no teams, your user id isn't on the allowlist yet. Run this once in the
        Supabase SQL editor:</p>
      <pre className="code">insert into public.allowed_user (user_id) values ('{user?.id}');</pre>
      <button onClick={async () => { await supabase.auth.signOut(); qc.clear(); }}>Sign out</button>
    </Card>
  );
}
