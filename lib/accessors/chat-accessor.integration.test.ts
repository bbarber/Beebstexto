import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { SupabaseClient } from '@supabase/supabase-js';
import postgres from 'postgres';
import { createClient } from '@/lib/supabase/client';
import { adminClient, createTestUser } from '@/lib/testing/supabase-test';
import { ChatAccessor } from './chat-accessor';

/**
 * Integration tests for {@link ChatAccessor} and the chat migration against the
 * REAL local Supabase stack. The behavior that carries the risk here is the
 * `can_chat` gate: RLS on `chat_messages` in both directions (read AND write),
 * the column-level grant that stops users flagging themselves, the nickname
 * snapshot trigger, and the realtime fan-out.
 */
describe('ChatAccessor (integration)', () => {
  const admin = adminClient();
  const createdUserIds: string[] = [];

  async function makeUser(meta?: { first_name?: string; last_name?: string }) {
    const user = await createTestUser(admin, meta);
    createdUserIds.push(user.id);
    return user;
  }

  /** Flip can_chat the way an admin would: via the service_role key. */
  async function grantChat(userId: string) {
    const { error } = await admin
      .from('userprofiles')
      .update({ can_chat: true })
      .eq('id', userId);
    if (error) throw error;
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
    const { error } = await admin.auth.admin.listUsers({ page: 1, perPage: 1 });
    if (error) {
      throw new Error(
        `Local Supabase stack not reachable (${error.message}). ` +
          'Start it with `pnpm run db:start` and run via `pnpm run test:integration`.',
      );
    }
  });

  afterAll(async () => {
    // Deleting the users cascades to their profiles and chat messages.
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

  it('lets a chat-enabled user send and read, with the nickname snapshotted by the trigger', async () => {
    const user = await makeUser({ first_name: 'Fiona', last_name: 'Field' });
    await grantChat(user.id);

    const supabase = createClient();
    await signIn(supabase, user.email, user.password);

    const accessor = new ChatAccessor();
    await accessor.sendMessage(user.id, 'hello room');

    const messages = await accessor.getRecentMessages(50);
    const mine = messages.filter((m) => m.user_id === user.id);
    expect(mine).toHaveLength(1);
    // Trigger snapshot: first initial + last name from the signup trigger.
    expect(mine[0]).toMatchObject({
      content: 'hello room',
      nickname: 'ffield',
    });
  });

  it('overwrites a client-spoofed nickname with the real one', async () => {
    const user = await makeUser({ first_name: 'Greta', last_name: 'Gale' });
    await grantChat(user.id);

    const supabase = createClient();
    await signIn(supabase, user.email, user.password);

    const { error } = await supabase.from('chat_messages').insert({
      user_id: user.id,
      content: 'spoof attempt',
      nickname: 'admin',
    });
    expect(error).toBeNull();

    const messages = await new ChatAccessor().getRecentMessages(50);
    const mine = messages.find((m) => m.user_id === user.id);
    expect(mine?.nickname).toBe('ggale');
  });

  it('blocks an unflagged user from sending (RLS write gate)', async () => {
    const user = await makeUser({ first_name: 'Henry', last_name: 'Hill' });
    // No grantChat — can_chat stays at its false default.

    const supabase = createClient();
    await signIn(supabase, user.email, user.password);

    await expect(
      new ChatAccessor().sendMessage(user.id, 'let me in'),
    ).rejects.toThrow(/row-level security/i);
  });

  it('blocks an unflagged user from sending as someone else, flag or not', async () => {
    const flagged = await makeUser({ first_name: 'Ivy', last_name: 'Ives' });
    await grantChat(flagged.id);
    const unflagged = await makeUser({
      first_name: 'Jack',
      last_name: 'Jones',
    });

    const supabase = createClient();
    await signIn(supabase, unflagged.email, unflagged.password);

    // Impersonation attempt: unflagged Jack inserting a row with flagged Ivy's
    // user_id. `with check (auth.uid() = user_id and user_can_chat())` must
    // reject on both conditions.
    await expect(
      new ChatAccessor().sendMessage(flagged.id, 'impersonated'),
    ).rejects.toThrow(/row-level security/i);
  });

  it('hides all messages from an unflagged user (RLS read gate)', async () => {
    const sender = await makeUser({ first_name: 'Kara', last_name: 'Kent' });
    await grantChat(sender.id);
    const lurker = await makeUser({ first_name: 'Liam', last_name: 'Low' });

    const supabase = createClient();
    await signIn(supabase, sender.email, sender.password);
    await new ChatAccessor().sendMessage(sender.id, 'secret club talk');

    await signIn(supabase, lurker.email, lurker.password);
    const seen = await new ChatAccessor().getRecentMessages(50);
    // Not just "can't see that one message" — the whole room is empty for him.
    expect(seen).toEqual([]);
  });

  it('rejects an unauthenticated read at the privilege layer (anon has no grant)', async () => {
    await createClient().auth.signOut();

    await expect(new ChatAccessor().getRecentMessages(50)).rejects.toThrow(
      /permission denied/i,
    );
  });

  it('stops a user from flipping their own can_chat flag (column-level grant)', async () => {
    const user = await makeUser({ first_name: 'Mona', last_name: 'Moss' });

    const supabase = createClient();
    await signIn(supabase, user.email, user.password);

    const { error } = await supabase
      .from('userprofiles')
      .update({ can_chat: true })
      .eq('id', user.id);
    // authenticated may update ONLY nickname; touching can_chat is denied at
    // the privilege layer, before RLS.
    expect(error?.message).toMatch(/permission denied/i);

    // And the nickname column still works, proving the narrowed grant didn't
    // break the legitimate self-update path.
    const ok = await supabase
      .from('userprofiles')
      .update({ nickname: 'mona' })
      .eq('id', user.id);
    expect(ok.error).toBeNull();
  });

  it('enforces the 500-char content CHECK constraint', async () => {
    const user = await makeUser({ first_name: 'Nora', last_name: 'Nash' });
    await grantChat(user.id);

    const supabase = createClient();
    await signIn(supabase, user.email, user.password);

    const accessor = new ChatAccessor();
    await expect(
      accessor.sendMessage(user.id, 'x'.repeat(500)),
    ).resolves.toBeUndefined();
    await expect(
      accessor.sendMessage(user.id, 'x'.repeat(501)),
    ).rejects.toThrow(/check constraint/i);
  });

  it('publishes chat_messages on the supabase_realtime publication', async () => {
    // Realtime fan-out itself can't run under vitest (Node's WebSocket and
    // jsdom's Event classes clash), so assert the catalog instead — a table
    // silently dropped from the publication is the regression that would kill
    // live updates. Event *filtering* is the SELECT policy, proven above.
    const dbUrl = process.env.SUPABASE_DB_URL;
    if (!dbUrl) {
      throw new Error(
        'SUPABASE_DB_URL missing — run via `pnpm run test:integration`.',
      );
    }
    const sql = postgres(dbUrl, { max: 1, prepare: false });
    try {
      const rows = await sql`
        select tablename
        from pg_publication_tables
        where pubname = 'supabase_realtime'
          and schemaname = 'public'
          and tablename = 'chat_messages'`;
      expect(rows).toHaveLength(1);
    } finally {
      await sql.end();
    }
  });
});
