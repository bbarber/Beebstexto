'use client';

import { useCallback, useEffect, useState } from 'react';
import { gameManager, type GameState } from '@/lib/managers/game-manager';
import { gameStorageUtility } from '@/lib/utilities/game-storage-utility';
import type { PuzzleMode } from '@/lib/accessors/puzzle-accessor';

export interface UseGameResult {
  state: GameState | null;
  /** True while the puzzle itself is loading (not per-guess). */
  loading: boolean;
  error: Error | null;
  /** Transient rejection for the last input (duplicate, not a word, …). */
  guessError: string | null;
  /** True while a guess/hint/give-up round trip is in flight. */
  busy: boolean;
  submitGuess: (word: string) => void;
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

  /** Apply an action, surface rejections, and persist the new state. */
  const run = useCallback(
    (action: (current: GameState) => Promise<GameState | string>) => {
      if (!state || busy) return;
      setBusy(true);
      setGuessError(null);
      action(state)
        .then((result) => {
          if (typeof result === 'string') {
            setGuessError(result);
            return;
          }
          setState(result);
          gameStorageUtility.save(result);
        })
        .catch((err) => {
          setGuessError(
            err instanceof Error ? err.message : 'Something went wrong',
          );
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

  const requestHint = useCallback(
    () =>
      run(async (current) => {
        const outcome = await gameManager.requestHint(current);
        return outcome.ok ? outcome.state : outcome.message;
      }),
    [run],
  );

  const giveUp = useCallback(
    () => run((current) => gameManager.giveUp(current)),
    [run],
  );

  return {
    state,
    loading,
    error,
    guessError,
    busy,
    submitGuess,
    requestHint,
    giveUp,
  };
}
