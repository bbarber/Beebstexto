import { CURATED_PUZZLES } from '@/lib/accessors/puzzle-data';
import type {
  GuessResult,
  IPuzzleAccessor,
  Puzzle,
} from '@/lib/accessors/puzzle-accessor';

/** Daily puzzle #1 was this date; the number climbs one per day. */
const DAILY_EPOCH_MS = Date.UTC(2026, 6, 1); // 2026-07-01
const MS_PER_DAY = 86_400_000;

/** Worst rank the fake hands out for words missing from a curated list. */
const OFF_LIST_MAX_RANK = 30_000;

/**
 * Fake accessor backed by the curated puzzles in `puzzle-data.ts` — the
 * `NEXT_PUBLIC_GAME_BACKEND=fake` stand-in while the `game` edge function is
 * built. Words on a puzzle's hand-ranked list get their curated rank;
 * anything else gets a deterministic hash-derived rank (never null: unlike
 * the real vocabulary, the fake recognizes everything).
 */
export class FakePuzzleAccessor implements IPuzzleAccessor {
  async getDailyPuzzle(dateIso: string): Promise<Puzzle> {
    const dayNumber = Math.floor(
      (Date.parse(`${dateIso}T00:00:00Z`) - DAILY_EPOCH_MS) / MS_PER_DAY,
    );
    return {
      id: `daily:${dateIso}`,
      mode: 'daily',
      number: dayNumber + 1,
      totalWords: OFF_LIST_MAX_RANK,
    };
  }

  async getRandomPuzzle(seed: number): Promise<Puzzle> {
    return {
      id: `random:${seed}`,
      mode: 'random',
      number: seed,
      totalWords: OFF_LIST_MAX_RANK,
    };
  }

  async scoreGuess(
    puzzleId: string,
    word: string,
  ): Promise<GuessResult | null> {
    const { ranked, key } = resolveCurated(puzzleId);
    const index = ranked.indexOf(word);
    if (index !== -1) return { word, rank: index + 1 };

    const span = OFF_LIST_MAX_RANK - ranked.length;
    const rank = ranked.length + 1 + (fnv1a(`${key}:${word}`) % span);
    return { word, rank };
  }

  async getHint(
    puzzleId: string,
    bestRank: number | null,
  ): Promise<GuessResult> {
    const { ranked } = resolveCurated(puzzleId);
    const target =
      bestRank === null || bestRank > ranked.length
        ? Math.ceil(ranked.length / 2)
        : Math.max(2, Math.floor(bestRank / 2));
    return { word: ranked[target - 1], rank: target };
  }

  async revealSecret(puzzleId: string): Promise<GuessResult> {
    const { ranked } = resolveCurated(puzzleId);
    return { word: ranked[0], rank: 1 };
  }

  async getClosestWords(
    puzzleId: string,
    count: number,
  ): Promise<GuessResult[]> {
    const { ranked } = resolveCurated(puzzleId);
    return ranked
      .slice(0, Math.min(count, ranked.length))
      .map((word, index) => ({ word, rank: index + 1 }));
  }
}

/** Map a puzzle id back to its curated word list. */
function resolveCurated(puzzleId: string) {
  const [mode, value] = puzzleId.split(':');
  const index =
    mode === 'daily'
      ? Math.floor(
          (Date.parse(`${value}T00:00:00Z`) - DAILY_EPOCH_MS) / MS_PER_DAY,
        )
      : Number(value);
  return CURATED_PUZZLES[modulo(index, CURATED_PUZZLES.length)];
}

/** `%` that stays non-negative for negative inputs. */
function modulo(n: number, m: number): number {
  return ((n % m) + m) % m;
}

/** FNV-1a 32-bit hash — stable ranks for off-list words. */
function fnv1a(input: string): number {
  let hash = 0x811c9dc5;
  for (let i = 0; i < input.length; i++) {
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return hash >>> 0;
}
