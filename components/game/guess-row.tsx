import { cn } from '@/lib/utils';
import { rankBarPercent, rankTier } from '@/lib/managers/game-manager';
import type { GuessResult } from '@/lib/accessors/puzzle-accessor';

const TIER_BAR_CLASS = {
  hot: 'bg-green-500/30 dark:bg-green-500/40',
  warm: 'bg-yellow-500/30 dark:bg-yellow-500/40',
  cold: 'bg-red-500/25 dark:bg-red-500/35',
} as const;

/**
 * One scored guess: the word and its rank over a proximity bar whose width
 * and color say how close the guess is (rank 1 fills the row in green).
 */
export function GuessRow({
  guess,
  totalWords,
  highlighted = false,
}: {
  guess: GuessResult;
  totalWords: number;
  highlighted?: boolean;
}) {
  const percent = rankBarPercent(guess.rank, totalWords);

  return (
    <div
      className={cn(
        'relative overflow-hidden rounded-md border px-3 py-2',
        highlighted ? 'border-foreground/40' : 'border-transparent',
      )}
    >
      <div
        aria-hidden
        className={cn(
          'absolute inset-y-0 left-0 rounded-md',
          TIER_BAR_CLASS[rankTier(guess.rank)],
        )}
        style={{ width: `${percent}%` }}
      />
      <div className="relative flex items-baseline justify-between gap-2">
        <span className="font-medium">{guess.word}</span>
        <span className="text-sm tabular-nums text-muted-foreground">
          {guess.rank}
        </span>
      </div>
    </div>
  );
}
