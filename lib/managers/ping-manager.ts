import {
  PingAccessor,
  type IPingAccessor,
} from '@/lib/accessors/ping-accessor';

/**
 * Orchestrates the ping probe. Dependencies are injected, defaulting to the
 * real implementation.
 */
export class PingManager {
  constructor(private readonly accessor: IPingAccessor = new PingAccessor()) {}

  /**
   * Ping the edge runtime. Resolves when a valid "pong" came back; the caller
   * measures the round trip.
   */
  async ping(): Promise<void> {
    return this.accessor.ping();
  }
}

/** Shared instance wired with the real accessor. */
export const pingManager = new PingManager();
