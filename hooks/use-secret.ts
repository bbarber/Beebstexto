'use client';

import { useCallback, useState } from 'react';
import { secretManager } from '@/lib/managers/secret-manager';
import type {
  RevealFunctionName,
  Secret,
} from '@/lib/accessors/secret-accessor';

/** How the reveal reaches the database. */
export type SecretSource = 'db' | RevealFunctionName;

export interface UseSecretResult {
  secret: Secret | null;
  loading: boolean;
  error: Error | null;
  revealed: boolean;
  /** Round-trip time of the last successful reveal, in whole milliseconds. */
  latencyMs: number | null;
  reveal: () => void;
}

/**
 * Reveal today's secret on demand via the {@link secretManager}. Nothing is
 * fetched until `reveal()` is called (the button click). `source` picks the
 * path — a direct PostgREST query ('db') or one of the reveal edge functions
 * — and the round trip is timed so the paths can be compared.
 */
export function useSecret(source: SecretSource = 'db'): UseSecretResult {
  const [secret, setSecret] = useState<Secret | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<Error | null>(null);
  const [revealed, setRevealed] = useState(false);
  const [latencyMs, setLatencyMs] = useState<number | null>(null);

  const reveal = useCallback(() => {
    setLoading(true);
    setError(null);
    const started = performance.now();
    const request =
      source === 'db'
        ? secretManager.revealTodaysSecret()
        : secretManager.revealTodaysSecretViaFunction(source);
    request
      .then((result) => {
        setLatencyMs(Math.round(performance.now() - started));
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
  }, [source]);

  return { secret, loading, error, revealed, latencyMs, reveal };
}
