'use client';

import { Button } from '@/components/ui/button';
import { useSecret, type SecretSource } from '@/hooks/use-secret';

const LABELS: Record<SecretSource, string> = {
  db: 'Reveal the answer',
  'reveal-secret': 'Reveal via edge function',
  'reveal-secret-warm': 'Reveal via edge function (warm client)',
  'reveal-secret-pg': 'Reveal via edge function (direct pg)',
};

/**
 * "Reveal the answer" button: on click, fetches today's secret word and shows
 * it (with the measured round-trip time) in place of the button. `source`
 * picks the path — direct DB query or the `reveal-secret` edge function — so
 * the home page can render one of each for latency comparison.
 */
export function SecretReveal({ source = 'db' }: { source?: SecretSource }) {
  const { secret, loading, error, revealed, latencyMs, reveal } =
    useSecret(source);

  if (error) {
    return (
      <p className="text-sm text-destructive">
        Something went wrong revealing the answer. Please try again.
      </p>
    );
  }

  if (revealed) {
    return (
      <p className="text-lg">
        {secret ? (
          <>
            Today&apos;s answer is{' '}
            <span className="font-bold tracking-wide">{secret.word}</span>
          </>
        ) : (
          <>No answer is scheduled for today.</>
        )}
        {latencyMs !== null && (
          <span className="text-muted-foreground">
            {' '}
            ({LABELS[source].toLowerCase()}: {latencyMs}ms)
          </span>
        )}
      </p>
    );
  }

  return (
    <Button onClick={reveal} disabled={loading}>
      {loading ? 'Revealing…' : LABELS[source]}
    </Button>
  );
}
