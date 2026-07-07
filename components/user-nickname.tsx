'use client';

import { useUserProfile } from '@/hooks/use-user-profile';

/** Renders the current user's nickname (client-side, via the useUserProfile hook). */
export function UserNickname() {
  const { profile, loading, error } = useUserProfile();

  if (loading) return <>…</>;
  if (error) return <>(could not load profile)</>;
  return <>{profile?.nickname ?? '(no nickname set)'}</>;
}
