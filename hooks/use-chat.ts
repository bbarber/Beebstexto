'use client';

import { useCallback, useEffect, useState } from 'react';
import { chatManager } from '@/lib/managers/chat-manager';
import type { ChatMessage } from '@/lib/accessors/chat-accessor';

export interface UseChatResult {
  /** Whether the current user may chat; the room only loads when true. */
  canChat: boolean;
  /** Messages oldest→newest, kept live via the realtime subscription. */
  messages: ChatMessage[];
  loading: boolean;
  /** The latest send/load failure, as user-facing copy. */
  error: string | null;
  sending: boolean;
  /** Send a message; resolves `true` on success so the form can clear. */
  send: (content: string) => Promise<boolean>;
}

/**
 * Drives the chat room via the {@link chatManager}: checks access, loads the
 * recent history, and keeps it live through the realtime subscription. Keeps
 * Supabase (and all data-access detail) out of components.
 */
export function useChat(): UseChatResult {
  const [canChat, setCanChat] = useState(false);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [sending, setSending] = useState(false);

  useEffect(() => {
    let active = true;
    let unsubscribe: (() => void) | undefined;

    (async () => {
      const allowed = await chatManager.getChatAccess();
      if (!active) return;
      setCanChat(allowed);
      if (!allowed) return;

      // Subscribe before the initial load so no message can fall in the gap;
      // the id-dedupe below absorbs any overlap between the two.
      unsubscribe = chatManager.subscribeToNewMessages((message) => {
        if (!active) return;
        setMessages((prev) =>
          prev.some((m) => m.id === message.id) ? prev : [...prev, message],
        );
      });

      const initial = await chatManager.loadMessages();
      if (!active) return;
      setMessages((prev) => {
        const merged = [
          ...initial,
          ...prev.filter((m) => !initial.some((i) => i.id === m.id)),
        ];
        return merged;
      });
    })()
      .catch(() => {
        if (active) setError('Failed to load chat. Please try again.');
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
      unsubscribe?.();
    };
  }, []);

  const send = useCallback(async (content: string): Promise<boolean> => {
    setSending(true);
    setError(null);
    try {
      const result = await chatManager.sendMessage(content);
      if (!result.ok) {
        setError(result.error);
        return false;
      }
      // The sent message arrives back through the realtime subscription, so
      // there's nothing to append here.
      return true;
    } finally {
      setSending(false);
    }
  }, []);

  return { canChat, messages, loading, error, sending, send };
}
