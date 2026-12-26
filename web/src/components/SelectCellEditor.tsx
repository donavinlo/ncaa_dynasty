import type { CustomCellEditorProps } from "ag-grid-react";
import { useEffect, useRef } from "react";

export interface SelectEditorParams<TData> {
  /** The choices, or a function of the row (archetypes depend on the player's position). */
  values: readonly string[] | ((row: TData | undefined) => readonly string[]);
  /** Offer a blank choice that clears the cell. */
  nullable?: boolean;
  /** Label for a current value that isn't one of the choices (kept visible so it can be fixed). */
  offListLabel?: (value: string, row: TData | undefined) => string;
  /** Display text for a value (defaults to the value). */
  format?: (value: string) => string;
}

/**
 * A grid cell editor that is a plain <select>, so phones show their native picker
 * and one tap opens it. Picking a value saves it and closes the editor.
 */
export function SelectCellEditor<TData>(props: CustomCellEditorProps<TData, string> & SelectEditorParams<TData>) {
  const { value, onValueChange, stopEditing, data, nullable = true, offListLabel, format = (v) => v } = props;
  const ref = useRef<HTMLSelectElement>(null);
  const picked = useRef(false);
  const values = typeof props.values === "function" ? props.values(data) : props.values;
  const current = value ?? "";
  const offList = current !== "" && !values.includes(current);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    el.focus();
    try {
      el.showPicker(); // opens the list right away where the browser allows it
    } catch {
      // not supported, or no user gesture: the select is focused, so one more tap opens it
    }
  }, []);

  // Close once the grid has the new value (calling stopEditing in onChange would drop it).
  useEffect(() => {
    if (picked.current) stopEditing();
  }, [value, stopEditing]);

  return (
    <select
      ref={ref}
      className="cell-select"
      value={current}
      onChange={(e) => {
        picked.current = true;
        onValueChange(e.target.value === "" ? null : e.target.value);
      }}
      onKeyDown={(e) => e.key === "Escape" && stopEditing(true)}
    >
      {(nullable || current === "") && <option value="">{nullable ? "—" : "Pick…"}</option>}
      {offList && <option value={current}>{offListLabel ? offListLabel(current, data) : current}</option>}
      {values.map((v) => <option key={v} value={v}>{format(v)}</option>)}
    </select>
  );
}
