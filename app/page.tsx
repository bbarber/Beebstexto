import { AuthButton } from '@/components/auth-button';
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
          <h1 className="text-4xl font-bold">Beebstexto</h1>
          <p className="max-w-md text-muted-foreground">
            Find the secret word. Every guess is ranked by how similar it is to
            the answer — #1 wins. A new puzzle every day, or play a random one
            any time.
          </p>
          <div className="flex gap-3">
            <Link
              href="/game"
              className="rounded-md bg-foreground px-5 py-2.5 font-medium text-background hover:bg-foreground/90"
            >
              Play today&apos;s puzzle
            </Link>
            <Link
              href="/game/random"
              className="rounded-md border px-5 py-2.5 font-medium hover:bg-accent"
            >
              Random puzzle
            </Link>
          </div>
        </div>

        <footer className="mx-auto flex w-full items-center justify-center border-t py-8 text-center text-xs">
          <ThemeSwitcher />
        </footer>
      </div>
    </main>
  );
}
