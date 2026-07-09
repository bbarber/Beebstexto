import type { GameState } from '@/lib/managers/game-manager';
import type { GuessResult } from '@/lib/accessors/puzzle-accessor';

/** The persisted slice of a {@link GameState} — everything but the puzzle. */
export interface SavedGame {
  guesses: GuessResult[];
  lastGuess: GuessResult | null;
  hintsUsed: number;
  gaveUp: boolean;
}

/** Persistence contract for in-progress games. `useGame` uses this. */
export interface IGameStorageUtility {
  load(puzzleId: string): SavedGame | null;
  save(state: GameState): void;
}

const KEY_PREFIX = 'beebstexto:game:';

/**
 * Saves game progress to `localStorage`, keyed by puzzle id, so a reload
 * resumes the same daily or random game. Storage is injected for tests and
 * absent-storage environments (SSR) degrade to a no-op.
 */
export class GameStorageUtility implements IGameStorageUtility {
  constructor(
    private readonly storage: Storage | null = typeof window === 'undefined'
      ? null
      : window.localStorage,
  ) {}

  /** Load a saved game, or null when missing or unreadable. */
  load(puzzleId: string): SavedGame | null {
    const raw = this.storage?.getItem(KEY_PREFIX + puzzleId);
    if (!raw) return null;
    try {
      const parsed: unknown = JSON.parse(raw);
      return isSavedGame(parsed) ? parsed : null;
    } catch {
      return null;
    }
  }

  /** Persist the resumable slice of a game. Quota errors are swallowed. */
  save(state: GameState): void {
    const saved: SavedGame = {
      guesses: state.guesses,
      lastGuess: state.lastGuess,
      hintsUsed: state.hintsUsed,
      gaveUp: state.gaveUp,
    };
    try {
      this.storage?.setItem(
        KEY_PREFIX + state.puzzle.id,
        JSON.stringify(saved),
      );
    } catch {
      // Persistence is best-effort; the game keeps working without it.
    }
  }
}

function isSavedGame(value: unknown): value is SavedGame {
  if (typeof value !== 'object' || value === null) return false;
  const v = value as Record<string, unknown>;
  return (
    Array.isArray(v.guesses) &&
    v.guesses.every(
      (g: unknown) =>
        typeof g === 'object' &&
        g !== null &&
        typeof (g as GuessResult).word === 'string' &&
        typeof (g as GuessResult).rank === 'number',
    ) &&
    (v.lastGuess === null ||
      (typeof v.lastGuess === 'object' &&
        v.lastGuess !== null &&
        typeof (v.lastGuess as GuessResult).word === 'string' &&
        typeof (v.lastGuess as GuessResult).rank === 'number')) &&
    typeof v.hintsUsed === 'number' &&
    typeof v.gaveUp === 'boolean'
  );
}

/** Shared instance backed by the browser's localStorage. */
export const gameStorageUtility = new GameStorageUtility();
