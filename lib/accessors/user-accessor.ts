import { createClient } from '@/lib/supabase/client';
import type { Database } from '@/lib/database.types';

/**
 * The subset of `public.userprofiles` this accessor reads, derived from the
 * generated {@link Database} types so it can't drift from the schema.
 */
export type UserProfile = Pick<
  Database['public']['Tables']['userprofiles']['Row'],
  'id' | 'nickname' | 'can_chat'
>;

/** Data-access contract for user profiles. `UserManager` uses this. */
export interface IUserAccessor {
  getProfile(userId: string): Promise<UserProfile | null>;
}

/**
 * Encapsulates all Supabase access for user profiles — the only place the
 * `userprofiles` table is queried.
 */
export class UserAccessor implements IUserAccessor {
  async getProfile(userId: string): Promise<UserProfile | null> {
    const supabase = createClient();
    const { data, error } = await supabase
      .from('userprofiles')
      .select('id, nickname, can_chat')
      .eq('id', userId)
      .maybeSingle();

    if (error) throw error;
    return data;
  }
}
