import type { ColDef } from "ag-grid-community";
import { AgGridReact } from "ag-grid-react";
import "../lib/grid";
import { useRef, useState } from "react";
import type { EditRow } from "../lib/games";
import { ErrorNote, Notice } from "./ui";

type Row = EditRow & { _id: number };
let nextId = 1;
const withIds = (rows: EditRow[]): Row[] => rows.map((r) => ({ ...r, _id: nextId++ }));

/**
 * A grid edited in place and saved with one button, for tables that are replaced as a whole
 * (a game's box score, an opponent's key players). Row order is kept: drag to reorder.
 */
export function EditGrid({ columns, initialRows, blankRows = 0, saveLabel, onSave }: {
  columns: ColDef<Row>[];
  initialRows: EditRow[];
  /** Empty rows to show when there's nothing saved yet. */
  blankRows?: number;
  saveLabel: string;
  /** Saves the rows (in order) and returns a message for the user. */
  onSave: (rows: EditRow[]) => Promise<string>;
}) {
  const start = initialRows.length ? initialRows : Array.from({ length: blankRows }, () => ({}));
  const [rows, setRows] = useState<Row[]>(() => withIds(start));
  const [selected, setSelected] = useState<Row[]>([]);
  const [status, setStatus] = useState<{ ok?: string; error?: unknown; saving?: boolean }>({});
  const grid = useRef<AgGridReact<Row>>(null);

  /** The rows as the grid shows them now (edits and drag order included). */
  function current(): Row[] {
    const out: Row[] = [];
    grid.current?.api.stopEditing();
    grid.current?.api.forEachNode((n) => n.data && out.push(n.data));
    return out;
  }

  async function save() {
    setStatus({ saving: true });
    try {
      const ok = await onSave(current().map(({ _id, ...r }) => r));
      setStatus({ ok });
    } catch (error) {
      setStatus({ error });
    }
  }

  return (
    <>
      <div className="grid-wrap">
        <AgGridReact<Row>
          ref={grid}
          rowData={rows}
          columnDefs={[{ rowDrag: true, width: 44, editable: false, sortable: false, resizable: false,
            pinned: "left", headerName: "" }, ...columns]}
          defaultColDef={{ editable: true, resizable: true, sortable: false }}
          getRowId={(p) => String(p.data._id)}
          rowDragManaged
          rowSelection={{ mode: "multiRow", headerCheckbox: false }}
          onSelectionChanged={(e) => setSelected(e.api.getSelectedRows())}
          onCellValueChanged={() => setStatus({})}
          singleClickEdit
          stopEditingWhenCellsLoseFocus
          domLayout="autoHeight"
        />
      </div>
      <div className="row grid-actions">
        <button onClick={() => setRows([...current(), ...withIds([{}])])}>Add row</button>
        <button disabled={!selected.length}
          onClick={() => { const drop = new Set(selected); setRows(current().filter((r) => !drop.has(r))); setSelected([]); }}>
          Remove selected
        </button>
        <button className="primary" disabled={status.saving} onClick={save}>{saveLabel}</button>
      </div>
      {status.ok && <Notice kind="ok">{status.ok}</Notice>}
      <ErrorNote error={status.error} />
    </>
  );
}
