import { describe, it, expect, vi } from 'vitest';
import { ChatManager, MAX_MESSAGE_LENGTH } from '@/lib/managers/chat-manager';
import {
  fakeAuthUtility,
  fakeChatAccessor,
  fakeChatMessage,
  fakeUserAccessor,
  fakeUserProfile,
} from '@/lib/testing/fakes';

function signedInAuth(userId = 'u1') {
  return fakeAuthUtility({
    getCurrentUserId: vi.fn().mockResolvedValue(userId),
  });
}

describe('ChatManager.getChatAccess', () => {
  it('is true when the profile has can_chat set', async () => {
    const users = fakeUserAccessor({
      getProfile: vi
        .fn()
        .mockResolvedValue(fakeUserProfile({ can_chat: true })),
    });

    const manager = new ChatManager(fakeChatAccessor(), users, signedInAuth());
    await expect(manager.getChatAccess()).resolves.toBe(true);
  });

  it('is false when the flag is off', async () => {
    const users = fakeUserAccessor({
      getProfile: vi
        .fn()
        .mockResolvedValue(fakeUserProfile({ can_chat: false })),
    });

    const manager = new ChatManager(fakeChatAccessor(), users, signedInAuth());
    await expect(manager.getChatAccess()).resolves.toBe(false);
  });

  it('is false (without touching profiles) when signed out', async () => {
    const getProfile = vi.fn();
    const users = fakeUserAccessor({ getProfile });

    const manager = new ChatManager(
      fakeChatAccessor(),
      users,
      fakeAuthUtility(), // getCurrentUserId defaults to null
    );

    await expect(manager.getChatAccess()).resolves.toBe(false);
    expect(getProfile).not.toHaveBeenCalled();
  });

  it('is false when the profile row is missing', async () => {
    const users = fakeUserAccessor({
      getProfile: vi.fn().mockResolvedValue(null),
    });

    const manager = new ChatManager(fakeChatAccessor(), users, signedInAuth());
    await expect(manager.getChatAccess()).resolves.toBe(false);
  });
});

describe('ChatManager.sendMessage', () => {
  it('trims and sends a valid message as the current user', async () => {
    const sendMessage = vi.fn().mockResolvedValue(undefined);
    const manager = new ChatManager(
      fakeChatAccessor({ sendMessage }),
      fakeUserAccessor(),
      signedInAuth('u1'),
    );

    const result = await manager.sendMessage('  hello there  ');

    expect(result).toEqual({ ok: true });
    expect(sendMessage).toHaveBeenCalledWith('u1', 'hello there');
  });

  it('rejects an empty (or whitespace-only) message without hitting the DB', async () => {
    const sendMessage = vi.fn();
    const manager = new ChatManager(
      fakeChatAccessor({ sendMessage }),
      fakeUserAccessor(),
      signedInAuth(),
    );

    const result = await manager.sendMessage('   ');

    expect(result).toEqual({ ok: false, error: 'Message cannot be empty.' });
    expect(sendMessage).not.toHaveBeenCalled();
  });

  it('rejects a message over the length limit without hitting the DB', async () => {
    const sendMessage = vi.fn();
    const manager = new ChatManager(
      fakeChatAccessor({ sendMessage }),
      fakeUserAccessor(),
      signedInAuth(),
    );

    const result = await manager.sendMessage(
      'x'.repeat(MAX_MESSAGE_LENGTH + 1),
    );

    expect(result).toEqual({
      ok: false,
      error: `Message is too long (max ${MAX_MESSAGE_LENGTH} characters).`,
    });
    expect(sendMessage).not.toHaveBeenCalled();
  });

  it('rejects when signed out', async () => {
    const manager = new ChatManager(
      fakeChatAccessor(),
      fakeUserAccessor(),
      fakeAuthUtility(),
    );

    const result = await manager.sendMessage('hello');

    expect(result).toEqual({
      ok: false,
      error: 'You must be signed in to chat.',
    });
  });

  it('normalizes an RLS rejection into safe user-facing copy', async () => {
    const manager = new ChatManager(
      fakeChatAccessor({
        sendMessage: vi
          .fn()
          .mockRejectedValue(
            new Error(
              'new row violates row-level security policy for table "chat_messages"',
            ),
          ),
      }),
      fakeUserAccessor(),
      signedInAuth(),
    );

    const result = await manager.sendMessage('hello');

    expect(result).toEqual({
      ok: false,
      error: 'You do not have access to chat.',
    });
  });
});

describe('ChatManager.loadMessages / subscribeToNewMessages', () => {
  it('loads recent messages through the accessor', async () => {
    const messages = [fakeChatMessage(), fakeChatMessage({ id: 'msg-2' })];
    const getRecentMessages = vi.fn().mockResolvedValue(messages);
    const manager = new ChatManager(
      fakeChatAccessor({ getRecentMessages }),
      fakeUserAccessor(),
      signedInAuth(),
    );

    await expect(manager.loadMessages()).resolves.toEqual(messages);
    expect(getRecentMessages).toHaveBeenCalledWith(expect.any(Number));
  });

  it('passes the subscription through and returns its unsubscriber', () => {
    const unsubscribe = vi.fn();
    const subscribeToNewMessages = vi.fn().mockReturnValue(unsubscribe);
    const manager = new ChatManager(
      fakeChatAccessor({ subscribeToNewMessages }),
      fakeUserAccessor(),
      signedInAuth(),
    );

    const onMessage = vi.fn();
    const returned = manager.subscribeToNewMessages(onMessage);

    expect(subscribeToNewMessages).toHaveBeenCalledWith(onMessage);
    expect(returned).toBe(unsubscribe);
  });
});
