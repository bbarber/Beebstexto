import { describe, it, expect, vi } from 'vitest';
import {
  GameManager,
  bestRank,
  isFinished,
  isWon,
  rankBarPercent,
  rankTier,
} from '@/lib/managers/game-manager';
import {
  fakeGameState,
  fakeGuess,
  fakePuzzle,
  fakePuzzleAccessor,
} from '@/lib/testing/fakes';

describe('GameManager.startDailyGame / startRandomGame', () => {
  it('starts a fresh daily game for the date', async () => {
    const puzzle = fakePuzzle({ id: 'daily:2026-07-09' });
    const getDailyPuzzle = vi.fn().mockResolvedValue(puzzle);
    const manager = new GameManager(fakePuzzleAccessor({ getDailyPuzzle }));

    const state = await manager.startDailyGame('2026-07-09');

    expect(getDailyPuzzle).toHaveBeenCalledWith('2026-07-09');
    expect(state).toEqual({
      puzzle,
      guesses: [],
      lastGuess: null,
      hintsUsed: 0,
      gaveUp: false,
    });
  });

  it('starts a fresh random game for the seed', async () => {
    const getRandomPuzzle = vi
      .fn()
      .mockResolvedValue(fakePuzzle({ id: 'random:42', mode: 'random' }));
    const manager = new GameManager(fakePuzzleAccessor({ getRandomPuzzle }));

    const state = await manager.startRandomGame(42);

    expect(getRandomPuzzle).toHaveBeenCalledWith(42);
    expect(state.puzzle.mode).toBe('random');
    expect(state.guesses).toEqual([]);
  });
});

describe('GameManager.submitGuess', () => {
  const manager = (overrides = {}) =>
    new GameManager(fakePuzzleAccessor(overrides));

  it('normalizes, scores, and appends a valid guess', async () => {
    const scoreGuess = vi
      .fn()
      .mockResolvedValue(fakeGuess({ word: 'ocean', rank: 3 }));

    const outcome = await manager({ scoreGuess }).submitGuess(
      fakeGameState(),
      '  Ocean ',
    );

    expect(scoreGuess).toHaveBeenCalledWith('daily:2026-07-09', 'ocean');
    expect(outcome).toMatchObject({
      ok: true,
      state: {
        guesses: [{ word: 'ocean', rank: 3 }],
        lastGuess: { word: 'ocean', rank: 3 },
      },
    });
  });

  it.each([
    ['', 'Type a word to guess.'],
    ['two words', 'One word at a time.'],
    ['w0rd!', 'Letters only, please.'],
  ])('rejects %j without calling the accessor', async (input, message) => {
    const scoreGuess = vi.fn();

    const outcome = await manager({ scoreGuess }).submitGuess(
      fakeGameState(),
      input,
    );

    expect(outcome).toEqual({ ok: false, message });
    expect(scoreGuess).not.toHaveBeenCalled();
  });

  it('re-pins a duplicate guess instead of adding a row or erroring', async () => {
    const scoreGuess = vi.fn();
    const state = fakeGameState({
      guesses: [fakeGuess({ word: 'tide', rank: 8 })],
    });

    const outcome = await manager({ scoreGuess }).submitGuess(state, 'TIDE');

    expect(outcome).toEqual({
      ok: true,
      state: { ...state, lastGuess: { word: 'tide', rank: 8 } },
    });
    expect(scoreGuess).not.toHaveBeenCalled();
  });

  it('rejects words the backend does not recognize', async () => {
    const scoreGuess = vi.fn().mockResolvedValue(null);

    const outcome = await manager({ scoreGuess }).submitGuess(
      fakeGameState(),
      'zzyzx',
    );

    expect(outcome).toEqual({
      ok: false,
      message: 'I don’t know the word “zzyzx”.',
    });
  });

  it('re-pins the base form when an inflected duplicate is guessed', async () => {
    // "running" resolves server-side to "run", which is already on the board.
    const scoreGuess = vi
      .fn()
      .mockResolvedValue(fakeGuess({ word: 'run', rank: 6 }));
    const state = fakeGameState({
      guesses: [fakeGuess({ word: 'run', rank: 6 })],
    });

    const outcome = await manager({ scoreGuess }).submitGuess(state, 'running');

    expect(outcome).toEqual({
      ok: true,
      state: { ...state, lastGuess: { word: 'run', rank: 6 } },
    });
    if (outcome.ok) expect(outcome.state.guesses).toHaveLength(1);
  });

  it('rejects guesses after the game is finished', async () => {
    const won = fakeGameState({ guesses: [fakeGuess({ rank: 1 })] });

    const outcome = await manager().submitGuess(won, 'anything');

    expect(outcome).toEqual({
      ok: false,
      message: 'This game is already finished.',
    });
  });
});

describe('GameManager.requestHint', () => {
  it('asks the accessor using the best rank so far and appends the hint', async () => {
    const getHint = vi
      .fn()
      .mockResolvedValue(fakeGuess({ word: 'reef', rank: 11 }));
    const state = fakeGameState({
      guesses: [fakeGuess({ word: 'water', rank: 40 })],
    });

    const outcome = await new GameManager(
      fakePuzzleAccessor({ getHint }),
    ).requestHint(state);

    expect(getHint).toHaveBeenCalledWith('daily:2026-07-09', 40);
    expect(outcome).toMatchObject({
      ok: true,
      state: { hintsUsed: 1, lastGuess: { word: 'reef', rank: 11 } },
    });
    if (outcome.ok) expect(outcome.state.guesses).toHaveLength(2);
  });

  it('refuses a hint when the best rank is 2 or better', async () => {
    const state = fakeGameState({
      guesses: [fakeGuess({ word: 'sea', rank: 2 })],
    });

    const outcome = await new GameManager(fakePuzzleAccessor()).requestHint(
      state,
    );

    expect(outcome).toEqual({
      ok: false,
      message: "You're too close for a hint!",
    });
  });

  it('does not duplicate a hint word already guessed', async () => {
    const getHint = vi
      .fn()
      .mockResolvedValue(fakeGuess({ word: 'water', rank: 40 }));
    const state = fakeGameState({
      guesses: [fakeGuess({ word: 'water', rank: 40 })],
    });

    const outcome = await new GameManager(
      fakePuzzleAccessor({ getHint }),
    ).requestHint(state);

    expect(outcome).toMatchObject({ ok: true, state: { hintsUsed: 1 } });
    if (outcome.ok) expect(outcome.state.guesses).toHaveLength(1);
  });
});

describe('GameManager.giveUp', () => {
  it('reveals the secret and marks the game conceded', async () => {
    const state = fakeGameState({ guesses: [fakeGuess({ rank: 500 })] });

    const result = await new GameManager(fakePuzzleAccessor()).giveUp(state);

    expect(result.gaveUp).toBe(true);
    expect(result.guesses).toContainEqual({ word: 'secret', rank: 1 });
    expect(isWon(result)).toBe(false);
    expect(isFinished(result)).toBe(true);
  });
});

describe('GameManager.getClosestWords', () => {
  it('asks the accessor for the puzzle with the default count', async () => {
    const closest = [fakeGuess({ word: 'ocean', rank: 1 })];
    const getClosestWords = vi.fn().mockResolvedValue(closest);

    const result = await new GameManager(
      fakePuzzleAccessor({ getClosestWords }),
    ).getClosestWords(fakeGameState());

    expect(getClosestWords).toHaveBeenCalledWith('daily:2026-07-09', 100);
    expect(result).toBe(closest);
  });

  it('passes an explicit count through', async () => {
    const getClosestWords = vi.fn().mockResolvedValue([]);

    await new GameManager(
      fakePuzzleAccessor({ getClosestWords }),
    ).getClosestWords(fakeGameState(), 25);

    expect(getClosestWords).toHaveBeenCalledWith('daily:2026-07-09', 25);
  });
});

describe('GameManager.buildShareText', () => {
  it('summarizes a win with tier tallies and no words', () => {
    const state = fakeGameState({
      guesses: [
        fakeGuess({ word: 'far', rank: 9000 }),
        fakeGuess({ word: 'warm', rank: 700 }),
        fakeGuess({ word: 'close', rank: 12 }),
        fakeGuess({ word: 'ocean', rank: 1 }),
      ],
      hintsUsed: 1,
    });

    const text = new GameManager(fakePuzzleAccessor()).buildShareText(state);

    expect(text).toBe(
      'Beebstexto #9 — solved in 4 guesses (1 hints)\n🟩 2  🟨 1  🟥 1',
    );
    expect(text).not.toContain('ocean');
  });

  it('summarizes a concession on a random puzzle', () => {
    const state = fakeGameState({
      puzzle: fakePuzzle({ mode: 'random', number: 42 }),
      guesses: [fakeGuess({ rank: 4000 }), fakeGuess({ word: 's', rank: 1 })],
      gaveUp: true,
    });

    const text = new GameManager(fakePuzzleAccessor()).buildShareText(state);

    expect(text).toContain('Beebstexto random #42 — gave up after 1 guesses');
  });
});

describe('game state helpers', () => {
  it('bestRank is null with no guesses and the minimum otherwise', () => {
    expect(bestRank(fakeGameState())).toBeNull();
    expect(
      bestRank(
        fakeGameState({
          guesses: [fakeGuess({ rank: 90 }), fakeGuess({ rank: 7 })],
        }),
      ),
    ).toBe(7);
  });

  it('rankTier buckets ranks into hot/warm/cold', () => {
    expect(rankTier(1)).toBe('hot');
    expect(rankTier(300)).toBe('hot');
    expect(rankTier(301)).toBe('warm');
    expect(rankTier(1500)).toBe('warm');
    expect(rankTier(1501)).toBe('cold');
  });

  it('rankBarPercent is 100 at rank 1 and shrinks with rank', () => {
    expect(rankBarPercent(1, 30_000)).toBe(100);
    const close = rankBarPercent(10, 30_000);
    const far = rankBarPercent(10_000, 30_000);
    expect(close).toBeGreaterThan(far);
    expect(far).toBeGreaterThanOrEqual(1);
  });
});
