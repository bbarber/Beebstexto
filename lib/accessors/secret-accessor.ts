import { createClient } from '@/lib/supabase/client';
import type { Database } from '@/lib/database.types';
import { revealSecretResponseSchema } from '@/supabase/functions/_shared/reveal-secret-dto';

/**
 * The subset of `public.secrets` this accessor reads, derived from the
 * generated {@link Database} types so it can't drift from the schema.
 */
export type Secret = Pick<
  Database['public']['Tables']['secrets']['Row'],
  'word' | 'secret_date'
>;

/** The reveal edge functions — one per latency-comparison strategy. */
export type RevealFunctionName =
  'reveal-secret' | 'reveal-secret-warm' | 'reveal-secret-pg';

/** Data-access contract for daily secrets. `SecretManager` uses this. */
export interface ISecretAccessor {
  getTodaysSecret(): Promise<Secret | null>;
  getTodaysSecretViaFunction(name: RevealFunctionName): Promise<Secret | null>;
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

  /**
   * Fetch today's secret via one of the reveal edge functions instead of
   * querying PostgREST directly — same data, different round trip, used to
   * compare edge-function latency. The response is parsed against the shared
   * DTO so a contract drift fails loudly.
   */
  async getTodaysSecretViaFunction(
    name: RevealFunctionName,
  ): Promise<Secret | null> {
    const supabase = createClient();
    const { data, error } = await supabase.functions.invoke(name);
    if (error) throw error;

    const parsed = revealSecretResponseSchema.parse(data);
    if (parsed.word === null || parsed.secretDate === null) return null;
    return { word: parsed.word, secret_date: parsed.secretDate };
  }
}
