import { NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { gameRequestSchema } from '@/lib/accessors/game-dto';
import {
  gameServerManager,
  type GameOutcome,
} from '@/lib/managers/game-server-manager';

/**
 * `POST /api/game` — the game's server door (contract: `game-dto.ts`).
 * Thin by design: authenticate, validate against the DTO, dispatch to
 * `GameServerManager`, map the outcome to HTTP. The proxy already redirects
 * anonymous page loads, but this route re-checks auth itself so the API is
 * closed even where the proxy isn't in front of it.
 */
export async function POST(request: Request) {
  const supabase = await createClient();
  const { data } = await supabase.auth.getClaims();
  if (!data?.claims) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  let raw: unknown;
  try {
    raw = await request.json();
  } catch {
    return NextResponse.json({ error: 'Body must be JSON' }, { status: 400 });
  }
  const parsed = gameRequestSchema.safeParse(raw);
  if (!parsed.success) {
    const issues = parsed.error.issues
      .map((i) => `${i.path.join('.') || '(body)'}: ${i.message}`)
      .join('; ');
    return NextResponse.json({ error: issues }, { status: 400 });
  }

  const manager = gameServerManager();
  const body = parsed.data;
  let outcome: GameOutcome<unknown>;
  switch (body.action) {
    case 'start':
      outcome = await manager.start(body.mode, body.seed);
      break;
    case 'guess':
      outcome = await manager.guess(body.puzzleId, body.word);
      break;
    case 'hint':
      outcome = await manager.hint(body.puzzleId, body.bestRank);
      break;
    case 'reveal':
      outcome = await manager.reveal(body.puzzleId);
      break;
    case 'closest':
      outcome = await manager.closest(body.puzzleId, body.count);
      break;
  }

  switch (outcome.kind) {
    case 'ok':
      return NextResponse.json(outcome.body);
    case 'bad-request':
      return NextResponse.json({ error: outcome.message }, { status: 400 });
    case 'not-found':
      return NextResponse.json({ error: outcome.message }, { status: 404 });
  }
}
