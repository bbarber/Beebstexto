import { AuthButton } from '@/components/auth-button';
import { PingButton } from '@/components/ping-button';
import { SecretReveal } from '@/components/secret-reveal';
import { ThemeSwitcher } from '@/components/theme-switcher';
import { SITE_NAME } from '@/lib/site';
import Link from 'next/link';
import { Suspense } from 'react';

export default function Home() {
  return (
    <main className="flex min-h-screen flex-col items-center">
      <div className="flex w-full flex-1 flex-col items-center gap-20">
        <nav className="flex h-16 w-full justify-center border-b border-b-foreground/10">
          <div className="flex w-full max-w-5xl items-center justify-between p-3 px-5 text-sm">
            <Link href={'/'} className="font-semibold">
              {SITE_NAME}
            </Link>
            <Suspense>
              <AuthButton />
            </Suspense>
          </div>
        </nav>

        <div className="flex max-w-5xl flex-1 flex-col items-center gap-6 p-5 text-center">
          <h1 className="text-3xl font-bold">Welcome</h1>
          <p className="text-muted-foreground">
            A Next.js + Supabase starter. Sign in to reach the protected area.
          </p>
          <Link href="/protected" className="font-medium underline">
            Go to the protected page
          </Link>
          <SecretReveal />
          <SecretReveal source="reveal-secret" />
          <SecretReveal source="reveal-secret-warm" />
          <SecretReveal source="reveal-secret-pg" />
          <PingButton />
        </div>

        <footer className="mx-auto flex w-full items-center justify-center border-t py-8 text-center text-xs">
          <ThemeSwitcher />
        </footer>
      </div>
    </main>
  );
}
