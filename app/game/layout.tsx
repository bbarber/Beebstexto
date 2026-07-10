import { AuthButton } from '@/components/auth-button';
import { ThemeSwitcher } from '@/components/theme-switcher';
import { SITE_NAME } from '@/lib/site';
import Link from 'next/link';
import { Suspense } from 'react';

// Access control for /game is handled by the request proxy (proxy.ts), which
// redirects unauthenticated users to /auth/login.
export default function GameLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <main className="flex min-h-screen flex-col items-center">
      <div className="flex w-full flex-1 flex-col items-center gap-10">
        <nav className="flex h-16 w-full justify-center border-b border-b-foreground/10">
          <div className="flex w-full max-w-5xl items-center justify-between p-3 px-5 text-sm">
            <div className="flex items-center gap-5">
              <Link href={'/'} className="font-semibold">
                {SITE_NAME}
              </Link>
              <Link
                href={'/game'}
                className="text-muted-foreground hover:text-foreground"
              >
                Daily
              </Link>
              <Link
                href={'/game/random'}
                className="text-muted-foreground hover:text-foreground"
              >
                Random
              </Link>
              <Link
                href={'/game/chat'}
                className="text-muted-foreground hover:text-foreground"
              >
                Chat
              </Link>
            </div>
            <Suspense>
              <AuthButton />
            </Suspense>
          </div>
        </nav>
        <div className="flex w-full max-w-xl flex-1 flex-col items-center px-5">
          {children}
        </div>

        <footer className="mx-auto flex w-full items-center justify-center border-t py-8 text-center text-xs">
          <ThemeSwitcher />
        </footer>
      </div>
    </main>
  );
}
