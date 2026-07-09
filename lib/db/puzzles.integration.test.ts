import { beforeAll, describe, expect, it } from 'vitest';
import { createClient } from '@/lib/supabase/client';
import { adminClient, createTestUser } from '@/lib/testing/supabase-test';

/**
 * Integration tests for the `puzzles` table (schema + RLS posture + seed
 * invariants). Like `words`, there is no accessor — the secret word is the
 * answer key, so the table is fully locked away from clients.
 */
describe('puzzles table (integration)', () => {
  const admin = adminClient();

  beforeAll(async () => {
    const { error } = await admin
      .from('puzzles')
      .select('*', { count: 'exact', head: true });
    if (error) {
      throw new Error(
        `Local Supabase stack not reachable or puzzles table missing (${error.message}). ` +
          'Run via `pnpm run test:integration` with the stack up.',
      );
    }
  });

  it('denies anonymous reads at the privilege layer', async () => {
    const supabase = createClient();
    await supabase.auth.signOut();

    const { error } = await supabase.from('puzzles').select('id').limit(1);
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

      const { error } = await supabase.from('puzzles').select('id').limit(1);
      expect(error?.message).toMatch(/permission denied/i);

      await supabase.auth.signOut();
    } finally {
      await admin.auth.admin.deleteUser(user.id);
    }
  });

  it('seeds a contiguous 365-day window of unique dates', async () => {
    const { count } = await admin
      .from('puzzles')
      .select('*', { count: 'exact', head: true });
    expect(count).toBe(365);

    // puzzle_date is UNIQUE, so span == count - 1 days proves contiguity.
    const { data: first } = await admin
      .from('puzzles')
      .select('puzzle_date')
      .order('puzzle_date', { ascending: true })
      .limit(1)
      .single();
    const { data: last } = await admin
      .from('puzzles')
      .select('puzzle_date')
      .order('puzzle_date', { ascending: false })
      .limit(1)
      .single();
    const spanDays =
      (Date.parse(last!.puzzle_date) - Date.parse(first!.puzzle_date)) /
      86_400_000;
    expect(spanDays).toBe(364);
  });

  it("has a puzzle for today (the game's core assumption)", async () => {
    // NOTE: the seeded window ends 2027-07-08 — when this starts failing,
    // that's the reminder to generate the next year of puzzles.
    const today = new Date().toISOString().slice(0, 10);
    const { data, error } = await admin
      .from('puzzles')
      .select('id')
      .eq('puzzle_date', today)
      .maybeSingle();
    expect(error).toBeNull();
    expect(data).not.toBeNull();
  });

  it('every secret is an embedded base word', async () => {
    // Join the secret and keep only violations: inflected forms (base_word_id
    // set) or words without a vector. Both must come back empty.
    const nonBase = await admin
      .from('puzzles')
      .select('puzzle_date, word:word_id!inner(base_word_id)')
      .not('word.base_word_id', 'is', null)
      .limit(5);
    expect(nonBase.error).toBeNull();
    expect(nonBase.data).toEqual([]);

    const unembedded = await admin
      .from('puzzles')
      .select('puzzle_date, word:word_id!inner(embedding)')
      .is('word.embedding', null)
      .limit(5);
    expect(unembedded.error).toBeNull();
    expect(unembedded.data).toEqual([]);
  });
});
