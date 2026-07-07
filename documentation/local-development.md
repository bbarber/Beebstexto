# Local development

Local dev runs the **Supabase stack in Docker** (via the Supabase CLI) with the Next.js app
on the host for fast HMR.

## First run

```bash
pnpm install
pnpm run setup     # checks Docker, starts Supabase, writes .env.local, runs db reset
pnpm run dev
```

`pnpm run setup` is re-runnable; it refreshes the local credentials in `.env.local`.

## Local services & ports

| Service | URL |
| --- | --- |
| Next.js app | http://localhost:3000 |
| Supabase API gateway | http://127.0.0.1:54321 |
| Supabase Studio (dashboard) | http://127.0.0.1:54323 |
| Postgres | `postgresql://postgres:postgres@127.0.0.1:54322/postgres` |

`pnpm run db:status` prints the live URLs and keys.

## Day-to-day commands

| Command | Purpose |
| --- | --- |
| `pnpm run db:start` / `db:stop` | Start / stop the Docker stack |
| `pnpm run db:reset` | Re-apply all migrations + `supabase/seed.sql` |
| `pnpm run db:new <name>` | New timestamped migration in `supabase/migrations/` |
| `pnpm run db:types` | Regenerate database types from the local schema |
| `pnpm run db:status` | Stack status + credentials |
| `pnpm run functions:serve` | Serve edge functions locally (hot reload) |
| `pnpm run functions:check` / `functions:lint` | Deno type-check / lint of `supabase/functions/` |

For schema changes, prefer the **`supabase-migration` Claude skill** — it scaffolds a
migration with RLS enabled and policies, which is easy to get wrong by hand. For edge
functions, use the **`supabase-edge-function` skill** for the same reason.

### Generated types

`pnpm run db:types` (`supabase gen types typescript --local`) generates the `Database` types
from the running local stack into **`supabase/functions/_shared/database.types.ts`** — inside
the functions tree because Deno can't import from outside it, while the app can import from
anywhere. App code keeps its stable import path: `lib/database.types.ts` is a hand-written
re-export of the generated file (don't regenerate over it). The Supabase clients are typed
with this `Database`, and `UserProfile` is derived from it, so queries and row shapes stay in
sync with the schema. **Re-run `pnpm run db:types` after any migration** and commit the
result. The generated file is excluded from Prettier.

## Edge functions

Functions live in `supabase/functions/<name>/index.ts` (Deno), with shared runtime-agnostic
code in `supabase/functions/_shared/`. **`supabase start` does not serve them** — run
`pnpm run functions:serve` alongside `pnpm run dev` when working on one (hot reload is on).
Local-only secrets go in `supabase/functions/.env` (gitignored; see `.env.example` there) —
the serve command picks it up automatically and injects `SUPABASE_URL` /
`SUPABASE_ANON_KEY` / `SUPABASE_SERVICE_ROLE_KEY` for you. Deno is installed via `mise`
(`mise install`). Editor support is scoped to the functions tree for both editors: VS Code
via `deno.enablePaths` in `.vscode/settings.json` (extension recommended by
`.vscode/extensions.json`), Zed via the nested local settings file
`supabase/functions/.zed/settings.json` (Deno LSP on, TS servers off, for that subtree
only). **Zed users: install the Deno extension once** (Extensions panel → "Deno") — Zed has
no project-level extension recommendation mechanism (`auto_install_extensions` is
user-settings-only), and until it's installed Zed flags the `"deno"` key in the nested
`lsp` config as an unknown server.

## Environment variables

Local credentials are written to `.env.local` by `pnpm run setup`. They're validated at
import time by `lib/env.ts`; import `env` rather than `process.env`. To build without real
credentials (rare, locally), set `SKIP_ENV_VALIDATION=1`.

## Troubleshooting

- **"Next.js inferred your workspace root… multiple lockfiles"** — you have a stray
  lockfile (`pnpm-lock.yaml`, or a leftover `package-lock.json`) in a parent directory
  (often from running an install in the wrong folder). Remove the stray
  lockfile/`node_modules` from the parent dir.
- **`error from registry: Rate exceeded` during the first `pnpm run setup`** — a transient
  per-IP pull-rate limit while Docker downloads the Supabase images (from AWS ECR Public /
  Docker Hub). **Safe to ignore** — the Supabase CLI retries automatically, and once the
  stack is up (`pnpm run db:status`) the images are cached so it won't recur. If it ever
  *persists*: re-run `pnpm run setup` (idempotent), or `docker login` to raise Docker Hub's
  anonymous pull limit.
- **`pnpm run setup` fails on Docker** — make sure your Docker runtime is actually running
  (`docker info` should succeed).
- **Ports already in use** — another Supabase stack may be running; `pnpm run db:stop` (or
  `pnpm exec supabase stop --project-id <id>`).
- **Auth redirects/logged-out loops** — confirm `.env.local` points at the right Supabase
  instance (local vs hosted) and restart `pnpm run dev`.

### Expected noise (not errors)

These show up during a normal `pnpm install` / `pnpm run setup` and are safe to ignore:

- **`NOTICE … trigger "on_auth_user_created" … does not exist, skipping`** on the first
  `db reset` — the migration's idempotent `drop trigger if exists` running against a fresh DB
  where the trigger isn't there yet. Expected.
- **`Ignored build scripts: …`** from pnpm — pnpm blocks dependency build scripts by default.
  The ones this template needs (`sharp` for image optimization, `unrs-resolver` for ESLint)
  are already allow-listed via `allowBuilds` in `pnpm-workspace.yaml`, so they run.
  If you add a dependency that legitimately needs its build script, add it there too.
- **"A new version of Supabase CLI is available"** — cosmetic. The CLI is pinned in
  `devDependencies`; the local stack uses the pinned version regardless of the nag.
