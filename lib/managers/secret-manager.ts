import {
  SecretAccessor,
  type ISecretAccessor,
  type Secret,
} from '@/lib/accessors/secret-accessor';

/**
 * Orchestrates secret-reveal operations. Dependencies are injected, defaulting
 * to the real implementations.
 */
export class SecretManager {
  constructor(
    private readonly accessor: ISecretAccessor = new SecretAccessor(),
  ) {}

  /**
   * Reveal today's secret word.
   *
   * @returns the secret, or `null` when no word is scheduled for today.
   */
  async revealTodaysSecret(): Promise<Secret | null> {
    return this.accessor.getTodaysSecret();
  }
}

/** Shared instance wired with the real accessor. */
export const secretManager = new SecretManager();
