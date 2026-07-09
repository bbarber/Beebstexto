# Deployment

How hosted environments, migration deploys, and Vercel app hosting work. This is the
human-facing reference (portal-first); for the agent-automation angle see
[setting-up-with-claude.md](./setting-up-with-claude.md).

## Environments

Migrations deploy to hosted Supabase projects using **GitHub Environments** so staging and
production keep separate credentials:

| Scope | Secret | Where |
| --- | --- | --- |
| Repo-level | `SUPABASE_ACCESS_TOKEN` | Settings → Secrets and variables → Actions |
| `staging` env | `SUPABASE_PROJECT_ID`, `SUPABASE_DB_PASSWORD` | Settings → Environments → staging |
| `production` env | `SUPABASE_PROJECT_ID`, `SUPABASE_DB_PASSWORD` | Settings → Environments → production |

See [setting-up-with-claude.md](./setting-up-with-claude.md#4-ci-secrets--environments-automatable--gh)
for the `gh` commands that set these up.

> **Recommended:** add a **required reviewer** to the `production` environment so manual
> prod deploys pause for approval.

## Migration & function deploy workflow

`.github/workflows/deploy-migrations.yml` runs `supabase link` + `supabase db push` +
`supabase functions deploy`:

- **Staging** — automatically on merge to `main` (when `supabase/migrations/**`,
  `supabase/functions/**`, or `supabase/config.toml` changes), targeting
  `environment: staging`.
- **Production** — manually via **Actions → Deploy migrations & functions → Run workflow**
  (`workflow_dispatch`), targeting `environment: production`.

`supabase db push` is idempotent — it applies only migrations the remote DB hasn't seen.
`supabase functions deploy` deploys every function, honoring `supabase/config.toml`
(per-function `verify_jwt`, the shared import map); the step is skipped when the repo has no
functions. **Function secrets** (external API keys etc.) live in neither the repo nor CI —
set them per project with `supabase secrets set NAME=value` (or the dashboard) before the
first deploy that needs them.

> **The first run will fail — that's expected.** Creating a repo from the template is itself a
> push to `main` that includes `supabase/migrations/**`, so this workflow fires immediately —
> before any hosted project or environment secrets exist — and fails in a few seconds with an
> empty `SUPABASE_ACCESS_TOKEN`. Ignore that initial red run. Once you've completed the hosted
> setup below (create the project, set the `staging` environment secrets), **re-run it**:
> Actions → the failed run → **Re-run jobs**. The order that matters: **set up the hosted
> project + secrets _before_ expecting a green deploy.** (CI tests in `ci.yml` are independent
> and pass from the first push.)

**Prerequisites for a green run** (see [Environments](#environments) above and
[setting-up-with-claude.md](./setting-up-with-claude.md#4-ci-secrets--environments-automatable--gh)):

1. A hosted Supabase project exists.
2. Repo secret `SUPABASE_ACCESS_TOKEN` is set.
3. The target environment (`staging` / `production`) has `SUPABASE_PROJECT_ID` +
   `SUPABASE_DB_PASSWORD`.

### Word embeddings (one-off, after the words migration)

Migrations seed the `words` table **without** vectors — the embedding model runs in
TypeScript, not SQL. After the first deploy that includes the words migration, backfill
each hosted project once:

```bash
SUPABASE_URL=https://<ref>.supabase.co SUPABASE_SERVICE_ROLE_KEY=... \
  node scripts/embed-words.ts --remote
```

Idempotent (only rows with `embedding IS NULL` are processed). **Don't skip this**: on an
unembedded puzzle the rank SQL degenerates and every guess scores rank 1. The game API also
needs `SUPABASE_DB_URL` (the project's pooler connection string) and
`NEXT_PUBLIC_GAME_BACKEND=api` set in Vercel for the matching scope.

### Manual deploy from your machine

```bash
export SUPABASE_ACCESS_TOKEN=...
supabase link --project-ref <ref>
supabase db push
supabase functions deploy        # if the repo has edge functions
```

## CI (tests)

`.github/workflows/ci.yml` runs on push to `main` and on PRs (skipped for `**/*.md` and
`documentation/**`):

- **quality**: lint → format:check → typecheck → deno lint/check (edge functions) → unit →
  build (`SKIP_ENV_VALIDATION=1`)
- **e2e**: starts local Supabase, runs Playwright (desktop + iPhone + a11y)

> If you make CI a **required status check**, note that `paths-ignore` means doc-only PRs
> won't run it; configure required checks accordingly so doc PRs aren't blocked waiting on a
> run that never happens.

## App hosting (Vercel)

We use Vercel's **native Git integration** — not a GitHub Actions deploy job. Once the repo
is connected to a Vercel project:

- **Every PR** gets a **Preview Deployment** with a unique URL (auto-commented on the PR).
- **Pushes to `main`** deploy to **Production**.

GitHub Actions stays focused on tests (`ci.yml`) and Supabase migrations
(`deploy-migrations.yml`); Vercel owns the app build/deploy.

### Connect

**Recommended (portal):** in the Vercel dashboard, **Add New → Project → import this Git
repo**. A couple of clicks sets up the Git integration with previews + production — the
easiest path for the one-time connect.

**CLI equivalent (for scripting/automation):**

```bash
pnpm add -g vercel          # or: brew install vercel-cli  (or skip install: pnpm dlx vercel <cmd>)
vercel login
vercel link              # link this repo to a Vercel project (writes .vercel/, gitignored)
vercel git connect       # enable auto previews + production from Git
```

Either path yields the identical Git integration.

> **Prerequisite for `vercel git connect`: the Vercel GitHub App.** On a **private** repo,
> `git connect` (and `vercel link --yes`, which auto-attempts it) fails with
> `Failed to connect <owner>/<repo> … access to the repository if it's private` until the
> **Vercel GitHub App is installed/authorized** on the repo or org — a browser step. The
> portal "import repo" path does this for you; the CLI path needs it done first. Without it,
> `vercel --prod` still works as a direct CLI deploy to get a first build live.

> **Heads-up: `vercel link` writes to `.env.local`.** It appends a `VERCEL_OIDC_TOKEN=…`
> line (gitignored, and unused by this template — see
> [credentials.md](./credentials.md)). It's harmless, but note that Vercel touches the same
> file `pnpm run setup` manages, and don't copy `.env.local` around verbatim — that token
> would tag along.

> **Why global and not a devDep?** Deploys run via Git integration, so the Vercel CLI is
> never invoked by a `pnpm run` script or by CI — it's an account-level tool (auth lives in
> `~/.vercel`) used only for occasional setup. Installing it globally (or via `npx`) keeps it
> out of the project's dependency tree and audit surface. Contrast the **Supabase CLI**,
> which _is_ a devDep because `pnpm run setup` / `db:*` / CI invoke it as part of the
> pipeline. Rule of thumb: in a script or CI → devDep; ad-hoc human/agent setup → external.

### Environment variables (per scope)

Set the Supabase vars in Vercel for each scope. **Point Preview at staging, Production at
prod** Supabase — never prod credentials in Preview.

**Recommended (portal):** Project → Settings → Environment Variables, choosing the
Production / Preview / Development scope per value.

**CLI equivalent:**

```bash
# repeat for production / preview / development as appropriate
vercel env add NEXT_PUBLIC_SUPABASE_URL production
vercel env add NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY production
vercel env add NEXT_PUBLIC_SUPABASE_URL preview
vercel env add NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY preview
```

The **Vercel MCP** (shipped in `.mcp.json`) is handy for the *management/inspection* side —
listing deployments, reading build logs, checking project status.

### How previews use Supabase

By default **all** Vercel Preview deploys share the **one** Supabase project you point the
Preview scope at (Vercel's Preview scope is global, not per-branch). Two things worth knowing
before your first schema-changing PR:

- **A PR's own migrations are not applied to its preview.** `deploy-migrations.yml` runs on
  merge to `main` (→ staging) and manual dispatch (→ prod) only — never on PRs. So a preview
  runs against the shared project's _current_ schema; a PR that adds a table/column can't be
  exercised in its own preview until it merges.
- **No per-PR isolation.** Every preview hits the same data. For isolated, ephemeral per-PR
  databases with `supabase/migrations` auto-applied, use
  [Supabase Branching](https://supabase.com/docs/guides/deployment/branching) — the template
  doesn't wire it up, but it closes both the isolation and the migration-sequencing gaps.
- **Auth on previews needs the wildcard redirect** (`https://*-<team>.vercel.app/**`) in the
  shared project's Redirect URLs, or auth breaks on every preview — see
  [Hosted Auth URL configuration](#hosted-auth-url-configuration-required).

### Migrations ↔ app deploy sequencing

On merge to `main`, two independent things happen: Vercel deploys the **prod app**, and
`deploy-migrations.yml` deploys **staging** migrations. Production migrations are the manual
`workflow_dispatch` — run them deliberately **before** promoting a release that depends on
the new schema, so the prod app never deploys ahead of its migrations. For purely additive
migrations the ordering is usually harmless; for breaking changes, sequence on purpose.

## Hosted Auth URL configuration (required)

Supabase Auth builds email links (confirmation, password reset, magic links) from the
project's **Site URL**, and only redirects to URLs on its **Redirect URLs** allow-list —
anything else falls back to the Site URL. A new hosted project defaults the Site URL to
`http://localhost:3000`, so **out of the box, confirmation emails from your deployed app
point at localhost and confirming on production is broken.** The app already sends the right
target (`emailRedirectTo = ${window.location.origin}${AUTH_REDIRECT_PATH}`, built in
`lib/utilities/auth-utility.ts`); the gap is purely the hosted project's config.

Set this on each hosted project — dashboard: **Authentication → URL Configuration**
(`/project/<ref>/auth/url-configuration`):

- **Site URL** → your production app URL, e.g. `https://<app>.vercel.app`.
- **Redirect URLs** (allow-list — add all that apply):
  - `https://<app>.vercel.app/**` — production
  - `https://*-<team>.vercel.app/**` — Vercel preview deploys (wildcard; URLs are per-deploy)
  - `http://localhost:3000/**` — local dev pointed at this hosted project

> **Why migrations don't cover this.** The local Docker stack reads its auth URLs from
> `supabase/config.toml` (`[auth]`), which is **not** pushed to hosted projects —
> `supabase db push` only deploys migrations. So this is a dashboard step (or scripted via
> the Supabase Management API); editing `config.toml` won't reach the hosted project.

## Security headers & CSP (tune before production)

`next.config.ts` sets response security headers (HSTS, `X-Frame-Options`,
`X-Content-Type-Options`, `Referrer-Policy`, `Permissions-Policy`) and a
**Content-Security-Policy**. The CSP is a deliberately permissive **starting point** — it
allows `'unsafe-inline'`/`'unsafe-eval'` for scripts because Next.js emits inline bootstrap
scripts, and it allow-lists the Supabase origin for `connect-src`.

Before shipping, **tighten the CSP** for your app — ideally move `script-src` to a
per-request **nonce** (set in middleware, read in the CSP). After any CSP change, verify the
whole auth flow still works (login, sign-up, email confirmation, password reset) and check the
browser console for CSP violations. Also confirm `connect-src` includes your **hosted**
Supabase URL (it's derived from `NEXT_PUBLIC_SUPABASE_URL` at build time).
