'use client';

import { Button } from '@/components/ui/button';
import { useSecret } from '@/hooks/use-secret';

/**
 * "Reveal the answer" button: on click, fetches today's secret word (client-side,
 * via the useSecret hook) and shows it in place of the button.
 */
export function SecretReveal() {
  const { secret, loading, error, revealed, reveal } = useSecret();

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
      </p>
    );
  }

  return (
    <Button onClick={reveal} disabled={loading}>
      {loading ? 'Revealing…' : 'Reveal the answer'}
    </Button>
  );
}
