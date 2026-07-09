import { describe, it, expect } from 'vitest';
import {
  HINT_STARTER_RANK,
  dailyPuzzleNumber,
  hintTargetRank,
  parsePuzzleId,
} from '@/lib/utilities/game-rules-utility';

describe('parsePuzzleId', () => {
  it('decomposes daily and random ids', () => {
    expect(parsePuzzleId('daily:2026-07-09')).toEqual({
      mode: 'daily',
      date: '2026-07-09',
    });
    expect(parsePuzzleId('random:483')).toEqual({ mode: 'random', seed: 483 });
  });

  it('rejects malformed ids', () => {
    expect(parsePuzzleId('daily:tomorrow')).toBeNull();
    expect(parsePuzzleId('daily:2026-13-99')).toBeNull();
    expect(parsePuzzleId('random:-1')).toBeNull();
    expect(parsePuzzleId('random:1e9')).toBeNull();
    expect(parsePuzzleId('weekly:2026-07-09')).toBeNull();
    expect(parsePuzzleId('')).toBeNull();
  });
});

describe('dailyPuzzleNumber', () => {
  it('numbers from the seeded epoch', () => {
    expect(dailyPuzzleNumber('2026-07-09')).toBe(1);
    expect(dailyPuzzleNumber('2026-07-10')).toBe(2);
    expect(dailyPuzzleNumber('2027-07-08')).toBe(365);
  });
});

describe('hintTargetRank', () => {
  it('starts at the starter rank with no progress', () => {
    expect(hintTargetRank(null)).toBe(HINT_STARTER_RANK);
  });

  it('halves the best rank but never beats the starter', () => {
    expect(hintTargetRank(100)).toBe(50);
    expect(hintTargetRank(10_000)).toBe(HINT_STARTER_RANK);
  });

  it('never reaches rank 1', () => {
    expect(hintTargetRank(3)).toBe(2);
    expect(hintTargetRank(2)).toBe(2);
  });
});
