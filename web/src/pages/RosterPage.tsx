import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { CellValueChangedEvent, ColDef } from "ag-grid-community";
import { AgGridReact } from "ag-grid-react";
import "../lib/grid";
import { useMemo, useRef, useState } from "react";
import type { FormEvent } from "react";
import { Link } from "react-router";
import { SelectCellEditor } from "../components/SelectCellEditor";
import type { SelectEditorParams } from "../components/SelectCellEditor";
import { useSeason } from "../components/SeasonContext";
import { Card, ErrorNote, Notice, blankToNull, numOrNull } from "../components/ui";
import {
  ACQUIRED_VIA, ARCHETYPES, CLASS_YEARS, DEPARTURE_REASONS, DEV_TRAITS, POSITIONS, archetypesFor, findArchetype,
} from "../domain";
import type { ClassYear, Family, Position } from "../domain";
import * as api from "../lib/api";
import type { RosterRow } from "../lib/types";

/** A dropdown column using the phone's native picker. */
const select = (params: SelectEditorParams<RosterRow>): Partial<ColDef<RosterRow>> => ({
  cellEditor: SelectCellEditor, cellEditorParams: params, cellEditorPopup: false,
});
const nice = (v: string) => v.replaceAll("_", " ");
const numberCol = (min: number, max: number): Partial<ColDef<RosterRow>> => ({
  cellEditor: "agNumberCellEditor", cellEditorParams: { min, max, precision: 0 }, type: "numericColumn",
});

export function RosterPage() {
  const { season, seasons } = useSeason();
  const qc = useQueryClient();
  const sid = season?.season_id;
  const prev = season ? api.previousSeason(seasons, season.season_id) : null;
  const rosterQ = useQuery({ queryKey: ["roster", sid], queryFn: () => api.roster(sid!), enabled: !!sid });
  const prevQ = useQuery({ queryKey: ["roster", prev?.season_id], queryFn: () => api.roster(prev!.season_id),
    enabled: !!prev });
  const gridRef = useRef<AgGridReact<RosterRow>>(null);
  const [selected, setSelected] = useState<RosterRow[]>([]);
  const [message, setMessage] = useState<string | null>(null);

  const refresh = () => qc.invalidateQueries({ queryKey: ["roster"] });

  const saveCell = useMutation({
    mutationFn: ({ row, field, value }: { row: RosterRow; field: keyof RosterRow; value: unknown }) =>
      api.updateRosterField(row, field, value),
    onError: () => refresh(), // put the grid back to what the database has
  });

  const rollover = useMutation({
    mutationFn: () => api.rolloverRoster(prev!.season_id, sid!),
    onSuccess: (r) => {
      setMessage(`Carried over ${r.carried_over} players; ${r.graduated} graduated. Anyone switch positions over the `
        + "offseason? Tap his Pos cell to change it; his past seasons keep the old position.");
      refresh();
    },
  });

  const remove = useMutation({
    mutationFn: async (rows: RosterRow[]) => {
      for (const r of rows) await api.removeFromSeason(r.player_id, r.season_id);
      return rows.length;
    },
    onSuccess: (n) => {
      setMessage(`Removed ${n} player${n === 1 ? "" : "s"} from this season's roster.`);
      setSelected([]);
      refresh();
    },
  });

  // Last season's position per player, to show who moved.
  const prevPosition = useMemo(() => new Map((prevQ.data ?? []).map((r) => [r.player_id, r.position])), [prevQ.data]);

  const columns = useMemo<ColDef<RosterRow>[]>(() => [
    // Only the last name is pinned, so a phone still has room for the other columns.
    { field: "last_name", headerName: "Last", pinned: "left", width: 110 },
    { field: "first_name", headerName: "First", width: 105 },
    {
      field: "position", headerName: "Pos", width: 96, ...select({ values: POSITIONS, nullable: false }),
      valueFormatter: (p) => {
        const was = prevPosition.get(p.data?.player_id ?? -1);
        return was && was !== p.value ? `${p.value} ← ${was}` : (p.value ?? "");
      },
      tooltip: (p) => {
        const was = prevPosition.get(p.data?.player_id ?? -1);
        return was && was !== p.value ? `Moved from ${was} (his ${prev?.year} position)` : null;
      },
    },
    { field: "jersey", headerName: "#", width: 70, ...numberCol(0, 99) },
    { field: "class_year", headerName: "Class", width: 90, ...select({ values: CLASS_YEARS, nullable: false }) },
    { field: "redshirting", headerName: "RS", width: 70, cellDataType: "boolean",
      headerTooltip: "Redshirting this season" },
    { field: "overall", headerName: "OVR", width: 80, ...numberCol(0, 99) },
    { field: "dev_trait", headerName: "Dev", width: 95, ...select({ values: DEV_TRAITS }) },
    {
      field: "archetype", headerName: "Archetype", width: 190,
      // One list per row: only the archetypes of this player's position.
      ...select({
        values: (row) => archetypesFor(row?.position).map((a) => a.name),
        offListLabel: (v, row) => `${v} (not a ${row?.position} archetype)`,
      }),
      cellClassRules: {
        "cell-warn": (p) => !!p.value && !findArchetype(p.data?.position, p.value),
      },
      tooltip: (p) => {
        if (!p.value) return null;
        const a = findArchetype(p.data?.position, p.value);
        return a ? `Built on ${a.builtOn.join(", ")}` : `Not a ${p.data?.position} archetype. Pick a new one.`;
      },
    },
    { field: "recruit_stars", headerName: "★", width: 70, ...numberCol(1, 5) },
    { field: "hometown", headerName: "Hometown", width: 130 },
    { field: "home_state", headerName: "State", width: 80 },
    { field: "acquired_via", headerName: "Acquired", width: 130, ...select({ values: ACQUIRED_VIA, format: nice }),
      valueFormatter: (p) => (p.value ? nice(p.value) : "") },
    { field: "departure_reason", headerName: "Departure", width: 120, ...select({ values: DEPARTURE_REASONS }),
      headerTooltip: "Set when someone is drafted or transfers out so he isn't carried into next season" },
  ], [prevPosition, prev?.year]);

  function onCellValueChanged(e: CellValueChangedEvent<RosterRow>) {
    const field = e.colDef.field as keyof RosterRow;
    let value: unknown = e.newValue;
    if (value === "" || value === undefined) value = null;
    if ((field === "first_name" || field === "last_name") && !String(value ?? "").trim()) {
      setMessage("First and last name can't be blank.");
      refresh();
      return;
    }
    saveCell.mutate({ row: e.data, field, value });
    // A new position can make the archetype meaningless (a WR Speedster moved to CB). Clear it so a fitting one
    // gets picked; moves within a family (LEDG to REDG) keep it. Clearing goes through this same save path.
    if (field === "position" && e.data.archetype && !findArchetype(String(value), e.data.archetype)) {
      const old = e.data.archetype;
      e.node.setDataValue("archetype", null);
      setMessage(`Moved ${e.data.first_name} ${e.data.last_name} to ${value}. ${old} isn't a ${value} archetype, so it was `
        + "cleared: pick a new one in the Archetype column.");
    }
  }

  if (!season) {
    return <Notice>Create a season on <Link to="/setup">Setup</Link> first.</Notice>;
  }
  const rows = rosterQ.data ?? [];
  const returners = prevQ.data && rosterQ.data ? api.pendingReturners(prevQ.data, rosterQ.data) : [];

  return (
    <>
      <h1>{season.year} {season.my_team} roster</h1>
      {message && <Notice kind="ok">{message}</Notice>}
      <ErrorNote error={rosterQ.error ?? saveCell.error ?? rollover.error ?? remove.error} />

      {returners.length > 0 && (
        <Notice>
          <strong>{returners.length} returning players</strong> from {prev!.year} aren't on this roster yet.
          Carrying them over keeps position, jersey, OVR, dev trait and archetype, and advances their class. Position
          changes come after: tap a player's Pos cell.{" "}
          <button className="primary" disabled={rollover.isPending} onClick={() => rollover.mutate()}>
            Carry over returning players
          </button>
        </Notice>
      )}

      <Card
        title={`${rows.length} players`}
        actions={
          <button disabled={!selected.length || remove.isPending}
            onClick={() => window.confirm(`Take ${selected.length} player(s) off the ${season.year} roster? `
              + "Their stats and other seasons stay.") && remove.mutate(selected)}>
            Remove selected from {season.year}
          </button>
        }
      >
        <p className="hint">Tap a cell to edit; it saves as soon as you leave the cell. The Archetype list only shows
          the player's position. A red archetype doesn't match his position (did it change?).</p>
        <div className="grid-wrap">
          <AgGridReact<RosterRow>
            ref={gridRef}
            rowData={rows}
            columnDefs={columns}
            defaultColDef={{ editable: true, sortable: true, resizable: true }}
            getRowId={(p) => String(p.data.player_id)}
            rowSelection={{ mode: "multiRow" }}
            onSelectionChanged={(e) => setSelected(e.api.getSelectedRows())}
            onCellValueChanged={onCellValueChanged}
            singleClickEdit
            stopEditingWhenCellsLoseFocus
            tooltipShowDelay={300}
            domLayout="autoHeight"
            loading={rosterQ.isLoading}
          />
        </div>
      </Card>

      <AddPlayer seasonId={season.season_id} onAdded={(name) => { setMessage(`Added ${name}.`); refresh(); }} />
      <ArchetypeReference />
    </>
  );
}

function AddPlayer({ seasonId, onAdded }: { seasonId: number; onAdded: (name: string) => void }) {
  const empty = { first_name: "", last_name: "", position: "" as Position | "", class_year: "FR" as ClassYear,
    jersey: "", overall: "", dev_trait: "", archetype: "", recruit_stars: "", acquired_via: "recruit" };
  const [f, setF] = useState(empty);
  const set = (k: keyof typeof empty) => (e: { target: { value: string } }) => setF({ ...f, [k]: e.target.value });
  const add = useMutation({
    mutationFn: () => api.addPlayer(seasonId, {
      first_name: f.first_name.trim(), last_name: f.last_name.trim(), position: f.position as Position,
      class_year: f.class_year, jersey: numOrNull(f.jersey), overall: numOrNull(f.overall),
      dev_trait: blankToNull(f.dev_trait) as RosterRow["dev_trait"], archetype: blankToNull(f.archetype),
      recruit_stars: numOrNull(f.recruit_stars), acquired_via: blankToNull(f.acquired_via),
    }),
    onSuccess: () => {
      onAdded(`${f.first_name} ${f.last_name}`);
      setF(empty);
    },
  });

  function submit(e: FormEvent) {
    e.preventDefault();
    add.mutate();
  }

  return (
    <Card title="Add a player">
      <p className="hint">A recruit, transfer or walk-on. Returning players come over with <em>Carry over</em> above.</p>
      <form className="form-grid" onSubmit={submit}>
        <label>First<input required value={f.first_name} onChange={set("first_name")} /></label>
        <label>Last<input required value={f.last_name} onChange={set("last_name")} /></label>
        <label>Position
          <select required value={f.position} onChange={(e) => setF({ ...f, position: e.target.value as Position, archetype: "" })}>
            <option value="" disabled>Pick…</option>
            {POSITIONS.map((p) => <option key={p}>{p}</option>)}
          </select>
        </label>
        <label>Archetype
          <select value={f.archetype} onChange={set("archetype")} disabled={!f.position}>
            <option value="">{f.position ? "—" : "Pick a position first"}</option>
            {archetypesFor(f.position).map((a) => <option key={a.name}>{a.name}</option>)}
          </select>
        </label>
        <label>Class
          <select value={f.class_year} onChange={set("class_year")}>
            {CLASS_YEARS.map((c) => <option key={c}>{c}</option>)}
          </select>
        </label>
        <label>Jersey<input type="number" min={0} max={99} value={f.jersey} onChange={set("jersey")} /></label>
        <label>OVR<input type="number" min={0} max={99} value={f.overall} onChange={set("overall")} /></label>
        <label>Dev trait
          <select value={f.dev_trait} onChange={set("dev_trait")}>
            <option value="">—</option>
            {DEV_TRAITS.map((d) => <option key={d}>{d}</option>)}
          </select>
        </label>
        <label>Stars<input type="number" min={1} max={5} value={f.recruit_stars} onChange={set("recruit_stars")} /></label>
        <label>Acquired
          <select value={f.acquired_via} onChange={set("acquired_via")}>
            {ACQUIRED_VIA.map((a) => <option key={a} value={a}>{a.replace("_", " ")}</option>)}
          </select>
        </label>
        <div className="form-actions">
          <button type="submit" className="primary" disabled={add.isPending}>Add player</button>
        </div>
      </form>
      <ErrorNote error={add.error} />
    </Card>
  );
}

function ArchetypeReference() {
  const families = Object.keys(ARCHETYPES) as Family[];
  const [family, setFamily] = useState<Family>("QB");
  return (
    <Card title="Archetypes by position">
      <p className="hint">The ratings that build each archetype's Overall in CFB 27, and what each one does well and badly.</p>
      <div className="chips">
        {families.map((f) => (
          <button key={f} className={f === family ? "chip active" : "chip"} onClick={() => setFamily(f)}>{f}</button>
        ))}
      </div>
      <div className="table-scroll">
        <table>
          <thead><tr><th>Archetype</th><th>Built on</th><th>Strength</th><th>Weakness</th></tr></thead>
          <tbody>
            {ARCHETYPES[family].map((a) => (
              <tr key={a.name}><td><strong>{a.name}</strong></td><td>{a.builtOn.join(", ")}</td>
                <td>{a.strength}</td><td>{a.weakness}</td></tr>
            ))}
          </tbody>
        </table>
      </div>
    </Card>
  );
}
