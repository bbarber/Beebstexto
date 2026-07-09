import {
  SecretAccessor,
  type ISecretAccessor,
  type RevealFunctionName,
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

  /**
   * Reveal today's secret word via one of the reveal edge functions — the
   * latency-comparison twins of {@link revealTodaysSecret}.
   *
   * @returns the secret, or `null` when no word is scheduled for today.
   */
  async revealTodaysSecretViaFunction(
    name: RevealFunctionName,
  ): Promise<Secret | null> {
    return this.accessor.getTodaysSecretViaFunction(name);
  }
}

/** Shared instance wired with the real accessor. */
export const secretManager = new SecretManager();
