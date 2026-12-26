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

## Two databases: production and dev

| Copy of the app | Database | Where its settings live |
| --- | --- | --- |
| Live site (`github.io`) | **Production** project: your real dynasty | Repo Actions variables |
| `npm run dev` on your computer | **Dev** project: demo data you can break | `web/.env.development.local` (git-ignored) |
| `npm test`, `uv run pytest`, GitHub checks | A throwaway in-memory database per test run | Nothing to configure |

The dev server shows a yellow **DEV** bar. A red bar means it has no `VITE_DB_LABEL` and could be pointed at production: fix `web/.env.development.local` before clicking anything.

**Setting up the dev project:** follow "One-time setup → Supabase" above for a second project named `ncaa-dynasty-dev` (paste every file in `supabase/migrations/` in order, create a user, allowlist it, turn off sign-ups). Then load the demo dynasty into it:

```bash
uv run python -m dynasty.demo                                    # writes data/demo.db
uv run python scripts/sqlite_to_supabase_sql.py data/demo.db > demo_import.sql
```

Paste `demo_import.sql` into the **dev** project's SQL editor and run it. Re-run it any time to reset dev to a clean demo. Check the project name in the dashboard's top bar first: the file wipes all dynasty data in whichever project runs it.

The dev login is a separate account with its own user id, even with the same email. If the app says "No teams are visible", the allowlist has the wrong id. Add the right one by email:

```sql
insert into public.allowed_user (user_id)
select id from auth.users where email = 'you@example.com';
```

### What moves from dev to production

Nothing is copied between the two databases. Each kind of change takes its own route:

| What changed | Example | How it reaches production |
| --- | --- | --- |
| Your data | A game you logged | It doesn't. Dev holds fake data; enter real data on the live site. |
| App code | A new screen | Merge to `main`; the live site redeploys. |
| Database structure | A new table, column or function | A migration file, run by hand in each project's SQL editor (steps below) |

### Making a change

1. Work on a branch. Try it with `npm run dev` against the dev project.
2. **Database change?** Add a new numbered file to `supabase/migrations/` (never edit one that's already been run). `npm test` runs it in PGlite. Then run it in the **dev** project's SQL editor and try the app.
3. Open a pull request. GitHub runs the Python tests, type-check, web tests and build; nothing deploys.
4. Before merging, run any new migration in the **production** project's SQL editor. Then merge: the live site redeploys in about two minutes.

Run migrations before merging because the new site may expect the new tables. Migrations should only add (new tables, columns or functions), so the old site keeps working if it loads first.

## Developing

Needs Node 22 (`nvm use` reads [.nvmrc](../.nvmrc)).

```bash
cd web
npm install
cp .env.example .env.development.local   # fill in your DEV project's URL and key
npm run dev                              # http://localhost:5173/ncaa_dynasty/
npm test                                 # domain logic + the SQL migrations in PGlite (Postgres in WebAssembly)
npm run build
```

| Path | What it holds |
| --- | --- |
| `src/domain/` | Positions, stat categories, ratings, archetypes, matchups (ported from `src/dynasty/domain.py`) |
| `src/lib/api.ts` | Every Supabase read and write |
| `src/pages/` | One file per screen |
| `test/` | Database tests: schema matches the domain config, row-level security, functions, SQLite import |
| `../supabase/migrations/` | Tables, policies, views and functions. Add a new numbered file for each change; never edit one that has already been run. |
