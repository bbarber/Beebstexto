import { z } from 'zod';

/**
 * Wire contract for the `reveal-secret` edge function. No request DTO — the
 * function takes no input; RLS decides which row (today's) the caller may see.
 * Both the function and the app parse responses with this schema.
 */
export const revealSecretResponseSchema = z.object({
  /** Today's word, or null when nothing is scheduled for today. */
  word: z.string().nullable(),
  /** ISO date (yyyy-mm-dd) of the revealed word, or null. */
  secretDate: z.string().nullable(),
});

export type RevealSecretResponse = z.infer<typeof revealSecretResponseSchema>;
