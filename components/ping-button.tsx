'use client';

import { Button } from '@/components/ui/button';
import { usePing } from '@/hooks/use-ping';

/**
 * "Ping edge function" button: on click, calls the no-op `ping` function and
 * shows the round trip time — the latency floor of the edge-function path.
 */
export function PingButton() {
  const { loading, error, ponged, latencyMs, ping } = usePing();

  if (error) {
    return (
      <p className="text-sm text-destructive">Ping failed. Please try again.</p>
    );
  }

  if (ponged) {
    return (
      <p className="text-lg">
        <span className="font-bold tracking-wide">pong</span>
        {latencyMs !== null && (
          <span className="text-muted-foreground"> ({latencyMs}ms)</span>
        )}
      </p>
    );
  }

  return (
    <Button onClick={ping} disabled={loading}>
      {loading ? 'Pinging…' : 'Ping edge function'}
    </Button>
  );
}
