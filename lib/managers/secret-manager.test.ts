import { describe, it, expect, vi } from 'vitest';
import { SecretManager } from '@/lib/managers/secret-manager';
import { fakeSecret, fakeSecretAccessor } from '@/lib/testing/fakes';

describe('SecretManager.revealTodaysSecret', () => {
  it("returns today's secret from the accessor", async () => {
    const secret = fakeSecret({ word: 'meadow', secret_date: '2026-07-08' });
    const getTodaysSecret = vi.fn().mockResolvedValue(secret);
    const accessor = fakeSecretAccessor({ getTodaysSecret });

    const result = await new SecretManager(accessor).revealTodaysSecret();

    expect(getTodaysSecret).toHaveBeenCalledOnce();
    expect(result).toEqual(secret);
  });

  it('returns null when no secret is scheduled for today', async () => {
    const accessor = fakeSecretAccessor(); // getTodaysSecret defaults to null

    const result = await new SecretManager(accessor).revealTodaysSecret();

    expect(result).toBeNull();
  });

  it("returns today's secret via the edge-function path", async () => {
    const secret = fakeSecret({ word: 'harbor', secret_date: '2026-07-09' });
    const getTodaysSecretViaFunction = vi.fn().mockResolvedValue(secret);
    const accessor = fakeSecretAccessor({ getTodaysSecretViaFunction });

    const result = await new SecretManager(
      accessor,
    ).revealTodaysSecretViaFunction('reveal-secret-warm');

    expect(getTodaysSecretViaFunction).toHaveBeenCalledWith(
      'reveal-secret-warm',
    );
    expect(result).toEqual(secret);
  });

  it('propagates accessor errors', async () => {
    const accessor = fakeSecretAccessor({
      getTodaysSecret: vi.fn().mockRejectedValue(new Error('db down')),
    });

    await expect(
      new SecretManager(accessor).revealTodaysSecret(),
    ).rejects.toThrow('db down');
  });
});
