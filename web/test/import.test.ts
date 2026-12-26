// Loads the Streamlit demo database into the Supabase schema through the import script.
// Needs uv (to build the demo and run the script), so it is skipped where uv isn't installed.
import { execFileSync, spawnSync } from "node:child_process";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { ALLOWED, actAs, freshDb } from "./db";

const ROOT = join(import.meta.dirname, "..", "..");
const hasUv = spawnSync("uv", ["--version"]).status === 0;

describe.skipIf(!hasUv)("SQLite import", () => {
  it("copies every row, keeps ids and continues sequences", async () => {
    const dir = mkdtempSync(join(tmpdir(), "dynasty-import-"));
    const dbPath = join(dir, "demo.db");
    const uv = (args: string[]) => execFileSync("uv", ["run", "--project", ROOT, ...args], { cwd: ROOT, encoding: "utf8",
      maxBuffer: 64 * 1024 * 1024 });
    uv(["python", "-c", `from pathlib import Path; from dynasty import demo; demo.build(Path(${JSON.stringify(dbPath)}))`]);
    const sql = uv(["python", "scripts/sqlite_to_supabase_sql.py", dbPath]);
    const counts = JSON.parse(uv(["python", "-c", `
import json, sqlite3
c = sqlite3.connect(${JSON.stringify(dbPath)})
tables = [r[0] for r in c.execute("select name from sqlite_master where type='table'")]
print(json.dumps({t: c.execute(f"select count(*) from {t}").fetchone()[0] for t in tables}))`]));

    const db = await freshDb();
    await db.exec(sql);
    await db.exec(sql); // re-running replaces, it doesn't duplicate
    for (const [table, n] of Object.entries(counts)) {
      const { rows } = await db.query<{ n: number }>(`select count(*)::int as n from public.${table}`);
      expect(rows[0].n, table).toBe(n);
    }
    // New rows continue after the imported ids, and the allowlist survived the import.
    await actAs(db, "authenticated", ALLOWED);
    const { rows } = await db.query<{ id: number }>("select public.add_team('Brand New U', 2026) as id");
    const { rows: max } = await db.query<{ m: number }>("select max(team_id)::int as m from team where name <> 'Brand New U'");
    expect(rows[0].id).toBe(max[0].m + 1);
  }, 120_000);
});
