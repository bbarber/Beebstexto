import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { WordAccessor } from '@/lib/accessors/word-accessor';
import { assertLocalSupabase } from '@/lib/testing/supabase-test';

/**
 * Integration tests for the server-side {@link WordAccessor} against the REAL
 * local stack — this is where the similarity-ranking SQL is proven out
 * (rank 1 = secret, lemma resolution, deterministic seeds, the future-date
 * guard). Runs via `pnpm run test:integration`, which exports the local
 * `SUPABASE_DB_URL` and guards against non-local targets.
 */
describe('word accessor (integration)', () => {
  const dbUrl = process.env.SUPABASE_DB_URL;
  if (!dbUrl) {
    throw new Error(
      'SUPABASE_DB_URL missing — run via `pnpm run test:integration`.',
    );
  }
  assertLocalSupabase(process.env.NEXT_PUBLIC_SUPABASE_URL!);
  const accessor = new WordAccessor(dbUrl);

  let today: string;
  let secret: string;

  beforeAll(async () => {
    const date = await accessor.getDailyPuzzleDate();
    if (!date) {
      throw new Error(
        'No daily puzzle seeded for today — is the puzzles migration applied?',
      );
    }
    today = date;
    secret = (await accessor.getSecret({ mode: 'daily', date: today }))!;
  });

  afterAll(async () => {
    await accessor.end();
  });

  it('counts a large scorable vocabulary', async () => {
    expect(await accessor.countScorableWords()).toBeGreaterThan(30_000);
  });

  it("scores today's secret as rank 1", async () => {
    const scored = await accessor.scoreGuess(
      { mode: 'daily', date: today },
      secret,
    );
    expect(scored).toEqual({ word: secret, rank: 1 });
  });

  it('scores an inflected form as its base word, at the same rank', async () => {
    const ref = { mode: 'daily', date: today } as const;
    // "words" is an inflected row pointing at base "word" in the seed.
    const inflected = await accessor.scoreGuess(ref, 'words');
    const base = await accessor.scoreGuess(ref, 'word');

    expect(inflected?.word).toBe('word');
    expect(inflected).toEqual(base);
  });

  it('returns null for words outside the vocabulary', async () => {
    expect(
      await accessor.scoreGuess({ mode: 'daily', date: today }, 'zzyzxqj'),
    ).toBeNull();
  });

  it('scores deterministically and orders sanely', async () => {
    const ref = { mode: 'daily', date: today } as const;
    const first = await accessor.scoreGuess(ref, 'house');
    const again = await accessor.scoreGuess(ref, 'house');
    expect(first).toEqual(again);
    expect(first!.rank).toBeGreaterThan(1);
    expect(first!.rank).toBeLessThanOrEqual(
      await accessor.countScorableWords(),
    );
  });

  it('getWordAtRank(1) is the secret, and ranks round-trip', async () => {
    const ref = { mode: 'daily', date: today } as const;
    expect(await accessor.getWordAtRank(ref, 1)).toBe(secret);

    // The word served at rank N must score back to rank N.
    const at25 = (await accessor.getWordAtRank(ref, 25))!;
    const scored = await accessor.scoreGuess(ref, at25);
    expect(scored).toEqual({ word: at25, rank: 25 });
  });

  it('getTopWords returns the nearest words, secret first, ranked 1..count', async () => {
    const ref = { mode: 'daily', date: today } as const;

    const top = await accessor.getTopWords(ref, 10);

    expect(top).toHaveLength(10);
    expect(top[0]).toEqual({ word: secret, rank: 1 });
    expect(top.map((entry) => entry.rank)).toEqual([
      1, 2, 3, 4, 5, 6, 7, 8, 9, 10,
    ]);

    // Each served word must score back to its stated rank (spot-check to
    // keep the exact-scan cost down).
    for (const entry of [top[0], top[4]]) {
      expect(await accessor.scoreGuess(ref, entry.word)).toEqual(entry);
    }
  });

  it('refuses daily puzzles from the future (forged ids)', async () => {
    const future = new Date(Date.now() + 2 * 86_400_000)
      .toISOString()
      .slice(0, 10);
    const ref = { mode: 'daily', date: future } as const;

    expect(await accessor.getSecret(ref)).toBeNull();
    expect(await accessor.scoreGuess(ref, 'house')).toBeNull();
    expect(await accessor.getWordAtRank(ref, 1)).toBeNull();
    expect(await accessor.getTopWords(ref, 5)).toEqual([]);
  });

  it('maps random seeds deterministically to distinct secrets', async () => {
    const a1 = await accessor.getSecret({ mode: 'random', seed: 7 });
    const a2 = await accessor.getSecret({ mode: 'random', seed: 7 });
    const b = await accessor.getSecret({ mode: 'random', seed: 8 });

    expect(a1).not.toBeNull();
    expect(a1).toBe(a2);
    expect(b).not.toBe(a1);
  });

  it('never uses a daily secret for a random puzzle', async () => {
    // The candidate pool excludes puzzles-table words; spot-check a few seeds
    // against today's secret (the only daily answer we can know here).
    for (const seed of [1, 2, 3, 4, 5]) {
      const word = await accessor.getSecret({ mode: 'random', seed });
      expect(word).not.toBe(secret);
    }
  });

  it('random puzzles score end-to-end like daily ones', async () => {
    const ref = { mode: 'random', seed: 42 } as const;
    const word = (await accessor.getSecret(ref))!;
    expect(await accessor.scoreGuess(ref, word)).toEqual({ word, rank: 1 });
    expect(await accessor.getWordAtRank(ref, 1)).toBe(word);
  });
});
