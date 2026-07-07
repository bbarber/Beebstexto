'use client';

import { useCallback, useState } from 'react';
import { secretManager } from '@/lib/managers/secret-manager';
import type { Secret } from '@/lib/accessors/secret-accessor';

export interface UseSecretResult {
  secret: Secret | null;
  loading: boolean;
  error: Error | null;
  revealed: boolean;
  reveal: () => void;
}

/**
 * Reveal today's secret on demand via the {@link secretManager}. Unlike the
 * effect-driven hooks, nothing is fetched until `reveal()` is called (the
 * button click), keeping the answer out of the page until asked for.
 */
export function useSecret(): UseSecretResult {
  const [secret, setSecret] = useState<Secret | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<Error | null>(null);
  const [revealed, setRevealed] = useState(false);

  const reveal = useCallback(() => {
    setLoading(true);
    setError(null);
    secretManager
      .revealTodaysSecret()
      .then((result) => {
        setSecret(result);
        setRevealed(true);
      })
      .catch((err) => {
        setError(
          err instanceof Error ? err : new Error('Failed to reveal the secret'),
        );
      })
      .finally(() => {
        setLoading(false);
      });
  }, []);

  return { secret, loading, error, revealed, reveal };
}
