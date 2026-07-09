import postgres, { type Sql } from 'postgres';
import { env } from '@/lib/env';
import type { ParsedPuzzleId } from '@/lib/utilities/game-rules-utility';
import type { GuessResult } from '@/lib/accessors/puzzle-accessor';

/**
 * Random-mode secrets come from this frequency window — the same recipe as
 * the daily generator (common enough to know, rare enough to be interesting).
 */
const RANDOM_RANK_MIN = 800;
const RANDOM_RANK_MAX = 16_000;

/**
 * Data-access contract for the server-side game vocabulary.
 * `GameServerManager` uses this.
 */
export interface IWordAccessor {
  /** Today's puzzle date (the DATABASE clock), or null when none is seeded. */
  getDailyPuzzleDate(): Promise<string | null>;
  /** How many words can be scored — the worst possible rank. */
  countScorableWords(): Promise<number>;
  /** The secret word for a puzzle, or null when the puzzle doesn't exist. */
  getSecret(ref: ParsedPuzzleId): Promise<string | null>;
  /**
   * Score a guess: resolve it to its base form and rank it by embedding
   * distance to the secret. Null when the word is unknown/unscorable OR the
   * puzzle doesn't exist — disambiguate with {@link getSecret}.
   */
  scoreGuess(ref: ParsedPuzzleId, word: string): Promise<GuessResult | null>;
  /** The word at a given similarity rank (1 = the secret). */
  getWordAtRank(ref: ParsedPuzzleId, rank: number): Promise<string | null>;
  /**
   * The words at ranks 1..count (1 = the secret), nearest first. Empty when
   * the puzzle doesn't exist.
   */
  getTopWords(ref: ParsedPuzzleId, count: number): Promise<GuessResult[]>;
}

/**
 * SERVER-ONLY accessor over the `words`/`puzzles` tables via a direct
 * Postgres connection (`SUPABASE_DB_URL`). These tables have no client grants
 * — the embeddings are the answer key — so this bypasses RLS by design and
 * must only ever be reached from `app/api/game` (which returns derived
 * results: single words and integer ranks, never vectors).
 *
 * Similarity is cosine distance (`<=>`); the embeddings are L2-normalized
 * MiniLM vectors, so cosine and euclidean order identically. Rank queries are
 * exact scans over ~35k vectors — no index needed at this scale, and an ANN
 * index couldn't serve the count-based rank anyway.
 */
export class WordAccessor implements IWordAccessor {
  private readonly sql: Sql;

  constructor(dbUrl: string | undefined = env.SUPABASE_DB_URL) {
    if (!dbUrl) {
      throw new Error(
        'SUPABASE_DB_URL is not set — the game API needs a direct database connection.',
      );
    }
    // prepare: false keeps this compatible with transaction-mode pooling
    // (Supabase's hosted pooler); locally it connects straight to Postgres.
    this.sql = postgres(dbUrl, { max: 4, prepare: false });
  }

  /** Close the pool (tests; the app lets the runtime reap it). */
  async end(): Promise<void> {
    await this.sql.end();
  }

  /**
   * The secret row (id + embedding) for a puzzle, as a subquery. Daily ids
   * are capped at the database's current date — a client-forged id for a
   * future date matches nothing. Random seeds pick deterministically via a
   * seeded md5 ordering over the candidate pool.
   */
  private secretQuery(ref: ParsedPuzzleId) {
    return ref.mode === 'daily'
      ? this.sql`
          select w.word, w.embedding
          from public.puzzles p
          join public.words w on w.id = p.word_id
          where p.puzzle_date = ${ref.date}
            and p.puzzle_date <= current_date`
      : this.sql`
          select w.word, w.embedding
          from public.words w
          where w.embedding is not null
            and w.base_word_id is null
            and w.rank between ${RANDOM_RANK_MIN} and ${RANDOM_RANK_MAX}
            and not exists (
              select 1 from public.puzzles p where p.word_id = w.id
            )
          order by md5(w.id::text || ':' || ${ref.seed}::text), w.id
          limit 1`;
  }

  async getDailyPuzzleDate(): Promise<string | null> {
    const rows = await this.sql<{ date: string }[]>`
      select puzzle_date::text as date
      from public.puzzles
      where puzzle_date = current_date`;
    return rows[0]?.date ?? null;
  }

  async countScorableWords(): Promise<number> {
    const rows = await this.sql<{ count: number }[]>`
      select count(*)::int as count
      from public.words
      where embedding is not null`;
    return rows[0].count;
  }

  async getSecret(ref: ParsedPuzzleId): Promise<string | null> {
    const rows = await this.sql<{ word: string }[]>`
      with secret as (${this.secretQuery(ref)})
      select word from secret`;
    return rows[0]?.word ?? null;
  }

  async scoreGuess(
    ref: ParsedPuzzleId,
    word: string,
  ): Promise<GuessResult | null> {
    const rows = await this.sql<{ word: string; rank: number }[]>`
      with secret as (${this.secretQuery(ref)}),
      guess as (
        select coalesce(b.word, w.word) as word,
               coalesce(b.embedding, w.embedding) as embedding
        from public.words w
        left join public.words b on b.id = w.base_word_id
        where w.word = ${word}
      )
      select
        g.word,
        (
          select count(*)::int
          from public.words x
          where x.embedding is not null
            and (x.embedding operator(extensions.<=>) s.embedding)
              < (g.embedding operator(extensions.<=>) s.embedding)
        ) + 1 as rank
      from guess g
      cross join secret s
      where g.embedding is not null`;
    return rows[0] ?? null;
  }

  async getWordAtRank(
    ref: ParsedPuzzleId,
    rank: number,
  ): Promise<string | null> {
    const rows = await this.sql<{ word: string }[]>`
      with secret as (${this.secretQuery(ref)})
      select w.word
      from public.words w
      cross join secret s
      where w.embedding is not null
      order by w.embedding operator(extensions.<=>) s.embedding, w.id
      offset ${rank - 1}
      limit 1`;
    return rows[0]?.word ?? null;
  }

  async getTopWords(
    ref: ParsedPuzzleId,
    count: number,
  ): Promise<GuessResult[]> {
    const rows = await this.sql<{ word: string }[]>`
      with secret as (${this.secretQuery(ref)})
      select w.word
      from public.words w
      cross join secret s
      where w.embedding is not null
      order by w.embedding operator(extensions.<=>) s.embedding, w.id
      limit ${count}`;
    return rows.map((row, index) => ({ word: row.word, rank: index + 1 }));
  }
}
