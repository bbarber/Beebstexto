import { z } from 'zod';

/**
 * Wire contract for the `ping` edge function. No request DTO — ping takes no
 * input. Both the function and the app parse responses with this schema.
 */
export const pingResponseSchema = z.object({
  message: z.literal('pong'),
});

export type PingResponse = z.infer<typeof pingResponseSchema>;
