import { describe, it, expect, vi } from 'vitest';
import { UserManager } from '@/lib/managers/user-manager';
import {
  fakeAuthUtility,
  fakeUserAccessor,
  fakeUserProfile,
} from '@/lib/testing/fakes';

describe('UserManager.getUserProfile', () => {
  it('returns the profile for the authenticated user', async () => {
    const profile = fakeUserProfile({ id: 'u1', nickname: 'jsmith' });
    const getProfile = vi.fn().mockResolvedValue(profile);
    const accessor = fakeUserAccessor({ getProfile });
    const auth = fakeAuthUtility({
      getCurrentUserId: vi.fn().mockResolvedValue('u1'),
    });

    const result = await new UserManager(accessor, auth).getUserProfile();

    expect(getProfile).toHaveBeenCalledWith('u1');
    expect(result).toEqual(profile);
  });

  it('returns null and skips the accessor when no user is authenticated', async () => {
    const getProfile = vi.fn();
    const accessor = fakeUserAccessor({ getProfile });
    const auth = fakeAuthUtility(); // getCurrentUserId defaults to null

    const result = await new UserManager(accessor, auth).getUserProfile();

    expect(result).toBeNull();
    expect(getProfile).not.toHaveBeenCalled();
  });

  it('propagates accessor errors', async () => {
    const accessor = fakeUserAccessor({
      getProfile: vi.fn().mockRejectedValue(new Error('db down')),
    });
    const auth = fakeAuthUtility({
      getCurrentUserId: vi.fn().mockResolvedValue('u1'),
    });

    await expect(
      new UserManager(accessor, auth).getUserProfile(),
    ).rejects.toThrow('db down');
  });
});
