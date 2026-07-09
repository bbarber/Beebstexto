'use client';

import dynamic from 'next/dynamic';

// Client-only: the random game seeds itself with Math.random(), which can't
// run during prerender (and server HTML for a random seed would never match
// the client's on hydration anyway).
const RandomGame = dynamic(
  () => import('@/components/game/random-game').then((mod) => mod.RandomGame),
  {
    ssr: false,
    loading: () => <p className="text-muted-foreground">Loading puzzle…</p>,
  },
);

export default function RandomGamePage() {
  return <RandomGame />;
}
