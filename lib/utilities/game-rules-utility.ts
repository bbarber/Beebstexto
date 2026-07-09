/**
 * Pure gameplay rules shared by the game API's server manager (and its
 * tests): puzzle-id codec, daily numbering, and hint difficulty. No I/O.
 */

/** The first seeded daily puzzle — puzzle #1. */
export const DAILY_EPOCH_ISO = '2026-07-09';

/**
 * The easiest hint the server hands out: with no useful best rank to halve,
 * the hint is the word at this rank.
 */
export const HINT_STARTER_RANK = 300;

const MS_PER_DAY = 86_400_000;

/** A validated, decomposed puzzle id. */
export type ParsedPuzzleId =
  { mode: 'daily'; date: string } | { mode: 'random'; seed: number };

/**
 * Parse a server-issued puzzle id (`daily:yyyy-mm-dd` / `random:<seed>`).
 * Returns null for anything malformed — ids come back from clients, so this
 * is input validation, not just deserialization.
 */
export function parsePuzzleId(id: string): ParsedPuzzleId | null {
  const daily = /^daily:(\d{4}-\d{2}-\d{2})$/.exec(id);
  if (daily && !Number.isNaN(Date.parse(`${daily[1]}T00:00:00Z`))) {
    return { mode: 'daily', date: daily[1] };
  }
  const random = /^random:(\d{1,9})$/.exec(id);
  if (random) return { mode: 'random', seed: Number(random[1]) };
  return null;
}

/** 1-based daily puzzle number: {@link DAILY_EPOCH_ISO} is #1. */
export function dailyPuzzleNumber(dateIso: string): number {
  const diff =
    Date.parse(`${dateIso}T00:00:00Z`) -
    Date.parse(`${DAILY_EPOCH_ISO}T00:00:00Z`);
  return Math.floor(diff / MS_PER_DAY) + 1;
}

/**
 * The rank the next hint should reveal: half the caller's best rank, but
 * never easier than {@link HINT_STARTER_RANK} (the no-progress starter) and
 * never rank 1 — a hint must not hand over the secret.
 */
export function hintTargetRank(bestRank: number | null): number {
  if (bestRank === null) return HINT_STARTER_RANK;
  return Math.max(2, Math.min(HINT_STARTER_RANK, Math.floor(bestRank / 2)));
}
