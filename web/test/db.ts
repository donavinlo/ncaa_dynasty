// Runs the real Supabase migrations in PGlite (Postgres compiled to WebAssembly) with a
// stand-in for Supabase's auth schema and API roles, so policies and functions can be tested.
import { PGlite } from "@electric-sql/pglite";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";

const MIGRATIONS = join(import.meta.dirname, "..", "..", "supabase", "migrations");

export const ALLOWED = "11111111-1111-1111-1111-111111111111";
export const STRANGER = "22222222-2222-2222-2222-222222222222";

export async function freshDb(): Promise<PGlite> {
  const db = new PGlite();
  await db.exec(`
    create role anon nologin;
    create role authenticated nologin;
    create schema auth;
    create function auth.uid() returns uuid language sql stable as
      $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
    grant usage on schema auth to anon, authenticated;
  `);
  for (const file of readdirSync(MIGRATIONS).filter((f) => f.endsWith(".sql")).sort()) {
    await db.exec(readFileSync(join(MIGRATIONS, file), "utf8"));
  }
  // Supabase's default grants on the public schema (policies then decide what each user sees).
  await db.exec(`
    grant usage on schema public to anon, authenticated;
    grant all on all tables in schema public to anon, authenticated;
    grant all on all sequences in schema public to anon, authenticated;
    insert into public.allowed_user (user_id) values ('${ALLOWED}');
  `);
  return db;
}

/** Act as an API caller: role 'anon', or 'authenticated' with a user id. */
export async function actAs(db: PGlite, role: "anon" | "authenticated", userId?: string) {
  await db.exec(`reset role; select set_config('request.jwt.claim.sub', '${userId ?? ""}', false); set role ${role};`);
}
