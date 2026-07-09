'use client';

import { useState } from 'react';
import { Button } from '@/components/ui/button';
import {
  gameManager,
  isWon,
  type GameState,
} from '@/lib/managers/game-manager';

/**
 * End-of-game banner: the verdict, the revealed word, and a copy-to-clipboard
 * share summary (word counts only — never the answer).
 */
export function FinishedPanel({
  state,
  onNewPuzzle,
}: {
  state: GameState;
  onNewPuzzle?: () => void;
}) {
  const [copied, setCopied] = useState(false);
  const won = isWon(state);
  const secret = state.guesses.find((g) => g.rank === 1);

  const share = () => {
    navigator.clipboard
      .writeText(gameManager.buildShareText(state))
      .then(() => {
        setCopied(true);
        setTimeout(() => setCopied(false), 2000);
      });
  };

  return (
    <div className="flex w-full flex-col items-center gap-3 rounded-lg border bg-accent/50 p-6 text-center">
      <p className="text-2xl font-bold">
        {won ? '🎉 You got it!' : 'Better luck next time'}
      </p>
      <p className="text-muted-foreground">
        The word was{' '}
        <span className="font-semibold text-foreground">{secret?.word}</span>
        {won
          ? ` — found in ${state.guesses.length} guesses`
          : ` — revealed after ${state.guesses.length - 1} guesses`}
        {state.hintsUsed > 0 &&
          ` with ${state.hintsUsed} hint${state.hintsUsed > 1 ? 's' : ''}`}
        .
      </p>
      <div className="flex gap-2">
        <Button onClick={share} variant="outline">
          {copied ? 'Copied!' : 'Share result'}
        </Button>
        {onNewPuzzle && <Button onClick={onNewPuzzle}>New puzzle</Button>}
      </div>
    </div>
  );
}
