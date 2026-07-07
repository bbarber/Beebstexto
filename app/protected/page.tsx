import { InfoIcon } from 'lucide-react';
import { UserNickname } from '@/components/user-nickname';

// Access control for /protected is handled by the request proxy (proxy.ts), which
// redirects unauthenticated users to /auth/login. The nickname is loaded
// client-side via the useUserProfile hook -> UserManager -> UserAccessor.
export default function ProtectedPage() {
  return (
    <div className="flex w-full flex-1 flex-col gap-12">
      <div className="w-full">
        <div className="flex items-center gap-3 rounded-md bg-accent p-3 px-5 text-sm text-foreground">
          <InfoIcon size="16" strokeWidth={2} />
          This is a protected page that you can only see as an authenticated
          user
        </div>
      </div>
      <div className="flex flex-col items-start gap-2">
        <h2 className="mb-4 text-2xl font-bold">
          Signed in as <UserNickname />
        </h2>
      </div>
    </div>
  );
}
