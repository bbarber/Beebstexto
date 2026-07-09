/**
 * `ping` — answers "pong" and does nothing else. The latency floor of the
 * edge-function path: no database, no external calls, so a round trip against
 * this function measures pure transport + gateway + runtime overhead. Compare
 * with the reveal-secret variants to see what their DB access adds.
 *
 * JWT-verified (config.toml): anonymous visitors pass because the
 * publishable/anon key supabase-js sends by default is itself a valid JWT.
 */
import type { PingResponse } from '../_shared/ping-dto.ts';
import { corsPreflightResponse, jsonResponse } from '../_shared/cors.ts';

Deno.serve((req) => {
  if (req.method === 'OPTIONS') return corsPreflightResponse();
  if (req.method !== 'POST') {
    return jsonResponse({ error: 'Method not allowed' }, 405);
  }

  const body: PingResponse = { message: 'pong' };
  return jsonResponse(body);
});
