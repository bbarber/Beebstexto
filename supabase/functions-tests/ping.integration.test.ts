import { describe, expect, it } from 'vitest';
import { createClient } from '@/lib/supabase/client';
import { pingResponseSchema } from '@/supabase/functions/_shared/ping-dto';

/**
 * Black-box tests for the `ping` edge function over HTTP. It has no data
 * access, so the risks are just the JWT gate and the wire contract.
 */
describe('ping edge function (integration)', () => {
  it('rejects a call with no JWT at all with 401 (verify_jwt)', async () => {
    // Bypass supabase-js (which always attaches the publishable key) to prove
    // the gateway's JWT check: a bare request must be rejected.
    const res = await fetch(
      `${process.env.NEXT_PUBLIC_SUPABASE_URL}/functions/v1/ping`,
      { method: 'POST' },
    );
    expect(res.status).toBe(401);
  });

  it('answers pong to an anonymous caller', async () => {
    const supabase = createClient();
    await supabase.auth.signOut(); // guarantee anon, not a prior session

    const { data, error } = await supabase.functions.invoke('ping');
    expect(error).toBeNull();

    // The shared-DTO parse is the wire-contract test.
    expect(pingResponseSchema.parse(data)).toEqual({ message: 'pong' });
  });
});
