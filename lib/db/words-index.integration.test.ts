import { afterAll, describe, expect, it } from 'vitest';
import postgres from 'postgres';

/**
 * Integration test for the `words_embedding_hnsw_idx` migration. The index is
 * pure structure — no RLS/trigger behavior to exercise — but a dropped or
 * renamed index would silently regress every game lookup back to full scans,
 * so this asserts the catalog directly:
 *
 *   - the index exists on `public.words` in `pg_indexes`
 *   - its definition actually uses the `hnsw` access method (a plain btree
 *     under the same name would satisfy an existence check but do nothing
 *     for ORDER-BY-distance queries)
 *
 * PostgREST can't read `pg_indexes`, so this connects straight to Postgres
 * via `SUPABASE_DB_URL` (exported by `pnpm run test:integration`).
 */
describe('words embedding HNSW index (integration)', () => {
  const dbUrl = process.env.SUPABASE_DB_URL;
  if (!dbUrl) {
    throw new Error(
      'SUPABASE_DB_URL missing — run via `pnpm run test:integration`.',
    );
  }
  const sql = postgres(dbUrl, { max: 1, prepare: false });

  afterAll(async () => {
    await sql.end();
  });

  it('exists on public.words and uses hnsw', async () => {
    const rows = await sql<{ indexdef: string }[]>`
      select indexdef
      from pg_indexes
      where schemaname = 'public'
        and tablename = 'words'
        and indexname = 'words_embedding_hnsw_idx'`;

    expect(rows).toHaveLength(1);
    expect(rows[0].indexdef).toContain('hnsw');
  });
});
