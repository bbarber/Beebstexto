import { describe, it, expect, beforeEach } from 'vitest';
import { GameStorageUtility } from '@/lib/utilities/game-storage-utility';
import { fakeGameState, fakeGuess } from '@/lib/testing/fakes';

describe('GameStorageUtility', () => {
  beforeEach(() => {
    window.localStorage.clear();
  });

  it('round-trips a saved game keyed by puzzle id', () => {
    const utility = new GameStorageUtility(window.localStorage);
    const state = fakeGameState({
      guesses: [fakeGuess({ word: 'tide', rank: 8 })],
      lastGuess: fakeGuess({ word: 'tide', rank: 8 }),
      hintsUsed: 2,
      gaveUp: false,
    });

    utility.save(state);

    expect(utility.load(state.puzzle.id)).toEqual({
      guesses: [{ word: 'tide', rank: 8 }],
      lastGuess: { word: 'tide', rank: 8 },
      hintsUsed: 2,
      gaveUp: false,
    });
  });

  it('returns null for a puzzle never saved', () => {
    const utility = new GameStorageUtility(window.localStorage);

    expect(utility.load('daily:1999-01-01')).toBeNull();
  });

  it('returns null for corrupt or foreign-shaped payloads', () => {
    const utility = new GameStorageUtility(window.localStorage);
    window.localStorage.setItem(
      'beebstexto:game:daily:2026-07-09',
      '{not json',
    );
    expect(utility.load('daily:2026-07-09')).toBeNull();

    window.localStorage.setItem(
      'beebstexto:game:daily:2026-07-09',
      JSON.stringify({ guesses: 'nope' }),
    );
    expect(utility.load('daily:2026-07-09')).toBeNull();
  });

  it('is a no-op without storage (SSR)', () => {
    const utility = new GameStorageUtility(null);

    utility.save(fakeGameState());

    expect(utility.load(fakeGameState().puzzle.id)).toBeNull();
  });
});
