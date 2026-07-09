import { beforeAll, describe, expect, it } from 'vitest';
import { createClient } from '@/lib/supabase/client';
import { adminClient, createTestUser } from '@/lib/testing/supabase-test';

/**
 * Integration tests for the `words` table (schema + RLS posture). There is no
 * accessor yet — game reads will go through server-side code — so this suite
 * tests the migration's behavior directly:
 *
 *   - total lockout for anon AND authenticated (the embedding column is the
 *     puzzle answer key; nobody client-side may read the table at all)
 *   - lemma resolution data: "hotdogs" points at "hotdog"
 *   - the no-chains invariant: a base_word_id always points at a true base
 *   - the CHECK constraint: non-base rows can never carry an embedding
 */
describe('words table (integration)', () => {
  const admin = adminClient();

  beforeAll(async () => {
    const { count, error } = await admin
      .from('words')
      .select('*', { count: 'exact', head: true });
    if (error) {
      throw new Error(
        `Local Supabase stack not reachable or words table missing (${error.message}). ` +
          'Run via `pnpm run test:integration` with the stack up.',
      );
    }
    // Seed sanity: the generated corpus is ~46k rows; a near-empty table
    // means the seed silently failed.
    expect(count).toBeGreaterThan(40_000);
  });

  it('denies anonymous reads at the privilege layer', async () => {
    const supabase = createClient();
    await supabase.auth.signOut(); // guarantee anon, not a prior session

    const { error } = await supabase.from('words').select('word').limit(1);
    expect(error?.message).toMatch(/permission denied/i);
  });

  it('denies authenticated reads at the privilege layer', async () => {
    const user = await createTestUser(admin);
    try {
      const supabase = createClient();
      const { error: signInError } = await supabase.auth.signInWithPassword({
        email: user.email,
        password: user.password,
      });
      if (signInError) throw signInError;

      const { error } = await supabase.from('words').select('word').limit(1);
      expect(error?.message).toMatch(/permission denied/i);

      await supabase.auth.signOut();
    } finally {
      await admin.auth.admin.deleteUser(user.id);
    }
  });

  it('resolves "hotdogs" to base word "hotdog"', async () => {
    // Self-join: embedding via the FK column name follows the pointer to the
    // PARENT row (table-name syntax resolves to the children instead).
    const { data, error } = await admin
      .from('words')
      .select('word, base:base_word_id(word)')
      .eq('word', 'hotdogs')
      .single();
    expect(error).toBeNull();
    // PostgREST types the self-join loosely; normalize before asserting.
    const base = Array.isArray(data!.base) ? data!.base[0] : data!.base;
    expect((base as { word: string }).word).toBe('hotdog');
  });

  it('has no lemma chains (every base_word_id points at a true base)', async () => {
    // Inner-join the base row and keep only violations: bases that are
    // themselves mapped somewhere. The seed generator flattens chains, so
    // this must come back empty.
    const { data, error } = await admin
      .from('words')
      .select('word, base:base_word_id!inner(word, base_word_id)')
      .not('base.base_word_id', 'is', null)
      .limit(5);
    expect(error).toBeNull();
    expect(data).toEqual([]);
  });

  it('rejects an embedding on a non-base word (CHECK constraint)', async () => {
    const embedding = JSON.stringify(new Array(384).fill(0));
    const { error } = await admin
      .from('words')
      .update({ embedding })
      .eq('word', 'hotdogs');
    expect(error?.message).toMatch(/non_base_words_have_no_embedding/i);
  });

  it('accepts an embedding on a base word (and reverts it)', async () => {
    const embedding = JSON.stringify(new Array(384).fill(0.5));
    const { error } = await admin
      .from('words')
      .update({ embedding })
      .eq('word', 'hotdog');
    expect(error).toBeNull();

    const { error: revertError } = await admin
      .from('words')
      .update({ embedding: null })
      .eq('word', 'hotdog');
    expect(revertError).toBeNull();
  });
});
