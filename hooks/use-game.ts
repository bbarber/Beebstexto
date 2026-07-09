'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import {
  gameManager,
  isFinished,
  type GameState,
} from '@/lib/managers/game-manager';
import { gameStorageUtility } from '@/lib/utilities/game-storage-utility';
import type { GuessResult, PuzzleMode } from '@/lib/accessors/puzzle-accessor';

export interface UseGameResult {
  state: GameState | null;
  /** True while the puzzle itself is loading (not per-guess). */
  loading: boolean;
  error: Error | null;
  /** Transient rejection for the last input (duplicate, not a word, …). */
  guessError: string | null;
  /** True while a guess/hint/give-up round trip is in flight. */
  busy: boolean;
  /**
   * The closest words to the secret (rank 1 first), fetched once the game
   * finishes. Null until then (and while loading); empty when the fetch
   * failed, so consumers never wait forever.
   */
  closestWords: GuessResult[] | null;
  /** Resolves true when the guess advanced the game, false when rejected. */
  submitGuess: (word: string) => Promise<boolean>;
  requestHint: () => void;
  giveUp: () => void;
}

/** Today's date in the player's own timezone, as ISO `yyyy-mm-dd`. */
function localDateIso(): string {
  return new Intl.DateTimeFormat('en-CA').format(new Date());
}

/**
 * Drive one game of Beebstexto via the {@link gameManager}. Loads the daily
 * puzzle (or the random puzzle for `seed`), resumes saved progress from
 * storage, and persists after every action so a reload picks up mid-game.
 */
export function useGame(mode: PuzzleMode, seed?: number): UseGameResult {
  const [state, setState] = useState<GameState | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<Error | null>(null);
  const [guessError, setGuessError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [closestWords, setClosestWords] = useState<GuessResult[] | null>(null);
  // Guards the closest-words fetch so re-renders of a finished game don't
  // refetch (a ref, not state — it never needs to trigger a render).
  const closestRequested = useRef(false);

  // The initial useState values already describe "loading a fresh puzzle", so
  // the effect only sets state from async callbacks. Consumers that switch
  // puzzles (a new random seed) remount via `key` for a clean reset.
  useEffect(() => {
    let cancelled = false;
    const start =
      mode === 'daily'
        ? gameManager.startDailyGame(localDateIso())
        : gameManager.startRandomGame(seed ?? 1);
    start
      .then((fresh) => {
        if (cancelled) return;
        const saved = gameStorageUtility.load(fresh.puzzle.id);
        setState(saved ? gameManager.restoreGame(fresh.puzzle, saved) : fresh);
      })
      .catch((err) => {
        if (cancelled) return;
        setError(
          err instanceof Error ? err : new Error('Failed to load the puzzle'),
        );
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [mode, seed]);

  // Once the game is finished, fetch the end-of-game "closest words" reveal
  // exactly once. State is only set inside async callbacks; a failed fetch
  // resolves to an empty list so the UI never shows a loading line forever.
  useEffect(() => {
    if (!state || !isFinished(state) || closestRequested.current) return;
    closestRequested.current = true;
    let cancelled = false;
    gameManager
      .getClosestWords(state)
      .then((words) => {
        if (!cancelled) setClosestWords(words);
      })
      .catch(() => {
        if (!cancelled) setClosestWords([]);
      });
    return () => {
      cancelled = true;
    };
  }, [state]);

  /**
   * Apply an action, surface rejections, and persist the new state.
   * Resolves true when the action advanced the state, false when it was
   * rejected (guessError set) or failed.
   */
  const run = useCallback(
    (
      action: (current: GameState) => Promise<GameState | string>,
    ): Promise<boolean> => {
      if (!state || busy) return Promise.resolve(false);
      setBusy(true);
      setGuessError(null);
      return action(state)
        .then((result) => {
          if (typeof result === 'string') {
            setGuessError(result);
            return false;
          }
          setState(result);
          gameStorageUtility.save(result);
          return true;
        })
        .catch((err: unknown) => {
          setGuessError(
            err instanceof Error ? err.message : 'Something went wrong',
          );
          return false;
        })
        .finally(() => setBusy(false));
    },
    [state, busy],
  );

  const submitGuess = useCallback(
    (word: string) =>
      run(async (current) => {
        const outcome = await gameManager.submitGuess(current, word);
        return outcome.ok ? outcome.state : outcome.message;
      }),
    [run],
  );

  const requestHint = useCallback(() => {
    void run(async (current) => {
      const outcome = await gameManager.requestHint(current);
      return outcome.ok ? outcome.state : outcome.message;
    });
  }, [run]);

  const giveUp = useCallback(() => {
    void run((current) => gameManager.giveUp(current));
  }, [run]);

  return {
    state,
    loading,
    error,
    guessError,
    busy,
    closestWords,
    submitGuess,
    requestHint,
    giveUp,
  };
}
