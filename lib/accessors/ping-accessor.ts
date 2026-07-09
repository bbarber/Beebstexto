import { createClient } from '@/lib/supabase/client';
import { pingResponseSchema } from '@/supabase/functions/_shared/ping-dto';

/** Data-access contract for the ping probe. `PingManager` uses this. */
export interface IPingAccessor {
  ping(): Promise<void>;
}

/**
 * Encapsulates the `ping` edge-function call — the only place it is invoked.
 */
export class PingAccessor implements IPingAccessor {
  /**
   * Invoke the `ping` edge function. Resolves on a valid "pong" and throws on
   * transport errors or contract drift (the response is parsed against the
   * shared DTO). Nothing is returned — the caller only cares that (and how
   * fast) the round trip completed.
   */
  async ping(): Promise<void> {
    const supabase = createClient();
    const { data, error } = await supabase.functions.invoke('ping');
    if (error) throw error;
    pingResponseSchema.parse(data);
  }
}
