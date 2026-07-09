'use client';

import { useGame } from '@/hooks/use-game';
import { isFinished } from '@/lib/managers/game-manager';
import type { PuzzleMode } from '@/lib/accessors/puzzle-accessor';
import { Button } from '@/components/ui/button';
import { GuessInput } from '@/components/game/guess-input';
import { GuessRow } from '@/components/game/guess-row';
import { FinishedPanel } from '@/components/game/finished-panel';

/**
 * A full game of Beebstexto: header, action buttons, guess input, the
 * highlighted last guess, and every guess sorted by rank — plus the closest
 * words once the game ends. All state lives in the `useGame` hook.
 */
export function GameBoard({
  mode,
  seed,
  onNewPuzzle,
}: {
  mode: PuzzleMode;
  seed?: number;
  onNewPuzzle?: () => void;
}) {
  const {
    state,
    loading,
    error,
    guessError,
    busy,
    closestWords,
    submitGuess,
    requestHint,
    giveUp,
  } = useGame(mode, seed);

  if (loading) {
    return <p className="text-muted-foreground">Loading puzzle…</p>;
  }
  if (error || !state) {
    return (
      <p role="alert" className="text-destructive">
        Couldn&apos;t load the puzzle. Try refreshing.
      </p>
    );
  }

  const finished = isFinished(state);
  const sorted = [...state.guesses].sort((a, b) => a.rank - b.rank);

  return (
    <div className="flex w-full max-w-xl flex-col gap-4">
      <header className="flex items-baseline justify-between">
        <h1 className="text-xl font-bold">
          {mode === 'daily'
            ? `Puzzle #${state.puzzle.number}`
            : `Random #${state.puzzle.number}`}
        </h1>
        <p className="text-sm text-muted-foreground">
          Guesses: <span className="tabular-nums">{state.guesses.length}</span>
          {state.hintsUsed > 0 && (
            <>
              {' · '}Hints:{' '}
              <span className="tabular-nums">{state.hintsUsed}</span>
            </>
          )}
        </p>
      </header>

      {!finished && (
        <div className="flex justify-center gap-2 pt-2">
          <Button
            variant="outline"
            size="sm"
            onClick={requestHint}
            disabled={busy}
          >
            Hint
          </Button>
          <Button variant="ghost" size="sm" onClick={giveUp} disabled={busy}>
            Give up
          </Button>
          {onNewPuzzle && (
            <Button
              variant="ghost"
              size="sm"
              onClick={onNewPuzzle}
              disabled={busy}
            >
              New puzzle
            </Button>
          )}
        </div>
      )}

      {state.guesses.length === 0 && (
        <p className="text-sm text-muted-foreground">
          Find the secret word. Every guess is ranked by how similar it is — #1
          is the answer. Closer guesses get fuller, greener bars.
        </p>
      )}

      {finished ? (
        <FinishedPanel state={state} onNewPuzzle={onNewPuzzle} />
      ) : (
        <GuessInput onGuess={submitGuess} disabled={busy} />
      )}

      {guessError && (
        <p role="alert" className="text-sm text-destructive">
          {guessError}
        </p>
      )}

      {state.lastGuess && !finished && (
        <div aria-label="Latest guess">
          <GuessRow
            guess={state.lastGuess}
            totalWords={state.puzzle.totalWords}
            highlighted
          />
        </div>
      )}

      {sorted.length > 0 && (
        <div
          className="flex flex-col gap-1 border-t pt-3"
          aria-label="All guesses"
        >
          {sorted.map((guess) => (
            <GuessRow
              key={guess.word}
              guess={guess}
              totalWords={state.puzzle.totalWords}
              highlighted={!finished && guess.word === state.lastGuess?.word}
            />
          ))}
        </div>
      )}

      {finished &&
        (closestWords ? (
          <div
            className="flex flex-col gap-1 border-t pt-3"
            aria-label="Closest words"
          >
            <h2 className="text-sm text-muted-foreground">
              The {closestWords.length} closest words
            </h2>
            {closestWords.map((guess) => (
              <GuessRow
                key={guess.word}
                guess={guess}
                totalWords={state.puzzle.totalWords}
              />
            ))}
          </div>
        ) : (
          <p className="border-t pt-3 text-sm text-muted-foreground">
            Loading closest words…
          </p>
        ))}
    </div>
  );
}
