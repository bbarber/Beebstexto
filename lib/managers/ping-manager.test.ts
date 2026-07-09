import { describe, it, expect, vi } from 'vitest';
import { PingManager } from '@/lib/managers/ping-manager';
import { fakePingAccessor } from '@/lib/testing/fakes';

describe('PingManager.ping', () => {
  it('resolves when the accessor pongs', async () => {
    const ping = vi.fn().mockResolvedValue(undefined);
    const accessor = fakePingAccessor({ ping });

    await expect(new PingManager(accessor).ping()).resolves.toBeUndefined();
    expect(ping).toHaveBeenCalledOnce();
  });

  it('propagates accessor errors', async () => {
    const accessor = fakePingAccessor({
      ping: vi.fn().mockRejectedValue(new Error('edge down')),
    });

    await expect(new PingManager(accessor).ping()).rejects.toThrow('edge down');
  });
});
