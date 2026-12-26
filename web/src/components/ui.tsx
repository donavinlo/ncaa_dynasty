import type { ReactNode } from "react";

export function ErrorNote({ error }: { error: unknown }) {
  if (!error) return null;
  return <p className="error">{error instanceof Error ? error.message : String(error)}</p>;
}

export function Notice({ kind = "info", children }: { kind?: "info" | "warn" | "ok"; children: ReactNode }) {
  return <div className={`notice notice-${kind}`}>{children}</div>;
}

export function Card({ title, children, actions }: { title?: string; children: ReactNode; actions?: ReactNode }) {
  return (
    <section className="card">
      {(title || actions) && (
        <div className="card-head">{title && <h2>{title}</h2>}{actions}</div>
      )}
      {children}
    </section>
  );
}

/** Blank form values become null so the database gets NULL, not "". */
export const blankToNull = <T,>(v: T | "" | undefined): T | null => (v === "" || v === undefined ? null : v);
export const numOrNull = (v: string): number | null => (v.trim() === "" ? null : Number(v));
