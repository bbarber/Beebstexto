# Credentials & secrets

Setting up the full stack means juggling several secret-ish values, several with
near-identical names. This is the map: what each one is, how to recognize it, where to get
it, and where it goes. When a doc says "the token" or "the key," check here for _which_ one.

| Value                     | Format / prefix         | Where to get it                                  | Used by / where it goes                                                     |
| ------------------------- | ----------------------- | ------------------------------------------------ | --------------------------------------------------------------------------- |
| **Publishable key**       | `sb_publishable_…`      | Dashboard → Project Settings → API; `db:status`  | Browser client. `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` in `.env.local`/Vercel |
| **Legacy anon key**       | `eyJ…` (JWT)            | `supabase status`                                | Older equivalent of the publishable key; being deprecated. Avoid for new work |
| **service_role key**      | `eyJ…` (JWT)            | Dashboard → API                                  | Server-side admin (legacy). **Never** ship to the browser                    |
| **Secret key**            | `sb_secret_…`           | Dashboard → API                                  | Server-side admin (new). **Never** ship to the browser                       |
| **DB password**           | (you set it)            | Set at project creation                          | `supabase link` / `db push`; CI secret `SUPABASE_DB_PASSWORD` (per env)      |
| **Personal access token** | `sbp_…`                 | https://app.supabase.com/account/tokens          | CLI auth (`SUPABASE_ACCESS_TOKEN` / `supabase login --token`); CI secret     |
| **`VERCEL_OIDC_TOKEN`**   | signed JWT              | Written to `.env.local` by `vercel link`/`env pull` | OIDC federation. **Unused by this template** — safe to ignore/remove        |

## The ones that trip people up

- **Publishable key vs. legacy anon key.** Both authorize the browser client; both are
  `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`. New hosted projects give you the `sb_publishable_…`
  form — use it. `pnpm run setup` writes the local project's publishable key into the same
  var, so local and hosted match.
- **Personal access token vs. DB password.** Different things. The **PAT** (`sbp_…`)
  authenticates the _CLI/Management API_ as you; the **DB password** authenticates the
  _Postgres connection_ for `db push`. CI needs both, plus the project ref.
- **`SUPABASE_PROJECT_ID`** is just the project **ref** (the `abcd…` in the dashboard URL),
  not a secret per se — but it's stored as a per-environment secret alongside the DB password.
- **`VERCEL_OIDC_TOKEN`** appears in `.env.local` after `vercel link` and is used by nothing
  here. Don't paste it elsewhere; don't treat it as a Supabase key.

See [setting-up-with-claude.md](./setting-up-with-claude.md) for where each is created during
setup, and [deployment.md](./deployment.md) for the CI-secret wiring.
