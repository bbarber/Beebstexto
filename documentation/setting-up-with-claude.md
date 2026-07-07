# Setting up a new project with Claude

This template is built to be driven by an AI agent. The goal: point Claude at the repo and
say _"clone this template and set up the project"_, and have it do as much as possible via
CLIs — pausing only where a human must click in a portal.

> **For the agent:** CLI flags drift between versions. Before running a command you're
> unsure about, run `<cli> --help` (or the subcommand's `--help`) to confirm flags. Prefer
> non-interactive flags; when a step needs interactive auth or a portal, stop and ask the
> human.

## Prerequisites the human should have installed & authenticated

The more of these are ready up front, the more Claude can automate end to end.

| Tool | Why | Install | Auth |
| --- | --- | --- | --- |
| **GitHub CLI** (`gh`) | create the repo, set CI secrets/environments | `brew install gh` | `gh auth login` |
| **Supabase CLI** | local stack + create/link hosted projects, push migrations | bundled (`pnpm exec supabase`) or `brew install supabase/tap/supabase` | PAT — see note (interactive `supabase login` fails headless) |
| **Docker** | runs the local Supabase stack | Docker Desktop / OrbStack / Podman | n/a |
| **Node 24** | runtime | `mise install` (optional) or native | n/a |
| **Deno 2** | Edge Functions toolchain (`functions:check` / `functions:lint`) | `mise install` (optional) or native | n/a |
| **Vercel CLI** | link repo, set env vars, deploys | `pnpm add -g vercel` | `vercel login` |

### MCP servers

The template ships the **Vercel MCP** (`.mcp.json`, remote OAuth at `https://mcp.vercel.com`)
— run `/mcp` in Claude Code to authorize. It's good for managing/inspecting projects,
deployments, and build logs.

The **Supabase MCP is intentionally NOT committed.** Reasons: Supabase's own guidance is
"never connect the MCP to production"; it's hosted-only (your local Docker stack uses the
`supabase` CLI, not the MCP); and it needs a token + project ref. If you want it, add it
yourself **read-only and scoped to a dev project**:

```jsonc
// .mcp.json — opt-in, dev project only
"supabase": {
  "type": "http",
  "url": "https://mcp.supabase.com/mcp?project_ref=${SUPABASE_PROJECT_REF}&read_only=true",
  "headers": { "Authorization": "Bearer ${SUPABASE_ACCESS_TOKEN}" }
}
```

## The flow

### 1. Create the repo from the template (automatable — `gh`)

```bash
gh repo create <org>/<new-app> \
  --template dontpaniclabs/supabase-nextjs-template \
  --private --clone
cd <new-app>
```

Then name the project — this rewrites the placeholders (`package.json` name, `lib/site.ts`)
and generates a project README. It takes the name as an argument, so it works headless:

```bash
pnpm run init -- "<App Name>"
```

### 2. Local environment (automatable — needs Docker running)

```bash
pnpm install
pnpm run setup     # starts local Supabase in Docker, writes .env.local, runs db reset
pnpm run dev       # http://localhost:3000
```

### 3. Hosted Supabase projects — staging & production

**Human step (portal):** create a Supabase **personal access token** at
https://app.supabase.com/account/tokens and export it: `export SUPABASE_ACCESS_TOKEN=...`.
Org/billing selection may also need a human.

> **Agents: don't use interactive `supabase login`.** It can't run in a non-TTY shell — it
> fails with `LegacyLoginMissingTokenError: Cannot use automatic login flow inside non-TTY
> environments`. Authenticate the CLI with a personal access token instead: either export
> `SUPABASE_ACCESS_TOKEN` (the CLI reads it from the env) or run
> `supabase login --token <pat>` (persists to the CLI credential store, survives across shell
> invocations). The PAT is the only auth path that works headless.

Then, per environment, this is automatable:

```bash
# Create (or use existing) project, then link and push the schema.
supabase projects create <app>-staging --org-id <org> --region <region> --db-password <pw>
supabase link --project-ref <staging-ref>
supabase db push
```

Repeat for production. (If your org/policy requires it, a human may create the projects in
the portal instead — then Claude just does `link` + `db push`.)

### 4. CI secrets & environments (automatable — `gh`)

CI/CD deploys migrations (see [deployment.md](./deployment.md)). Wire the secrets:

> **`SUPABASE_ACCESS_TOKEN` is often human-only.** An agent can run `gh secret set` only if
> it has the token's **value** (e.g. the human exported it to `SUPABASE_ACCESS_TOKEN` this
> session). If the human authenticated with interactive `supabase login`, the token lives in
> the OS keychain and can't be read back — in that case the human sets this one secret
> themselves. The two per-environment secrets below (`SUPABASE_PROJECT_ID`,
> `SUPABASE_DB_PASSWORD`) are plain values the agent can set.

```bash
# Account-level token, shared (needs the PAT value available in the env):
gh secret set SUPABASE_ACCESS_TOKEN --body "$SUPABASE_ACCESS_TOKEN"

# Create GitHub Environments and scope per-target secrets:
gh api -X PUT repos/<org>/<new-app>/environments/staging
gh api -X PUT repos/<org>/<new-app>/environments/production
gh secret set SUPABASE_PROJECT_ID  --env staging    --body "<staging-ref>"
gh secret set SUPABASE_DB_PASSWORD --env staging    --body "<staging-pw>"
gh secret set SUPABASE_PROJECT_ID  --env production  --body "<prod-ref>"
gh secret set SUPABASE_DB_PASSWORD --env production  --body "<prod-pw>"
```

**Human step (portal, recommended):** add a **required reviewer** to the `production`
environment so manual prod deploys pause for approval (GitHub → Settings → Environments).

### 5. Push & verify

```bash
git add -A && git commit -m "Initialize project from template" && git push
```

CI runs lint/types/unit/build + e2e. A merge to `main` deploys migrations to staging
automatically; production deploys run via **Actions → Deploy migrations → Run workflow**.

> **Expected:** the **Deploy migrations** run triggered when the repo was first created (the
> template's initial commit touches `supabase/migrations/**`) will show as **failed** — it
> ran before the hosted project and secrets from steps 3–4 existed. Once those are in place,
> **re-run it** (Actions → the failed run → Re-run jobs). See
> [deployment.md](./deployment.md#migration-deploy-workflow).

### 6. Vercel hosting + preview deploys (CLI-first)

Use Vercel's native Git integration (PR previews + prod on `main`):

> **Prerequisite (human, browser): authorize the Vercel GitHub App on the repo/org.**
> `vercel git connect` (and the `--yes` auto-connect during `vercel link`) **fails on a
> private repo until the Vercel GitHub App is installed/authorized** — you'll see
> `Failed to connect <owner>/<repo> to project … access to the repository if it's private`.
> Install it via the Vercel dashboard (Add New → Project → import the repo, or Account →
> Settings → Integrations). Until then, `vercel --prod` is the CLI fallback that gets a first
> deploy live without Git integration.

```bash
pnpm add -g vercel
vercel login
vercel link            # link repo to a Vercel project (writes .vercel/, gitignored)
vercel git connect     # enable auto previews + production deploys from Git
                       #   (needs the GitHub App authorized first — see note above)
# Fallback if Git integration isn't wired yet:
vercel --prod          # deploy current code to production directly from the CLI

# Env vars per scope — Preview -> staging Supabase, Production -> prod Supabase:
vercel env add NEXT_PUBLIC_SUPABASE_URL production
vercel env add NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY production
vercel env add NEXT_PUBLIC_SUPABASE_URL preview
vercel env add NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY preview
```

**Human step:** Vercel auth/login and team/billing selection happen in the browser. After
that, the link + env steps are scriptable. Use the **Vercel MCP** to inspect deployments and
logs. Full detail: [deployment.md](./deployment.md#app-hosting-vercel).

## Quick "what's automatable" summary

- **Claude can do:** create repo, install, `pnpm run init`, local Supabase,
  create/link/push hosted DBs, set CI environments + the per-env `SUPABASE_PROJECT_ID` /
  `SUPABASE_DB_PASSWORD` secrets, `vercel link` + env vars, `vercel --prod`, inspect Vercel
  deployments via MCP, commit/push.
- **Human must do:** generate the Supabase access token (and often set the
  `SUPABASE_ACCESS_TOKEN` CI secret — see #4), first-time CLI/OAuth auth (`gh`,
  `supabase login --token`, `vercel login`), **authorize the Vercel GitHub App** so
  `vercel git connect` works, org/billing selection, prod approval reviewers, anything behind
  a portal that lacks a CLI.
