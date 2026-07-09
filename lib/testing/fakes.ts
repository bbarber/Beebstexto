import { vi } from 'vitest';
import type { IAuthUtility } from '@/lib/utilities/auth-utility';
import type { IUserAccessor, UserProfile } from '@/lib/accessors/user-accessor';
import type { ISecretAccessor, Secret } from '@/lib/accessors/secret-accessor';
import type { IPingAccessor } from '@/lib/accessors/ping-accessor';

/**
 * Shared unit-test fakes: service-mock factories and bogus data builders. Import
 * these from `*.test.ts` files so manager/hook tests inject consistent fakes
 * instead of hand-rolling them. (For real-Supabase integration tests, see
 * `supabase-test.ts` instead.)
 */

/** A fake auth utility with every method stubbed. Override per test. */
export function fakeAuthUtility(
  overrides: Partial<IAuthUtility> = {},
): IAuthUtility {
  return {
    getCurrentUserId: vi.fn().mockResolvedValue(null),
    signInWithPassword: vi.fn().mockResolvedValue(undefined),
    signUp: vi.fn().mockResolvedValue(undefined),
    resetPasswordForEmail: vi.fn().mockResolvedValue(undefined),
    updatePassword: vi.fn().mockResolvedValue(undefined),
    signOut: vi.fn().mockResolvedValue(undefined),
    ...overrides,
  };
}

/** A fake user accessor. Override per test. */
export function fakeUserAccessor(
  overrides: Partial<IUserAccessor> = {},
): IUserAccessor {
  return {
    getProfile: vi.fn().mockResolvedValue(null),
    ...overrides,
  };
}

/** Build a bogus user profile for tests. */
export function fakeUserProfile(
  overrides: Partial<UserProfile> = {},
): UserProfile {
  return { id: 'user-1', nickname: 'jsmith', ...overrides };
}

/** A fake secret accessor. Override per test. */
export function fakeSecretAccessor(
  overrides: Partial<ISecretAccessor> = {},
): ISecretAccessor {
  return {
    getTodaysSecret: vi.fn().mockResolvedValue(null),
    getTodaysSecretViaFunction: vi.fn().mockResolvedValue(null),
    ...overrides,
  };
}

/** Build a bogus secret for tests. */
export function fakeSecret(overrides: Partial<Secret> = {}): Secret {
  return { word: 'lantern', secret_date: '2026-07-07', ...overrides };
}

/** A fake ping accessor. Override per test. */
export function fakePingAccessor(
  overrides: Partial<IPingAccessor> = {},
): IPingAccessor {
  return {
    ping: vi.fn().mockResolvedValue(undefined),
    ...overrides,
  };
}
