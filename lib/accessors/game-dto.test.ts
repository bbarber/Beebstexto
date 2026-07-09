import { describe, it, expect } from 'vitest';
import {
  gameClosestResponseSchema,
  gameGuessResponseSchema,
  gameHintResponseSchema,
  gameRequestSchema,
  gameRevealResponseSchema,
  gameStartResponseSchema,
} from '@/lib/accessors/game-dto';

describe('game-dto request schema', () => {
  it('accepts every action shape', () => {
    expect(gameRequestSchema.parse({ action: 'start', mode: 'daily' })).toEqual(
      { action: 'start', mode: 'daily' },
    );
    expect(
      gameRequestSchema.parse({ action: 'start', mode: 'random', seed: 483 }),
    ).toEqual({ action: 'start', mode: 'random', seed: 483 });
    expect(
      gameRequestSchema.parse({
        action: 'guess',
        puzzleId: 'daily:2026-07-09',
        word: 'lemon',
      }).action,
    ).toBe('guess');
    expect(
      gameRequestSchema.parse({
        action: 'hint',
        puzzleId: 'daily:2026-07-09',
        bestRank: null,
      }).action,
    ).toBe('hint');
    expect(
      gameRequestSchema.parse({
        action: 'reveal',
        puzzleId: 'random:483',
      }).action,
    ).toBe('reveal');
    expect(
      gameRequestSchema.parse({
        action: 'closest',
        puzzleId: 'daily:2026-07-09',
        count: 100,
      }).action,
    ).toBe('closest');
    // `count` is optional — the server defaults it.
    expect(
      gameRequestSchema.parse({ action: 'closest', puzzleId: 'random:483' }),
    ).toEqual({ action: 'closest', puzzleId: 'random:483' });
  });

  it('rejects unknown actions and malformed fields', () => {
    expect(() => gameRequestSchema.parse({ action: 'cheat' })).toThrow();
    expect(() =>
      gameRequestSchema.parse({ action: 'guess', puzzleId: '', word: 'a' }),
    ).toThrow();
    expect(() =>
      gameRequestSchema.parse({ action: 'hint', puzzleId: 'x', bestRank: 0 }),
    ).toThrow();
    expect(() =>
      gameRequestSchema.parse({ action: 'closest', puzzleId: 'x', count: 0 }),
    ).toThrow();
    expect(() =>
      gameRequestSchema.parse({ action: 'closest', puzzleId: 'x', count: 501 }),
    ).toThrow();
  });
});

describe('game-dto response schemas', () => {
  it('round-trips a start response', () => {
    const response = {
      puzzleId: 'daily:2026-07-09',
      mode: 'daily',
      number: 1,
      totalWords: 34_631,
    };
    expect(gameStartResponseSchema.parse(response)).toEqual(response);
  });

  it('distinguishes recognized from unrecognized guesses', () => {
    expect(
      gameGuessResponseSchema.parse({
        recognized: true,
        guess: { word: 'run', rank: 6 },
      }),
    ).toEqual({ recognized: true, guess: { word: 'run', rank: 6 } });

    expect(gameGuessResponseSchema.parse({ recognized: false })).toEqual({
      recognized: false,
    });

    // A recognized guess must carry its score.
    expect(() => gameGuessResponseSchema.parse({ recognized: true })).toThrow();
  });

  it('parses hint and reveal payloads', () => {
    expect(
      gameHintResponseSchema.parse({ hint: { word: 'citrus', rank: 14 } }).hint
        .rank,
    ).toBe(14);
    expect(
      gameRevealResponseSchema.parse({ secret: { word: 'lemon', rank: 1 } })
        .secret.word,
    ).toBe('lemon');
  });

  it('parses a closest payload as an ordered list of scored words', () => {
    const response = {
      closest: [
        { word: 'lemon', rank: 1 },
        { word: 'lime', rank: 2 },
      ],
    };
    expect(gameClosestResponseSchema.parse(response)).toEqual(response);
    expect(gameClosestResponseSchema.parse({ closest: [] }).closest).toEqual(
      [],
    );
    expect(() =>
      gameClosestResponseSchema.parse({ closest: [{ word: '', rank: 1 }] }),
    ).toThrow();
  });
});
