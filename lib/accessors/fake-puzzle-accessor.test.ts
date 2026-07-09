import { describe, it, expect } from 'vitest';
import { FakePuzzleAccessor } from '@/lib/accessors/fake-puzzle-accessor';
import { CURATED_PUZZLES } from '@/lib/accessors/puzzle-data';

// The fake accessor carries real logic (date→puzzle mapping, hash ranks,
// hint selection), so unlike thin Supabase accessors it earns unit tests.
const accessor = new FakePuzzleAccessor();

describe('curated puzzle data', () => {
  it('has no duplicate words within any puzzle', () => {
    for (const puzzle of CURATED_PUZZLES) {
      const unique = new Set(puzzle.ranked);
      expect(unique.size, `duplicates in "${puzzle.key}"`).toBe(
        puzzle.ranked.length,
      );
    }
  });

  it('opens every list with its own key as the secret', () => {
    for (const puzzle of CURATED_PUZZLES) {
      expect(puzzle.ranked[0]).toBe(puzzle.key);
    }
  });
});

describe('FakePuzzleAccessor puzzles', () => {
  it('numbers daily puzzles from the epoch and keys them by date', async () => {
    const puzzle = await accessor.getDailyPuzzle('2026-07-09');

    expect(puzzle).toMatchObject({
      id: 'daily:2026-07-09',
      mode: 'daily',
      number: 9,
    });
  });

  it('gives consecutive dates different secrets', async () => {
    const day1 = await accessor.getDailyPuzzle('2026-07-01');
    const day2 = await accessor.getDailyPuzzle('2026-07-02');

    const secret1 = await accessor.revealSecret(day1.id);
    const secret2 = await accessor.revealSecret(day2.id);

    expect(secret1.word).not.toBe(secret2.word);
  });

  it('keys random puzzles by seed', async () => {
    const puzzle = await accessor.getRandomPuzzle(42);

    expect(puzzle).toMatchObject({
      id: 'random:42',
      mode: 'random',
      number: 42,
    });
  });
});

describe('FakePuzzleAccessor.scoreGuess', () => {
  it('scores the secret as rank 1 and curated words by list position', async () => {
    const puzzle = await accessor.getRandomPuzzle(0);
    const { ranked } = CURATED_PUZZLES[0];

    expect(await accessor.scoreGuess(puzzle.id, ranked[0])).toEqual({
      word: ranked[0],
      rank: 1,
    });
    expect(await accessor.scoreGuess(puzzle.id, ranked[4])).toEqual({
      word: ranked[4],
      rank: 5,
    });
  });

  it('gives off-list words a stable rank beyond the curated list', async () => {
    const puzzle = await accessor.getRandomPuzzle(0);

    const first = await accessor.scoreGuess(puzzle.id, 'zeppelin');
    const again = await accessor.scoreGuess(puzzle.id, 'zeppelin');

    expect(first!.rank).toBeGreaterThan(CURATED_PUZZLES[0].ranked.length);
    expect(first!.rank).toBeLessThanOrEqual(30_000);
    expect(again).toEqual(first);
  });

  it('ranks the same off-list word differently across puzzles', async () => {
    const a = await accessor.scoreGuess('random:0', 'zeppelin');
    const b = await accessor.scoreGuess('random:1', 'zeppelin');

    expect(a!.rank).not.toBe(b!.rank);
  });
});

describe('FakePuzzleAccessor.getHint', () => {
  it('starts mid-list when the player has no close guess', async () => {
    const puzzle = await accessor.getRandomPuzzle(0);
    const listLength = CURATED_PUZZLES[0].ranked.length;

    const hint = await accessor.getHint(puzzle.id, null);

    expect(hint.rank).toBe(Math.ceil(listLength / 2));
    expect(hint.word).toBe(CURATED_PUZZLES[0].ranked[hint.rank - 1]);
  });

  it('halves the best rank but never reveals the secret', async () => {
    const puzzle = await accessor.getRandomPuzzle(0);

    expect((await accessor.getHint(puzzle.id, 20)).rank).toBe(10);
    expect((await accessor.getHint(puzzle.id, 3)).rank).toBe(2);
  });
});

describe('FakePuzzleAccessor.getClosestWords', () => {
  it('returns the curated list head with 1-based ranks, secret first', async () => {
    const puzzle = await accessor.getRandomPuzzle(0);
    const { ranked } = CURATED_PUZZLES[0];

    const closest = await accessor.getClosestWords(puzzle.id, 5);

    expect(closest).toEqual([
      { word: ranked[0], rank: 1 },
      { word: ranked[1], rank: 2 },
      { word: ranked[2], rank: 3 },
      { word: ranked[3], rank: 4 },
      { word: ranked[4], rank: 5 },
    ]);
  });

  it('caps the count at the curated list length', async () => {
    const puzzle = await accessor.getRandomPuzzle(0);
    const { ranked } = CURATED_PUZZLES[0];

    const closest = await accessor.getClosestWords(puzzle.id, 10_000);

    expect(closest).toHaveLength(ranked.length);
    expect(closest[closest.length - 1]).toEqual({
      word: ranked[ranked.length - 1],
      rank: ranked.length,
    });
  });
});
