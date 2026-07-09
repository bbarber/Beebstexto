/**
 * `reveal-secret-pg` — latency-comparison variant of `reveal-secret` that
 * skips PostgREST entirely: a module-scope postgres.js pool over the injected
 * `SUPABASE_DB_URL` queries Postgres directly.
 *
 * This connection runs as the `postgres` role and BYPASSES RLS — justified
 * here because the query hard-codes the exact predicate the RLS policy
 * enforces (`secret_date = current_date`), the function takes no input that
 * could widen it, and only `word`/`secret_date` are returned.
 */
import postgres from 'postgres';
import type { RevealSecretResponse } from '../_shared/reveal-secret-dto.ts';
import { corsPreflightResponse, jsonResponse } from '../_shared/cors.ts';

const sql = postgres(Deno.env.get('SUPABASE_DB_URL')!, {
  max: 2,
  prepare: false,
});

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return corsPreflightResponse();
  if (req.method !== 'POST') {
    return jsonResponse({ error: 'Method not allowed' }, 405);
  }

  let rows: { word: string; secret_date: string }[];
  try {
    rows = await sql`
      select word, secret_date::text as secret_date
      from public.secrets
      where secret_date = current_date
    `;
  } catch {
    return jsonResponse({ error: 'Failed to load secret' }, 500);
  }

  const body: RevealSecretResponse = {
    word: rows[0]?.word ?? null,
    secretDate: rows[0]?.secret_date ?? null,
  };
  return jsonResponse(body);
});
