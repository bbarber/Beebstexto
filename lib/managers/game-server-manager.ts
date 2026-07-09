import {
  WordAccessor,
  type IWordAccessor,
} from '@/lib/accessors/word-accessor';
import {
  dailyPuzzleNumber,
  hintTargetRank,
  parsePuzzleId,
} from '@/lib/utilities/game-rules-utility';
import type {
  GameClosestResponse,
  GameGuessResponse,
  GameHintResponse,
  GameRevealResponse,
  GameStartResponse,
} from '@/lib/accessors/game-dto';

/** A manager result the API route maps onto an HTTP response. */
export type GameOutcome<T> =
  | { kind: 'ok'; body: T }
  | { kind: 'bad-request'; message: string }
  | { kind: 'not-found'; message: string };

/**
 * Server-side orchestration for the game API: resolves puzzles, scores
 * guesses, and applies the hint/reveal rules over the {@link IWordAccessor}.
 * Stateless — every request stands alone. Dependencies are injected,
 * defaulting to the real implementations.
 *
 * SERVER-ONLY (the accessor holds a direct DB connection); only
 * `app/api/game/route.ts` should import the shared instance.
 */
export class GameServerManager {
  constructor(private readonly accessor: IWordAccessor) {}

  /** Resolve today's daily puzzle or a seed's random puzzle. */
  async start(
    mode: 'daily' | 'random',
    seed?: number,
  ): Promise<GameOutcome<GameStartResponse>> {
    if (mode === 'daily') {
      const date = await this.accessor.getDailyPuzzleDate();
      if (date === null) {
        return {
          kind: 'not-found',
          message: 'No puzzle is scheduled for today.',
        };
      }
      return {
        kind: 'ok',
        body: {
          puzzleId: `daily:${date}`,
          mode,
          number: dailyPuzzleNumber(date),
          totalWords: await this.accessor.countScorableWords(),
        },
      };
    }

    if (seed === undefined) {
      return { kind: 'bad-request', message: 'A random game needs a seed.' };
    }
    const secret = await this.accessor.getSecret({ mode: 'random', seed });
    if (secret === null) {
      return { kind: 'not-found', message: 'No candidate words available.' };
    }
    return {
      kind: 'ok',
      body: {
        puzzleId: `random:${seed}`,
        mode,
        number: seed,
        totalWords: await this.accessor.countScorableWords(),
      },
    };
  }

  /** Score one guess against a puzzle's secret. */
  async guess(
    puzzleId: string,
    word: string,
  ): Promise<GameOutcome<GameGuessResponse>> {
    const ref = parsePuzzleId(puzzleId);
    if (ref === null) {
      return { kind: 'bad-request', message: 'Unknown puzzle id.' };
    }

    const scored = await this.accessor.scoreGuess(ref, word);
    if (scored !== null) {
      return { kind: 'ok', body: { recognized: true, guess: scored } };
    }

    // Nothing scored: either the puzzle doesn't exist (bad/forged id) or the
    // word isn't in the vocabulary. Only the failure path pays this check.
    if ((await this.accessor.getSecret(ref)) === null) {
      return { kind: 'not-found', message: 'Puzzle not found.' };
    }
    return { kind: 'ok', body: { recognized: false } };
  }

  /** A hint: a word ranked better than the caller's best so far. */
  async hint(
    puzzleId: string,
    bestRank: number | null,
  ): Promise<GameOutcome<GameHintResponse>> {
    const ref = parsePuzzleId(puzzleId);
    if (ref === null) {
      return { kind: 'bad-request', message: 'Unknown puzzle id.' };
    }

    const rank = hintTargetRank(bestRank);
    const word = await this.accessor.getWordAtRank(ref, rank);
    if (word === null) {
      return { kind: 'not-found', message: 'Puzzle not found.' };
    }
    return { kind: 'ok', body: { hint: { word, rank } } };
  }

  /** The secret itself (give-up). */
  async reveal(puzzleId: string): Promise<GameOutcome<GameRevealResponse>> {
    const ref = parsePuzzleId(puzzleId);
    if (ref === null) {
      return { kind: 'bad-request', message: 'Unknown puzzle id.' };
    }

    const word = await this.accessor.getSecret(ref);
    if (word === null) {
      return { kind: 'not-found', message: 'Puzzle not found.' };
    }
    return { kind: 'ok', body: { secret: { word, rank: 1 } } };
  }

  /**
   * The `count` nearest words to the secret, rank 1 (the secret itself)
   * first — the end-of-game reveal. The DTO already caps `count` at 500 at
   * the route; the clamp here is defensive for other callers.
   */
  async closest(
    puzzleId: string,
    count = 100,
  ): Promise<GameOutcome<GameClosestResponse>> {
    const ref = parsePuzzleId(puzzleId);
    if (ref === null) {
      return { kind: 'bad-request', message: 'Unknown puzzle id.' };
    }

    const closest = await this.accessor.getTopWords(ref, Math.min(count, 500));
    if (closest.length === 0) {
      return { kind: 'not-found', message: 'Puzzle not found.' };
    }
    return { kind: 'ok', body: { closest } };
  }
}

let shared: GameServerManager | null = null;

/**
 * Shared instance wired with the real accessor, created lazily so importing
 * this module doesn't open a DB pool (or demand `SUPABASE_DB_URL`) until the
 * first request.
 */
export function gameServerManager(): GameServerManager {
  shared ??= new GameServerManager(new WordAccessor());
  return shared;
}
