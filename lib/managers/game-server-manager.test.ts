import { describe, it, expect, vi } from 'vitest';
import { GameServerManager } from '@/lib/managers/game-server-manager';
import { fakeGuess, fakeWordAccessor } from '@/lib/testing/fakes';
import { HINT_STARTER_RANK } from '@/lib/utilities/game-rules-utility';

const manager = (overrides = {}) =>
  new GameServerManager(fakeWordAccessor(overrides));

describe('GameServerManager.start', () => {
  it("answers daily with the database's date, numbered from the epoch", async () => {
    const outcome = await manager({
      getDailyPuzzleDate: vi.fn().mockResolvedValue('2026-07-10'),
    }).start('daily');

    expect(outcome).toEqual({
      kind: 'ok',
      body: {
        puzzleId: 'daily:2026-07-10',
        mode: 'daily',
        number: 2,
        totalWords: 34_631,
      },
    });
  });

  it('is not-found when no daily puzzle is seeded', async () => {
    const outcome = await manager({
      getDailyPuzzleDate: vi.fn().mockResolvedValue(null),
    }).start('daily');

    expect(outcome).toMatchObject({ kind: 'not-found' });
  });

  it('answers random with the seed as id and number', async () => {
    const outcome = await manager().start('random', 483);

    expect(outcome).toMatchObject({
      kind: 'ok',
      body: { puzzleId: 'random:483', mode: 'random', number: 483 },
    });
  });

  it('rejects random without a seed', async () => {
    const outcome = await manager().start('random');

    expect(outcome).toMatchObject({ kind: 'bad-request' });
  });
});

describe('GameServerManager.guess', () => {
  it('scores a recognized word', async () => {
    const scoreGuess = vi
      .fn()
      .mockResolvedValue(fakeGuess({ word: 'run', rank: 6 }));

    const outcome = await manager({ scoreGuess }).guess(
      'daily:2026-07-09',
      'running',
    );

    expect(scoreGuess).toHaveBeenCalledWith(
      { mode: 'daily', date: '2026-07-09' },
      'running',
    );
    expect(outcome).toEqual({
      kind: 'ok',
      body: { recognized: true, guess: { word: 'run', rank: 6 } },
    });
  });

  it('reports unrecognized words when the puzzle exists', async () => {
    const outcome = await manager({
      scoreGuess: vi.fn().mockResolvedValue(null),
      getSecret: vi.fn().mockResolvedValue('lemon'),
    }).guess('daily:2026-07-09', 'zzyzx');

    expect(outcome).toEqual({ kind: 'ok', body: { recognized: false } });
  });

  it('is not-found when the puzzle does not exist (e.g. forged future date)', async () => {
    const outcome = await manager({
      scoreGuess: vi.fn().mockResolvedValue(null),
      getSecret: vi.fn().mockResolvedValue(null),
    }).guess('daily:2099-01-01', 'lemon');

    expect(outcome).toMatchObject({ kind: 'not-found' });
  });

  it('rejects malformed puzzle ids without touching the accessor', async () => {
    const scoreGuess = vi.fn();

    const outcome = await manager({ scoreGuess }).guess('bogus', 'lemon');

    expect(outcome).toMatchObject({ kind: 'bad-request' });
    expect(scoreGuess).not.toHaveBeenCalled();
  });
});

describe('GameServerManager.hint', () => {
  it('serves the word at the computed hint rank', async () => {
    const getWordAtRank = vi.fn().mockResolvedValue('citrus');

    const outcome = await manager({ getWordAtRank }).hint('random:483', 28);

    expect(getWordAtRank).toHaveBeenCalledWith(
      { mode: 'random', seed: 483 },
      14,
    );
    expect(outcome).toEqual({
      kind: 'ok',
      body: { hint: { word: 'citrus', rank: 14 } },
    });
  });

  it('uses the starter rank before any guess', async () => {
    const getWordAtRank = vi.fn().mockResolvedValue('citrus');

    await manager({ getWordAtRank }).hint('random:483', null);

    expect(getWordAtRank).toHaveBeenCalledWith(
      { mode: 'random', seed: 483 },
      HINT_STARTER_RANK,
    );
  });
});

describe('GameServerManager.reveal', () => {
  it('returns the secret at rank 1', async () => {
    const outcome = await manager().reveal('daily:2026-07-09');

    expect(outcome).toEqual({
      kind: 'ok',
      body: { secret: { word: 'lemon', rank: 1 } },
    });
  });

  it('is not-found for a nonexistent puzzle', async () => {
    const outcome = await manager({
      getSecret: vi.fn().mockResolvedValue(null),
    }).reveal('daily:2099-01-01');

    expect(outcome).toMatchObject({ kind: 'not-found' });
  });
});
