'use client';

import { useCallback, useState } from 'react';
import { pingManager } from '@/lib/managers/ping-manager';

export interface UsePingResult {
  loading: boolean;
  error: Error | null;
  ponged: boolean;
  /** Round-trip time of the last successful ping, in whole milliseconds. */
  latencyMs: number | null;
  ping: () => void;
}

/**
 * Ping the edge runtime on demand via the {@link pingManager} and time the
 * round trip — the latency floor to compare the reveal buttons against.
 */
export function usePing(): UsePingResult {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<Error | null>(null);
  const [ponged, setPonged] = useState(false);
  const [latencyMs, setLatencyMs] = useState<number | null>(null);

  const ping = useCallback(() => {
    setLoading(true);
    setError(null);
    const started = performance.now();
    pingManager
      .ping()
      .then(() => {
        setLatencyMs(Math.round(performance.now() - started));
        setPonged(true);
      })
      .catch((err) => {
        setError(err instanceof Error ? err : new Error('Ping failed'));
      })
      .finally(() => {
        setLoading(false);
      });
  }, []);

  return { loading, error, ponged, latencyMs, ping };
}
