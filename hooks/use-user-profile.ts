'use client';

import { useEffect, useState } from 'react';
import { userManager } from '@/lib/managers/user-manager';
import type { UserProfile } from '@/lib/accessors/user-accessor';

export interface UseUserProfileResult {
  profile: UserProfile | null;
  loading: boolean;
  error: Error | null;
}

/**
 * Fetch the current user's profile via the {@link userManager}. Keeps Supabase
 * (and all data-access detail) out of components — they just consume this hook.
 */
export function useUserProfile(): UseUserProfileResult {
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<Error | null>(null);

  useEffect(() => {
    let active = true;
    userManager
      .getUserProfile()
      .then((result) => {
        if (active) setProfile(result);
      })
      .catch((err) => {
        if (active) {
          setError(
            err instanceof Error ? err : new Error('Failed to load profile'),
          );
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  return { profile, loading, error };
}
