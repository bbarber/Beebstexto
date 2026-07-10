import { ChatPanel } from '@/components/chat/chat-panel';

// Auth is handled by the request proxy (unauthenticated users are redirected
// to /auth/login); chat access itself is decided by the can_chat flag inside
// the panel and enforced by RLS.
export default function ChatPage() {
  return (
    <div className="flex w-full flex-1 flex-col gap-4">
      <h1 className="text-xl font-semibold">Chat</h1>
      <ChatPanel />
    </div>
  );
}
