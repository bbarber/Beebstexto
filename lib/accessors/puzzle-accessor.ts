import { env } from '@/lib/env';
import { FakePuzzleAccessor } from '@/lib/accessors/fake-puzzle-accessor';
import {
  gameClosestResponseSchema,
  gameGuessResponseSchema,
  gameHintResponseSchema,
  gameRevealResponseSchema,
  gameStartResponseSchema,
  type GameRequest,
} from '@/lib/accessors/game-dto';

/** How a puzzle was selected. */
export type PuzzleMode = 'daily' | 'random';

/** A playable puzzle. The secret word never leaves the server. */
export interface Puzzle {
  /** Server-issued opaque id, e.g. `daily:2026-07-09` or `random:483`. */
  id: string;
  mode: PuzzleMode;
  /** Display number — the daily puzzle count or the random seed. */
  number: number;
  /** Size of the ranked lexicon; the worst possible rank. */
  totalWords: number;
}

/** A scored guess: the BASE form of the word and its rank (1 = the secret). */
export interface GuessResult {
  word: string;
  rank: number;
}

/**
 * Data-access contract for puzzles and guess scoring. `GameManager` uses this.
 *
 * Served by {@link GamePuzzleAccessor} (`POST /api/game` over the real
 * `words`/`puzzles` schema) or by the in-repo `FakePuzzleAccessor`;
 * `defaultPuzzleAccessor()` picks via `NEXT_PUBLIC_GAME_BACKEND`.
 */
export interface IPuzzleAccessor {
  /** Today's puzzle. `dateIso` is advisory — the real backend's clock wins. */
  getDailyPuzzle(dateIso: string): Promise<Puzzle>;
  /** A seed-addressable puzzle, so a random game is stable across reloads. */
  getRandomPuzzle(seed: number): Promise<Puzzle>;
  /**
   * Score a normalized guess against a puzzle's secret. The result carries
   * the word's base form ("running" scores as "run"). Null when the word
   * isn't in the vocabulary.
   */
  scoreGuess(puzzleId: string, word: string): Promise<GuessResult | null>;
  /** A word ranked better than `bestRank` (never the secret itself). */
  getHint(puzzleId: string, bestRank: number | null): Promise<GuessResult>;
  /** The secret word (rank 1), for give-up. */
  revealSecret(puzzleId: string): Promise<GuessResult>;
  /**
   * The `count` nearest words to the secret, rank 1 (the secret itself)
   * first — the end-of-game reveal.
   */
  getClosestWords(puzzleId: string, count: number): Promise<GuessResult[]>;
}

/**
 * Real accessor: every operation is one `POST /api/game` call — the only
 * door to the locked-down `words`/`puzzles` tables. Responses are parsed
 * against the shared DTOs so a contract drift fails loudly.
 */
export class GamePuzzleAccessor implements IPuzzleAccessor {
  async getDailyPuzzle(): Promise<Puzzle> {
    const data = await this.invoke({ action: 'start', mode: 'daily' });
    const parsed = gameStartResponseSchema.parse(data);
    return {
      id: parsed.puzzleId,
      mode: parsed.mode,
      number: parsed.number,
      totalWords: parsed.totalWords,
    };
  }

  async getRandomPuzzle(seed: number): Promise<Puzzle> {
    const data = await this.invoke({ action: 'start', mode: 'random', seed });
    const parsed = gameStartResponseSchema.parse(data);
    return {
      id: parsed.puzzleId,
      mode: parsed.mode,
      number: parsed.number,
      totalWords: parsed.totalWords,
    };
  }

  async scoreGuess(
    puzzleId: string,
    word: string,
  ): Promise<GuessResult | null> {
    const data = await this.invoke({ action: 'guess', puzzleId, word });
    const parsed = gameGuessResponseSchema.parse(data);
    return parsed.recognized ? parsed.guess : null;
  }

  async getHint(
    puzzleId: string,
    bestRank: number | null,
  ): Promise<GuessResult> {
    const data = await this.invoke({ action: 'hint', puzzleId, bestRank });
    return gameHintResponseSchema.parse(data).hint;
  }

  async revealSecret(puzzleId: string): Promise<GuessResult> {
    const data = await this.invoke({ action: 'reveal', puzzleId });
    return gameRevealResponseSchema.parse(data).secret;
  }

  async getClosestWords(
    puzzleId: string,
    count: number,
  ): Promise<GuessResult[]> {
    const data = await this.invoke({ action: 'closest', puzzleId, count });
    return gameClosestResponseSchema.parse(data).closest;
  }

  private async invoke(body: GameRequest): Promise<unknown> {
    const response = await fetch('/api/game', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
    if (!response.ok) {
      let message = `Game API error (${response.status})`;
      try {
        const payload: unknown = await response.json();
        if (
          typeof payload === 'object' &&
          payload !== null &&
          typeof (payload as { error?: unknown }).error === 'string'
        ) {
          message = (payload as { error: string }).error;
        }
      } catch {
        // Non-JSON error body — keep the status-based message.
      }
      throw new Error(message);
    }
    return response.json();
  }
}

/**
 * The accessor the app plays against, chosen by `NEXT_PUBLIC_GAME_BACKEND`:
 * 'api' → the real `/api/game` route; 'fake' → curated in-repo data (no
 * database needed).
 */
export function defaultPuzzleAccessor(): IPuzzleAccessor {
  return env.NEXT_PUBLIC_GAME_BACKEND === 'api'
    ? new GamePuzzleAccessor()
    : new FakePuzzleAccessor();
}
