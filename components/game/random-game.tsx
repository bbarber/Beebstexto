'use client';

import { useState } from 'react';
import { GameBoard } from '@/components/game/game-board';

function randomSeed(): number {
  return Math.floor(Math.random() * 90_000) + 10_000;
}

/** A random-mode game with a client-held seed and a "new puzzle" reroll. */
export function RandomGame() {
  const [seed, setSeed] = useState(randomSeed);

  return (
    <GameBoard
      key={seed}
      mode="random"
      seed={seed}
      onNewPuzzle={() => setSeed(randomSeed())}
    />
  );
}
