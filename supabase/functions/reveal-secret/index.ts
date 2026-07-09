/**
 * `reveal-secret` — returns today's secret word. Exists as a function-call
 * twin of the app's direct `secrets` query so round-trip latency of the edge
 * runtime can be compared against direct PostgREST access.
 *
 * JWT-verified (config.toml): anonymous visitors still pass because the
 * publishable/anon key supabase-js sends by default is itself a valid JWT.
 * The DB client is bound to the caller's Authorization header, so the same
 * RLS as the direct query applies — only today's row is ever visible.
 */
import { createClient } from '@supabase/supabase-js';
import type { Database } from '../_shared/database.types.ts';
import type { RevealSecretResponse } from '../_shared/reveal-secret-dto.ts';
import { corsPreflightResponse, jsonResponse } from '../_shared/cors.ts';

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return corsPreflightResponse();
  if (req.method !== 'POST') {
    return jsonResponse({ error: 'Method not allowed' }, 405);
  }

  const supabase = createClient<Database>(
    Deno.env.get('SUPABASE_URL')!,
    Deno.env.get('SUPABASE_ANON_KEY') ??
      Deno.env.get('SUPABASE_PUBLISHABLE_KEY')!,
    {
      global: { headers: { Authorization: req.headers.get('Authorization')! } },
    },
  );

  // Unfiltered on purpose: RLS restricts visibility to the current_date row,
  // so the database (not this function) decides what "today" means.
  const { data, error } = await supabase
    .from('secrets')
    .select('word, secret_date')
    .maybeSingle();
  if (error) {
    return jsonResponse({ error: 'Failed to load secret' }, 500);
  }

  const body: RevealSecretResponse = {
    word: data?.word ?? null,
    secretDate: data?.secret_date ?? null,
  };
  return jsonResponse(body);
});
