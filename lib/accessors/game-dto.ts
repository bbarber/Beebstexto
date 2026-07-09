import { z } from 'zod';

/**
 * Wire contract for `POST /api/game` — the single server-side door to the
 * `words`/`puzzles` tables (which have no client grants at all; the embedding
 * column and the daily secret are the answer key).
 *
 * One route, five actions (body discriminated on `action`). Both sides parse
 * with these schemas — the route validates requests, `GamePuzzleAccessor`
 * validates responses — so drift fails loudly.
 *
 * Semantics the server upholds (implemented by `GameServerManager` +
 * `WordAccessor`, pure rules in `lib/utilities/game-rules-utility.ts`):
 * - `start` (daily): the SERVER decides which date is "today" (its clock, not
 *   the client's) and answers with that puzzle. `number` is the 1-based count
 *   since the first seeded puzzle (2026-07-09 = #1). `totalWords` is the count
 *   of embedded base words — the worst possible rank.
 * - `start` (random): `seed` maps deterministically to a secret (same seed =
 *   same puzzle forever), drawn from embedded base words in a mid-frequency
 *   window, excluding daily secrets so no seed leaks a future daily answer.
 * - `guess`: resolve the raw word to its base form via `words.base_word_id`
 *   (e.g. "running" -> "run") and score THAT. The response echoes the base
 *   form, not the input. `rank` is 1 + the number of embedded base words
 *   whose embedding is nearer the secret's than the guess's (rank 1 = the
 *   secret itself). A word absent from the vocabulary is `recognized: false`.
 * - `hint`: the word at rank `max(2, min(300, floor(bestRank / 2)))`, or rank
 *   300 when `bestRank` is null — never rank 1.
 * - `reveal`: the secret (rank 1), for give-up.
 * - `closest`: the `count` (default 100) nearest words to the secret, rank 1
 *   (the secret itself) first — intended for the end-of-game reveal.
 *
 * `puzzleId` is issued by the server in `start` responses and echoed back
 * verbatim by later actions; clients treat it as opaque. Daily ids for future
 * dates are rejected — no time travel.
 */

export const gameRequestSchema = z.discriminatedUnion('action', [
  z.object({
    action: z.literal('start'),
    mode: z.enum(['daily', 'random']),
    /** Required when mode is 'random'; ignored for 'daily'. */
    seed: z.number().int().nonnegative().optional(),
  }),
  z.object({
    action: z.literal('guess'),
    puzzleId: z.string().min(1),
    /** Raw player input, already trimmed/lowercased by the client. */
    word: z.string().min(1),
  }),
  z.object({
    action: z.literal('hint'),
    puzzleId: z.string().min(1),
    /** The caller's best (lowest) rank so far, or null before any guess. */
    bestRank: z.number().int().positive().nullable(),
  }),
  z.object({
    action: z.literal('reveal'),
    puzzleId: z.string().min(1),
  }),
  z.object({
    action: z.literal('closest'),
    puzzleId: z.string().min(1),
    /** How many words to return (rank 1..count). Defaults to 100. */
    count: z.number().int().min(1).max(500).optional(),
  }),
]);

export type GameRequest = z.infer<typeof gameRequestSchema>;

/** A scored word: the BASE form and its similarity rank (1 = the secret). */
const scoredWordSchema = z.object({
  word: z.string().min(1),
  rank: z.number().int().positive(),
});

export const gameStartResponseSchema = z.object({
  puzzleId: z.string().min(1),
  mode: z.enum(['daily', 'random']),
  number: z.number().int().positive(),
  totalWords: z.number().int().positive(),
});

export const gameGuessResponseSchema = z.discriminatedUnion('recognized', [
  z.object({ recognized: z.literal(true), guess: scoredWordSchema }),
  z.object({ recognized: z.literal(false) }),
]);

export const gameHintResponseSchema = z.object({ hint: scoredWordSchema });

export const gameRevealResponseSchema = z.object({ secret: scoredWordSchema });

export const gameClosestResponseSchema = z.object({
  closest: z.array(scoredWordSchema),
});

export type GameStartResponse = z.infer<typeof gameStartResponseSchema>;
export type GameGuessResponse = z.infer<typeof gameGuessResponseSchema>;
export type GameHintResponse = z.infer<typeof gameHintResponseSchema>;
export type GameRevealResponse = z.infer<typeof gameRevealResponseSchema>;
export type GameClosestResponse = z.infer<typeof gameClosestResponseSchema>;
