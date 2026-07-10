import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { SupabaseClient } from '@supabase/supabase-js';
import { createClient } from '@/lib/supabase/client';
import { adminClient, createTestUser } from '@/lib/testing/supabase-test';
import { UserAccessor } from './user-accessor';

/**
 * Integration tests for {@link UserAccessor} against the REAL local Supabase stack.
 *
 * Unlike unit tests (which would just assert a mocked client), these exercise the
 * things that actually carry risk in an accessor: the real query, the real schema,
 * the signup trigger, and — most importantly — the RLS policies on `userprofiles`.
 *
 * Note the RLS mechanics: `getProfile` goes through the anon/publishable client,
 * so `auth.uid()` must be populated for the SELECT policy to match. We sign a user
 * in first; the browser client stores that session in `document.cookie` (jsdom),
 * and the accessor's own client reads the same cookie. With no session, RLS filters
 * every row and `getProfile` returns null.
 */
describe('UserAccessor (integration)', () => {
  const admin = adminClient();
  const createdUserIds: string[] = [];

  async function makeUser(meta?: { first_name?: string; last_name?: string }) {
    const user = await createTestUser(admin, meta);
    createdUserIds.push(user.id);
    return user;
  }

  async function signIn(
    supabase: SupabaseClient,
    email: string,
    password: string,
  ) {
    const { error } = await supabase.auth.signInWithPassword({
      email,
      password,
    });
    if (error) throw error;
  }

  beforeAll(async () => {
    // Fail loudly and early with a clear message if the local stack isn't
    // reachable, rather than letting every test fail with an opaque network error.
    // (adminClient() already guards the URL is local.) We ping the auth admin API
    // because it doesn't depend on any table's grants.
    const { error } = await admin.auth.admin.listUsers({ page: 1, perPage: 1 });
    if (error) {
      throw new Error(
        `Local Supabase stack not reachable (${error.message}). ` +
          'Start it with `pnpm run db:start` and run via `pnpm run test:integration`.',
      );
    }
  });

  afterAll(async () => {
    // Clean up so repeated local runs don't accumulate users. Surface failures
    // rather than swallowing them: deleteUser resolves with an { error } object
    // instead of rejecting, so Promise.all alone would hide a failed cleanup.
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

  it('returns the trigger-computed profile for the signed-in user', async () => {
    const user = await makeUser({ first_name: 'John', last_name: 'Smith' });

    const supabase = createClient();
    await signIn(supabase, user.email, user.password);

    const profile = await new UserAccessor().getProfile(user.id);

    // Nickname is computed by the handle_new_user trigger: first initial + last name.
    // can_chat defaults to false — chat access is admin-granted.
    expect(profile).toEqual({
      id: user.id,
      nickname: 'jsmith',
      can_chat: false,
    });
  });

  it('does not leak another user’s profile (RLS)', async () => {
    const alice = await makeUser({ first_name: 'Alice', last_name: 'Adams' });
    const bob = await makeUser({ first_name: 'Bob', last_name: 'Baker' });

    const supabase = createClient();
    await signIn(supabase, alice.email, alice.password);

    // Alice is signed in; asking for Bob's profile must return null — the SELECT
    // policy (`auth.uid() = id`) filters it out. This is the test that actually
    // guards the RLS policy in the migration.
    const bobsProfile = await new UserAccessor().getProfile(bob.id);
    expect(bobsProfile).toBeNull();

    // Sanity: she can still read her own.
    const ownProfile = await new UserAccessor().getProfile(alice.id);
    expect(ownProfile?.id).toBe(alice.id);
  });

  it('enforces the nickname length CHECK constraint on update', async () => {
    const user = await makeUser({ first_name: 'Dana', last_name: 'Diaz' });

    const supabase = createClient();
    await signIn(supabase, user.email, user.password);

    // A 50-char nickname is at the limit and must succeed (own-row update policy).
    const atLimit = 'x'.repeat(50);
    const ok = await supabase
      .from('userprofiles')
      .update({ nickname: atLimit })
      .eq('id', user.id);
    expect(ok.error).toBeNull();

    // 51 chars violates the CHECK constraint and must be rejected by the DB.
    const overLimit = 'x'.repeat(51);
    const rejected = await supabase
      .from('userprofiles')
      .update({ nickname: overLimit })
      .eq('id', user.id);
    expect(rejected.error).not.toBeNull();
  });

  it('does not let an authenticated user insert a profile row directly', async () => {
    const user = await makeUser({ first_name: 'Erin', last_name: 'Evans' });

    const supabase = createClient();
    await signIn(supabase, user.email, user.password);

    // Profiles are created only by the handle_new_user trigger (security definer).
    // `authenticated` has no INSERT grant and there is no INSERT policy, so a
    // direct insert must be rejected — both for an arbitrary id and for the
    // user's own id (an attacker can't pre-seed or overwrite via insert).
    const otherId = '00000000-0000-0000-0000-000000000000';
    const insertOther = await supabase
      .from('userprofiles')
      .insert({ id: otherId, nickname: 'hacked' });
    // Denied at the privilege layer (no INSERT grant) — before RLS is evaluated.
    expect(insertOther.error?.message).toMatch(/permission denied/i);

    const insertSelf = await supabase
      .from('userprofiles')
      .insert({ id: user.id, nickname: 'selfhack' });
    expect(insertSelf.error?.message).toMatch(/permission denied/i);
  });

  it('rejects an unauthenticated read (anon has no table privilege)', async () => {
    const user = await makeUser({ first_name: 'Carol', last_name: 'Clark' });

    // The @supabase/ssr browser client shares its session across this jsdom
    // context, so explicitly sign out to guarantee we query as anon (not with a
    // prior test's session).
    await createClient().auth.signOut();

    // anon is not granted on this user-private table, so the request is denied at
    // the privilege layer (before RLS) — a stronger, fail-loud posture than
    // silently returning null. The accessor surfaces that as a thrown error.
    await expect(new UserAccessor().getProfile(user.id)).rejects.toThrow(
      /permission denied/i,
    );
  });
});
