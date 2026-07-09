import {
  defaultPuzzleAccessor,
  type GuessResult,
  type IPuzzleAccessor,
  type Puzzle,
} from '@/lib/accessors/puzzle-accessor';

/** Full state of one game. Immutable — every action returns a new state. */
export interface GameState {
  puzzle: Puzzle;
  /** Guesses in the order they were made. */
  guesses: GuessResult[];
  /** The most recent guess, highlighted in the UI. */
  lastGuess: GuessResult | null;
  hintsUsed: number;
  gaveUp: boolean;
}

/** Outcome of a guess or hint: a new state, or a user-facing rejection. */
export type GuessOutcome =
  { ok: true; state: GameState } | { ok: false; message: string };

/** Proximity tier for a rank — drives the guess-row bar color. */
export type RankTier = 'hot' | 'warm' | 'cold';

const HOT_RANK_MAX = 300;
const WARM_RANK_MAX = 1500;

/**
 * Orchestrates gameplay: starting/restoring games, validating and scoring
 * guesses, hints, and give-up. Holds no state itself — the hook owns the
 * current {@link GameState} and threads it through. Dependencies are injected,
 * defaulting to the real implementations.
 */
export class GameManager {
  constructor(
    private readonly accessor: IPuzzleAccessor = defaultPuzzleAccessor(),
  ) {}

  /** Start today's daily game (fresh, no guesses). */
  async startDailyGame(dateIso: string): Promise<GameState> {
    return freshState(await this.accessor.getDailyPuzzle(dateIso));
  }

  /** Start a random game for a seed (fresh, no guesses). */
  async startRandomGame(seed: number): Promise<GameState> {
    return freshState(await this.accessor.getRandomPuzzle(seed));
  }

  /**
   * Validate, normalize, and score a raw guess. Rejections (empty input,
   * multiple words, non-letters, duplicates) come back as `{ ok: false }`
   * with a message to show the player; accessor failures still throw.
   */
  async submitGuess(state: GameState, rawGuess: string): Promise<GuessOutcome> {
    if (isFinished(state)) {
      return { ok: false, message: 'This game is already finished.' };
    }

    const word = rawGuess.trim().toLowerCase();
    if (word.length === 0) {
      return { ok: false, message: 'Type a word to guess.' };
    }
    if (/\s/.test(word)) {
      return { ok: false, message: 'One word at a time.' };
    }
    if (!/^[\p{L}-]+$/u.test(word)) {
      return { ok: false, message: 'Letters only, please.' };
    }

    // Repeat guesses aren't an error — just re-pin the earlier result.
    const existing = state.guesses.find((g) => g.word === word);
    if (existing) {
      return { ok: true, state: { ...state, lastGuess: existing } };
    }

    const guess = await this.accessor.scoreGuess(state.puzzle.id, word);
    if (guess === null) {
      return { ok: false, message: `I don’t know the word “${word}”.` };
    }

    // Scoring resolves to the base form ("running" -> "run"), which may
    // collide with an earlier guess even when the raw input didn't — same
    // treatment: surface the existing result instead of a new row.
    const asBase = state.guesses.find((g) => g.word === guess.word);
    if (asBase) {
      return { ok: true, state: { ...state, lastGuess: asBase } };
    }

    return {
      ok: true,
      state: { ...state, guesses: [...state.guesses, guess], lastGuess: guess },
    };
  }

  /**
   * Reveal a word ranked better than the player's current best. Refused when
   * the player is already within a whisker of the answer (best rank ≤ 2).
   */
  async requestHint(state: GameState): Promise<GuessOutcome> {
    if (isFinished(state)) {
      return { ok: false, message: 'This game is already finished.' };
    }

    const best = bestRank(state);
    if (best !== null && best <= 2) {
      return { ok: false, message: "You're too close for a hint!" };
    }

    const hint = await this.accessor.getHint(state.puzzle.id, best);
    const next = state.guesses.some((g) => g.word === hint.word)
      ? { ...state, lastGuess: hint }
      : { ...state, guesses: [...state.guesses, hint], lastGuess: hint };
    return { ok: true, state: { ...next, hintsUsed: state.hintsUsed + 1 } };
  }

  /** Concede: reveal the secret and mark the game lost. */
  async giveUp(state: GameState): Promise<GameState> {
    const secret = await this.accessor.revealSecret(state.puzzle.id);
    const guesses = state.guesses.some((g) => g.rank === 1)
      ? state.guesses
      : [...state.guesses, secret];
    return { ...state, guesses, lastGuess: secret, gaveUp: true };
  }

  /**
   * The `count` (default 100) nearest words to the secret, rank 1 (the
   * secret itself) first — the end-of-game reveal list.
   */
  async getClosestWords(state: GameState, count = 100): Promise<GuessResult[]> {
    return this.accessor.getClosestWords(state.puzzle.id, count);
  }

  /** Rebuild a state from persisted fields (localStorage resume). */
  restoreGame(
    puzzle: Puzzle,
    saved: Pick<GameState, 'guesses' | 'hintsUsed' | 'gaveUp' | 'lastGuess'>,
  ): GameState {
    return { puzzle, ...saved };
  }

  /** Shareable summary — never includes the words themselves. */
  buildShareText(state: GameState): string {
    const label =
      state.puzzle.mode === 'daily'
        ? `#${state.puzzle.number}`
        : `random #${state.puzzle.number}`;
    const outcome = isWon(state)
      ? `solved in ${state.guesses.length} guesses`
      : `gave up after ${state.guesses.length - 1} guesses`;
    const hints = state.hintsUsed > 0 ? ` (${state.hintsUsed} hints)` : '';

    const tallies = state.guesses.reduce(
      (acc, g) => {
        acc[rankTier(g.rank)] += 1;
        return acc;
      },
      { hot: 0, warm: 0, cold: 0 },
    );
    return [
      `Beebstexto ${label} — ${outcome}${hints}`,
      `🟩 ${tallies.hot}  🟨 ${tallies.warm}  🟥 ${tallies.cold}`,
    ].join('\n');
  }
}

function freshState(puzzle: Puzzle): GameState {
  return { puzzle, guesses: [], lastGuess: null, hintsUsed: 0, gaveUp: false };
}

/** The player's best (lowest) rank so far, or null before any guess. */
export function bestRank(state: GameState): number | null {
  return state.guesses.length === 0
    ? null
    : Math.min(...state.guesses.map((g) => g.rank));
}

/** Won means the secret was guessed, not revealed by giving up. */
export function isWon(state: GameState): boolean {
  return !state.gaveUp && state.guesses.some((g) => g.rank === 1);
}

/** Finished means won or conceded — no more guesses accepted. */
export function isFinished(state: GameState): boolean {
  return state.gaveUp || isWon(state);
}

/** Bucket a rank into the proximity tier that colors its bar. */
export function rankTier(rank: number): RankTier {
  if (rank <= HOT_RANK_MAX) return 'hot';
  if (rank <= WARM_RANK_MAX) return 'warm';
  return 'cold';
}

/**
 * Bar width (1–100) for a rank: logarithmic, so early progress is visible
 * and the bar only fills as the guess gets genuinely close.
 */
export function rankBarPercent(rank: number, totalWords: number): number {
  if (rank <= 1) return 100;
  const closeness = 1 - Math.log(rank) / Math.log(Math.max(totalWords, 2));
  return Math.max(1, Math.round(closeness * 100));
}

/** Shared instance wired with the real (currently fake-data) accessor. */
export const gameManager = new GameManager();
