import { createClient } from '@/lib/supabase/client';
import type { Database } from '@/lib/database.types';

/** One chat message, derived from the generated schema types. */
export type ChatMessage = Pick<
  Database['public']['Tables']['chat_messages']['Row'],
  'id' | 'user_id' | 'nickname' | 'content' | 'created_at'
>;

/** Data-access contract for chat. `ChatManager` uses this. */
export interface IChatAccessor {
  /** The most recent messages, oldest first. */
  getRecentMessages(limit: number): Promise<ChatMessage[]>;
  /** Insert a message as `userId`. RLS rejects it unless the user may chat. */
  sendMessage(userId: string, content: string): Promise<void>;
  /**
   * Subscribe to newly inserted messages via Supabase Realtime. Realtime
   * re-checks the table's SELECT policy per subscriber, so users without chat
   * access receive no events. Returns an unsubscribe function.
   */
  subscribeToNewMessages(onMessage: (message: ChatMessage) => void): () => void;
}

/**
 * Encapsulates all Supabase access for chat — the only place the
 * `chat_messages` table is queried.
 */
export class ChatAccessor implements IChatAccessor {
  async getRecentMessages(limit: number): Promise<ChatMessage[]> {
    const supabase = createClient();
    // Fetch the newest `limit` rows, then flip so callers render oldest→newest.
    const { data, error } = await supabase
      .from('chat_messages')
      .select('id, user_id, nickname, content, created_at')
      .order('created_at', { ascending: false })
      .limit(limit);

    if (error) throw error;
    return (data ?? []).reverse();
  }

  async sendMessage(userId: string, content: string): Promise<void> {
    const supabase = createClient();
    // nickname is set server-side by the set_chat_message_nickname trigger.
    const { error } = await supabase
      .from('chat_messages')
      .insert({ user_id: userId, content });

    if (error) throw error;
  }

  subscribeToNewMessages(
    onMessage: (message: ChatMessage) => void,
  ): () => void {
    const supabase = createClient();
    const channel = supabase
      .channel('chat-messages')
      .on(
        'postgres_changes',
        { event: 'INSERT', schema: 'public', table: 'chat_messages' },
        (payload) => onMessage(payload.new as ChatMessage),
      )
      .subscribe();

    return () => {
      void supabase.removeChannel(channel);
    };
  }
}
