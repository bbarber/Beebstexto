import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createClient } from '@/lib/supabase/client';
import { adminClient, createTestUser } from '@/lib/testing/supabase-test';
import { SecretAccessor } from './secret-accessor';

/**
 * Integration tests for {@link SecretAccessor} and the RLS on `public.secrets`.
 *
 * The security property under test: clients (anon or authenticated) can read
 * exactly ONE row — the one where `secret_date = current_date` — and can write
 * nothing. A wrong policy here leaks future answers to anyone with the
 * publishable key, so both directions are asserted: today's row is visible,
 * other days' rows are not, and all writes are rejected.
 *
 * "Today" is whatever the DATABASE thinks it is (the policy uses
 * `current_date`). The local stack's Postgres runs in UTC, so tests derive the
 * same date from the wall clock in UTC rather than the machine's timezone.
 */
describe('SecretAccessor / secrets RLS (integration)', () => {
  const admin = adminClient();
  const createdUserIds: string[] = [];

  const today = new Date().toISOString().slice(0, 10);
  const tomorrow = new Date(Date.now() + 24 * 60 * 60 * 1000)
    .toISOString()
    .slice(0, 10);

  /** The word (if any) that occupied today's slot before the tests ran. */
  let originalTodaysWord: string | null = null;

  async function upsertSecret(word: string, secret_date: string) {
    const { error } = await admin
      .from('secrets')
      .upsert({ word, secret_date }, { onConflict: 'secret_date' });
    if (error) throw error;
  }

  beforeAll(async () => {
    // Fail loudly if the local stack isn't reachable (mirrors the other
    // integration suites) — and capture today's pre-test word so the suite can
    // pin known values and restore them afterwards.
    const { data, error } = await admin
      .from('secrets')
      .select('word')
      .eq('secret_date', today)
      .maybeSingle();
    if (error) {
      throw new Error(
        `Local Supabase stack not reachable or secrets table missing (${error.message}). ` +
          'Start it with `pnpm run db:start` and run via `pnpm run test:integration`.',
      );
    }
    originalTodaysWord = data?.word ?? null;

    // Known fixtures: a word for today and one for tomorrow (tomorrow may fall
    // outside the seeded range once the seed window passes — upsert makes the
    // suite independent of the seed data's dates).
    await upsertSecret('zephyr', today);
    await upsertSecret('bramble', tomorrow);
  });

  afterAll(async () => {
    // Restore today's original word (or remove the row we injected), drop the
    // tomorrow fixture, and delete test users.
    if (originalTodaysWord) {
      await upsertSecret(originalTodaysWord, today);
    } else {
      await admin.from('secrets').delete().eq('secret_date', today);
    }
    await admin.from('secrets').delete().eq('secret_date', tomorrow);

    const results = await Promise.all(
      createdUserIds.map((id) => admin.auth.admin.deleteUser(id)),
    );
    const failures = results.filter((r) => r.error);
    if (failures.length > 0) {
      throw new Error(
        `Failed to clean up ${failures.length} test user(s): ` +
          failures.map((r) => r.error?.message).join('; '),
      );
    }
  });

  it("returns today's secret to an anonymous visitor", async () => {
    // Explicitly sign out so this queries as anon, not a prior test's session.
    await createClient().auth.signOut();

    const secret = await new SecretAccessor().getTodaysSecret();

    expect(secret).toEqual({ word: 'zephyr', secret_date: today });
  });

  it("returns today's secret to a signed-in user", async () => {
    const user = await createTestUser(admin);
    createdUserIds.push(user.id);

    const supabase = createClient();
    const { error } = await supabase.auth.signInWithPassword({
      email: user.email,
      password: user.password,
    });
    if (error) throw error;

    const secret = await new SecretAccessor().getTodaysSecret();
    expect(secret?.word).toBe('zephyr');

    await supabase.auth.signOut();
  });

  it("does not expose other days' rows (RLS)", async () => {
    const supabase = createClient();
    await supabase.auth.signOut();

    // Directly asking for tomorrow's row must come back empty — filtered by
    // RLS, not merely absent (beforeAll guaranteed it exists).
    const tomorrowRow = await supabase
      .from('secrets')
      .select('word')
      .eq('secret_date', tomorrow)
      .maybeSingle();
    expect(tomorrowRow.error).toBeNull();
    expect(tomorrowRow.data).toBeNull();

    // And an unfiltered select of the whole table yields exactly today's row,
    // even though the table demonstrably holds more (the tomorrow fixture).
    const allVisible = await supabase.from('secrets').select('secret_date');
    expect(allVisible.error).toBeNull();
    expect(allVisible.data).toEqual([{ secret_date: today }]);
  });

  it('rejects client writes at the privilege layer', async () => {
    const supabase = createClient();
    await supabase.auth.signOut();

    // No INSERT/UPDATE/DELETE grants for the API roles — rows are managed by
    // migrations only. Each write must be denied before RLS is even evaluated.
    const insert = await supabase
      .from('secrets')
      .insert({ word: 'hacked', secret_date: '2030-01-01' });
    expect(insert.error?.message).toMatch(/permission denied/i);

    const update = await supabase
      .from('secrets')
      .update({ word: 'hacked' })
      .eq('secret_date', today);
    expect(update.error?.message).toMatch(/permission denied/i);

    const del = await supabase
      .from('secrets')
      .delete()
      .eq('secret_date', today);
    expect(del.error?.message).toMatch(/permission denied/i);
  });

  it('returns null when no secret is scheduled for today', async () => {
    // Temporarily vacate today's slot; the accessor must yield null, not throw.
    const { error } = await admin
      .from('secrets')
      .delete()
      .eq('secret_date', today);
    if (error) throw error;

    try {
      const secret = await new SecretAccessor().getTodaysSecret();
      expect(secret).toBeNull();
    } finally {
      await upsertSecret('zephyr', today);
    }
  });
});
