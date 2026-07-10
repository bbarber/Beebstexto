'use client';

import { useEffect, useRef, useState } from 'react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { useChat } from '@/hooks/use-chat';
import type { ChatMessage } from '@/lib/accessors/chat-accessor';
import { MAX_MESSAGE_LENGTH } from '@/lib/managers/chat-manager';

function MessageRow({ message }: { message: ChatMessage }) {
  const time = new Date(message.created_at).toLocaleTimeString([], {
    hour: '2-digit',
    minute: '2-digit',
  });
  return (
    <li className="flex flex-col gap-0.5">
      <div className="flex items-baseline gap-2">
        <span className="text-sm font-semibold">
          {message.nickname ?? 'anonymous'}
        </span>
        <span className="text-xs text-muted-foreground">{time}</span>
      </div>
      <p className="break-words text-sm">{message.content}</p>
    </li>
  );
}

/**
 * The chat room: live message list + send form. Access is decided by the
 * `can_chat` flag (and enforced by RLS either way) — users without it see an
 * explanatory notice instead of the room.
 */
export function ChatPanel() {
  const { canChat, messages, loading, error, sending, send } = useChat();
  const [value, setValue] = useState('');
  const listRef = useRef<HTMLUListElement>(null);

  // Keep the newest message in view as they arrive.
  useEffect(() => {
    const list = listRef.current;
    if (list) list.scrollTop = list.scrollHeight;
  }, [messages]);

  if (loading) {
    return <p className="py-8 text-sm text-muted-foreground">Loading chat…</p>;
  }

  if (!canChat) {
    return (
      <div className="flex flex-col items-center gap-2 py-8 text-center">
        <h2 className="text-lg font-semibold">Chat is invite-only</h2>
        <p className="text-sm text-muted-foreground">
          Your account doesn&apos;t have chat access yet.
        </p>
      </div>
    );
  }

  return (
    <div className="flex w-full flex-1 flex-col gap-3">
      <ul
        ref={listRef}
        aria-label="Chat messages"
        className="flex max-h-[60vh] min-h-48 flex-1 flex-col gap-3 overflow-y-auto rounded-md border p-3"
      >
        {messages.length === 0 ? (
          <li className="text-sm text-muted-foreground">
            No messages yet — say hi!
          </li>
        ) : (
          messages.map((message) => (
            <MessageRow key={message.id} message={message} />
          ))
        )}
      </ul>

      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}

      <form
        className="flex w-full gap-2"
        onSubmit={(event) => {
          event.preventDefault();
          if (value.trim().length === 0) return;
          // Only clear on a successful send — a failure keeps the draft.
          void send(value)
            .catch(() => false)
            .then((sent) => {
              if (sent) setValue('');
            });
        }}
      >
        <Input
          value={value}
          onChange={(event) => setValue(event.target.value)}
          placeholder="type a message"
          aria-label="Your message"
          autoComplete="off"
          maxLength={MAX_MESSAGE_LENGTH}
          disabled={sending}
        />
        <Button type="submit" disabled={sending}>
          Send
        </Button>
      </form>
    </div>
  );
}
