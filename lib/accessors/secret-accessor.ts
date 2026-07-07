import { createClient } from '@/lib/supabase/client';
import type { Database } from '@/lib/database.types';

/**
 * The subset of `public.secrets` this accessor reads, derived from the
 * generated {@link Database} types so it can't drift from the schema.
 */
export type Secret = Pick<
  Database['public']['Tables']['secrets']['Row'],
  'word' | 'secret_date'
>;

/** Data-access contract for daily secrets. `SecretManager` uses this. */
export interface ISecretAccessor {
  getTodaysSecret(): Promise<Secret | null>;
}

/**
 * Encapsulates all Supabase access for secrets — the only place the `secrets`
 * table is queried.
 */
export class SecretAccessor implements ISecretAccessor {
  /**
   * Fetch today's secret. Deliberately unfiltered: the RLS policy already
   * restricts visibility to the row where `secret_date = current_date`, so the
   * database — not the client's clock — decides what "today" means.
   */
  async getTodaysSecret(): Promise<Secret | null> {
    const supabase = createClient();
    const { data, error } = await supabase
      .from('secrets')
      .select('word, secret_date')
      .maybeSingle();

    if (error) throw error;
    return data;
  }
}
