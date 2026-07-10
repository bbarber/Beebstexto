import {
  ChatAccessor,
  type ChatMessage,
  type IChatAccessor,
} from '@/lib/accessors/chat-accessor';
import {
  UserAccessor,
  type IUserAccessor,
} from '@/lib/accessors/user-accessor';
import { AuthUtility, type IAuthUtility } from '@/lib/utilities/auth-utility';
import { normalizeChatError } from '@/lib/utilities/error-utility';

/** Longest message we accept — must match the DB CHECK constraint. */
export const MAX_MESSAGE_LENGTH = 500;

/** How many recent messages the room loads on open. */
export const RECENT_MESSAGE_LIMIT = 50;

/** Result of a send: `ok`, or a safe user-facing error message. */
export type ChatSendResult = { ok: true } | { ok: false; error: string };

/**
 * Orchestrates the chat room: access checks, message validation, loading and
 * realtime subscription. Dependencies are injected, defaulting to the real
 * implementations.
 */
export class ChatManager {
  constructor(
    private readonly accessor: IChatAccessor = new ChatAccessor(),
    private readonly users: IUserAccessor = new UserAccessor(),
    private readonly auth: IAuthUtility = new AuthUtility(),
  ) {}

  /**
   * Whether the current user may chat (the `can_chat` flag on their profile).
   * `false` when signed out or unflagged. The DB enforces this regardless —
   * this is for the UI to decide what to render.
   */
  async getChatAccess(): Promise<boolean> {
    const userId = await this.auth.getCurrentUserId();
    if (!userId) return false;
    const profile = await this.users.getProfile(userId);
    return profile?.can_chat ?? false;
  }

  /** The most recent messages, oldest first. */
  async loadMessages(): Promise<ChatMessage[]> {
    return this.accessor.getRecentMessages(RECENT_MESSAGE_LIMIT);
  }

  /**
   * Validate and send a message as the current user.
   *
   * @returns `{ ok: true }`, or a user-facing error (never a raw DB message).
   */
  async sendMessage(content: string): Promise<ChatSendResult> {
    const trimmed = content.trim();
    if (trimmed.length === 0) {
      return { ok: false, error: 'Message cannot be empty.' };
    }
    if (trimmed.length > MAX_MESSAGE_LENGTH) {
      return {
        ok: false,
        error: `Message is too long (max ${MAX_MESSAGE_LENGTH} characters).`,
      };
    }

    const userId = await this.auth.getCurrentUserId();
    if (!userId) {
      return { ok: false, error: 'You must be signed in to chat.' };
    }

    try {
      await this.accessor.sendMessage(userId, trimmed);
      return { ok: true };
    } catch (error) {
      return { ok: false, error: normalizeChatError(error) };
    }
  }

  /** Subscribe to new messages; returns an unsubscribe function. */
  subscribeToNewMessages(
    onMessage: (message: ChatMessage) => void,
  ): () => void {
    return this.accessor.subscribeToNewMessages(onMessage);
  }
}

/** Shared instance wired with the real accessor + auth utility. */
export const chatManager = new ChatManager();
