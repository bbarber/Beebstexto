/**
 * `reveal-secret-warm` — latency-comparison variant of `reveal-secret` that
 * hoists the Supabase client to module scope, so warm invocations reuse the
 * client and its connection instead of re-creating both per request.
 *
 * The client is NOT bound to the caller's Authorization header (that would
 * require per-request construction — the thing this variant avoids). It runs
 * as plain `anon`, which for `secrets` yields identical visibility: the RLS
 * policy is date-based (`secret_date = current_date`), not user-based.
 */
import { createClient } from '@supabase/supabase-js';
import type { Database } from '../_shared/database.types.ts';
import type { RevealSecretResponse } from '../_shared/reveal-secret-dto.ts';
import { corsPreflightResponse, jsonResponse } from '../_shared/cors.ts';

const supabase = createClient<Database>(
  Deno.env.get('SUPABASE_URL')!,
  Deno.env.get('SUPABASE_ANON_KEY') ??
    Deno.env.get('SUPABASE_PUBLISHABLE_KEY')!,
);

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return corsPreflightResponse();
  if (req.method !== 'POST') {
    return jsonResponse({ error: 'Method not allowed' }, 405);
  }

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
