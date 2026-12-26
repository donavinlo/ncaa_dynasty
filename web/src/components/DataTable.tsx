import { useState } from "react";
import type { ReactNode } from "react";

export interface Column<T> {
  key: string;
  label: string;
  value: (row: T) => string | number | null | undefined;
  /** Decimals for numbers (default 0, or as given). */
  digits?: number;
  /** Show a + on positive numbers (changes, margins). */
  signed?: boolean;
  /** Custom cell (a link, a badge); sorting still uses value. */
  render?: (row: T) => ReactNode;
  title?: string;
}

export function formatValue(v: string | number | null | undefined, digits = 0, signed = false): string {
  if (v === null || v === undefined || v === "") return "—";
  if (typeof v !== "number") return v;
  const s = v.toFixed(Number.isInteger(v) && digits === 0 ? 0 : digits);
  return signed && v > 0 ? `+${s}` : s;
}

/** A plain table with click-to-sort headers. Scrolls sideways on a phone with the first column pinned. */
export function DataTable<T>({ rows, columns, rowKey, sort: initialSort, limit, empty = "Nothing yet." }: {
  rows: T[];
  columns: Column<T>[];
  rowKey: (row: T) => string | number;
  sort?: { key: string; desc?: boolean };
  /** Show this many rows, with a button for the rest. */
  limit?: number;
  empty?: string;
}) {
  const [sort, setSort] = useState(initialSort ?? null);
  const [expanded, setExpanded] = useState(false);
  if (!rows.length) return <p className="hint">{empty}</p>;
  const col = columns.find((c) => c.key === sort?.key);
  let shown = rows;
  if (col && sort) {
    const dir = sort.desc ? -1 : 1;
    shown = [...rows].sort((a, b) => {
      const x = col.value(a);
      const y = col.value(b);
      if (x == null || x === "") return 1; // blanks last either way
      if (y == null || y === "") return -1;
      return (typeof x === "number" && typeof y === "number" ? x - y : String(x).localeCompare(String(y), undefined, { numeric: true })) * dir;
    });
  }
  const hidden = limit && !expanded ? Math.max(shown.length - limit, 0) : 0;
  if (hidden) shown = shown.slice(0, limit);
  const numeric = (c: Column<T>) => rows.some((r) => typeof c.value(r) === "number");

  return (
    <div className="table-scroll">
      <table className="data-table">
        <thead>
          <tr>
            {columns.map((c) => (
              <th key={c.key} title={c.title} className={numeric(c) ? "num" : undefined}
                aria-sort={sort?.key === c.key ? (sort.desc ? "descending" : "ascending") : undefined}>
                <button className="th-sort" onClick={() => setSort({ key: c.key, desc: sort?.key === c.key ? !sort.desc : numeric(c) })}>
                  {c.label}{sort?.key === c.key ? (sort.desc ? " ↓" : " ↑") : ""}
                </button>
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {shown.map((r) => (
            <tr key={rowKey(r)}>
              {columns.map((c) => (
                <td key={c.key} className={numeric(c) ? "num" : undefined}>
                  {c.render ? c.render(r) : formatValue(c.value(r), c.digits, c.signed)}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
      {hidden > 0 && <button className="link show-all" onClick={() => setExpanded(true)}>Show all {rows.length} rows</button>}
    </div>
  );
}
