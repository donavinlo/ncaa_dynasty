# Dynasty Tracker web app

The React version of the tracker. It runs at `https://<your-github-user>.github.io/ncaa_dynasty/` and stores data in Supabase, so it works from your phone or any computer with nothing to install. See [docs/migration-plan.md](../docs/migration-plan.md) for the design and phases.

**Status:** phases 0 and 1 are done (sign-in, seasons, teams, roster with per-position archetype dropdowns). Keep entering games, ratings and awards in the Streamlit app until later phases replace those screens.

## One-time setup

### 1. Supabase

1. Create a free project at [supabase.com](https://supabase.com). Save the database password somewhere safe.
2. **SQL Editor:** open each file in [supabase/migrations](../supabase/migrations) in name order, paste it in, and click **Run**.
3. **Authentication → Users → Add user:** create your account (email + password).
4. **Authentication → Sign In / Providers:** turn **off** "Allow new users to sign up".
5. **SQL Editor:** put yourself on the allowlist. Your user id is on the Users page (or under **Setup → Account** in the app after you sign in):

   ```sql
   insert into public.allowed_user (user_id) values ('<your user id>');
   ```

6. **Settings → API:** copy the **Project URL** and the **anon public** key. Never use or share the `service_role` key.

### 2. GitHub Pages

1. Repo **Settings → Pages → Build and deployment → Source:** GitHub Actions.
2. Repo **Settings → Secrets and variables → Actions → Variables:** add `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` with the values from step 1.6.
3. Push to `main` (or run the **Deploy web app** workflow by hand). The site appears at the URL above.

### 3. Bring over your Streamlit data (optional, re-runnable)

```bash
uv run python scripts/sqlite_to_supabase_sql.py data/dynasty.db > dynasty_import.sql
```

Paste `dynasty_import.sql` into the Supabase SQL editor and run it. It **replaces** everything in Supabase with the SQLite copy and keeps every id, so run it again at cutover. The file holds your data: delete it afterward, and don't commit it. If your database lives elsewhere (see `local_settings.toml`), pass that path instead.

## Developing

Needs Node 22 (`nvm use` reads [.nvmrc](../.nvmrc)).

```bash
cd web
npm install
cp .env.example .env.local   # fill in your Supabase URL and anon key
npm run dev                  # http://localhost:5173/ncaa_dynasty/
npm test                     # domain logic + the SQL migrations in PGlite (Postgres in WebAssembly)
npm run build
```

| Path | What it holds |
| --- | --- |
| `src/domain/` | Positions, stat categories, ratings, archetypes, matchups (ported from `src/dynasty/domain.py`) |
| `src/lib/api.ts` | Every Supabase read and write |
| `src/pages/` | One file per screen |
| `test/` | Database tests: schema matches the domain config, row-level security, functions, SQLite import |
| `../supabase/migrations/` | Tables, policies, views and functions. Add a new numbered file for each change; never edit one that has already been run. |
