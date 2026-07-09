import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createClient } from '@/lib/supabase/client';
import { adminClient } from '@/lib/testing/supabase-test';
import { revealSecretResponseSchema } from '@/supabase/functions/_shared/reveal-secret-dto';

/**
 * Black-box tests for the `reveal-secret` edge function over HTTP.
 *
 * What carries risk here: the JWT gate (verify_jwt), the wire contract (the
 * shared DTO parse IS the contract test), and that the function's DB access
 * runs under the CALLER's RLS — it must return today's row and nothing else,
 * even though the table holds other dates.
 */
describe('reveal-secret edge function (integration)', () => {
  const admin = adminClient();

  const today = new Date().toISOString().slice(0, 10);
  const tomorrow = new Date(Date.now() + 24 * 60 * 60 * 1000)
    .toISOString()
    .slice(0, 10);

  let originalTodaysWord: string | null = null;

  async function upsertSecret(word: string, secret_date: string) {
    const { error } = await admin
      .from('secrets')
      .upsert({ word, secret_date }, { onConflict: 'secret_date' });
    if (error) throw error;
  }

  beforeAll(async () => {
    const { data, error } = await admin
      .from('secrets')
      .select('word')
      .eq('secret_date', today)
      .maybeSingle();
    if (error) {
      throw new Error(
        `Local Supabase stack not reachable (${error.message}). ` +
          'Run via `pnpm run test:integration` with the stack up.',
      );
    }
    originalTodaysWord = data?.word ?? null;
    await upsertSecret('glacier', today);
    await upsertSecret('bramble', tomorrow);
  });

  afterAll(async () => {
    if (originalTodaysWord) {
      await upsertSecret(originalTodaysWord, today);
    } else {
      await admin.from('secrets').delete().eq('secret_date', today);
    }
    await admin.from('secrets').delete().eq('secret_date', tomorrow);
  });

  it('rejects a call with no JWT at all with 401 (verify_jwt)', async () => {
    // Bypass supabase-js (which always attaches the publishable key) to prove
    // the gateway's JWT check: a bare request must be rejected.
    const res = await fetch(
      `${process.env.NEXT_PUBLIC_SUPABASE_URL}/functions/v1/reveal-secret`,
      { method: 'POST' },
    );
    expect(res.status).toBe(401);
  });

  it("returns today's secret to an anonymous caller (and only today's)", async () => {
    const supabase = createClient();
    await supabase.auth.signOut(); // guarantee anon, not a prior session

    const { data, error } = await supabase.functions.invoke('reveal-secret');
    expect(error).toBeNull();

    // The shared-DTO parse is the wire-contract test.
    const parsed = revealSecretResponseSchema.parse(data);
    expect(parsed).toEqual({ word: 'glacier', secretDate: today });
  });

  it('returns nulls when nothing is scheduled for today', async () => {
    const { error: delError } = await admin
      .from('secrets')
      .delete()
      .eq('secret_date', today);
    if (delError) throw delError;

    try {
      const supabase = createClient();
      const { data, error } = await supabase.functions.invoke('reveal-secret');
      expect(error).toBeNull();
      expect(revealSecretResponseSchema.parse(data)).toEqual({
        word: null,
        secretDate: null,
      });
    } finally {
      await upsertSecret('glacier', today);
    }
  });
});
