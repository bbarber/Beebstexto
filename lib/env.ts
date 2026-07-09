import { createEnv } from '@t3-oss/env-nextjs';
import { z } from 'zod';

/**
 * Typed, validated environment variables.
 *
 * Import `env` instead of reading `process.env` directly — access is type-safe and
 * misconfiguration fails fast at startup/build instead of as a vague runtime error.
 *
 * - `server`: server-only secrets (never exposed to the browser).
 * - `client`: must be prefixed `NEXT_PUBLIC_` to be inlined into client bundles.
 *
 * Set `SKIP_ENV_VALIDATION=1` to bypass (e.g. Docker builds without real values).
 */
export const env = createEnv({
  server: {
    /**
     * Direct Postgres connection for the game API (`app/api/game`) — the
     * `words`/`puzzles` tables have no client grants, and similarity ranking
     * needs raw SQL. Optional so fake-backend/dev setups build without it;
     * the game API fails with a clear error on first use if it's missing.
     * Locally this is the Docker stack's DB URL; hosted, use the project's
     * pooler connection string.
     */
    SUPABASE_DB_URL: z.string().url().optional(),
  },
  client: {
    NEXT_PUBLIC_SUPABASE_URL: z.url(),
    NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: z.string().min(1),
    /**
     * Which puzzle backend the game plays against: the real `/api/game`
     * route ('api') or curated in-repo data ('fake', no database needed).
     * Drop the flag when the fake retires.
     */
    NEXT_PUBLIC_GAME_BACKEND: z.enum(['fake', 'api']).default('fake'),
  },
  // Next.js inlines NEXT_PUBLIC_* at build time, so client vars must be listed
  // explicitly rather than destructured from a runtime process.env.
  runtimeEnv: {
    SUPABASE_DB_URL: process.env.SUPABASE_DB_URL,
    NEXT_PUBLIC_SUPABASE_URL: process.env.NEXT_PUBLIC_SUPABASE_URL,
    NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY:
      process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY,
    NEXT_PUBLIC_GAME_BACKEND: process.env.NEXT_PUBLIC_GAME_BACKEND,
  },
  emptyStringAsUndefined: true,
  skipValidation: !!process.env.SKIP_ENV_VALIDATION,
});
