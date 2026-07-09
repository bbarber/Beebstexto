#!/usr/bin/env node
// One-off: embed every BASE word in public.words with all-MiniLM-L6-v2
// (384-dim, mean-pooled, L2-normalized) running locally via transformers.js,
// and upsert the vectors through the service-role client.
//
//   node scripts/embed-words.ts             # local Docker stack (default)
//   SUPABASE_URL=... SUPABASE_SERVICE_ROLE_KEY=... \
//     node scripts/embed-words.ts --remote  # hosted project (explicit opt-in)
//
// Idempotent: only rows with embedding IS NULL are processed, so it can be
// re-run after adding words. Non-base words are skipped by design — guesses
// resolve to their base before scoring, and a CHECK constraint enforces that
// non-base rows never carry an embedding.

import { spawnSync } from 'node:child_process';
import { createClient } from '@supabase/supabase-js';
import { pipeline } from '@huggingface/transformers';

const MODEL = 'Xenova/all-MiniLM-L6-v2';
const EMBED_BATCH = 64;

function fail(msg: string): never {
  console.error(`\nERROR: ${msg}`);
  process.exit(1);
}

// --- credentials -----------------------------------------------------------
let url = process.env.SUPABASE_URL;
let serviceRole = process.env.SUPABASE_SERVICE_ROLE_KEY;
if (!url || !serviceRole) {
  // Default: read the local Docker stack's credentials from `supabase status`
  // (same approach as scripts/test-integration.mjs).
  const status = spawnSync(
    'npx',
    [
      'supabase',
      'status',
      '-o',
      'env',
      '--override-name',
      'api.url=URL',
      '--override-name',
      'auth.service_role_key=KEY',
    ],
    { encoding: 'utf8', shell: false },
  );
  url = /^URL="?([^"\n]*)"?$/m.exec(status.stdout ?? '')?.[1];
  serviceRole = /^KEY="?([^"\n]*)"?$/m.exec(status.stdout ?? '')?.[1];
  if (!url || !serviceRole) {
    fail(
      'Could not read local credentials. Is the stack up? (pnpm run db:start)',
    );
  }
}

// Service-role key bypasses RLS — refuse non-local targets unless the caller
// explicitly opted in with --remote.
const host = new URL(url).hostname;
const isLocal = ['127.0.0.1', 'localhost', '::1'].includes(host);
if (!isLocal && !process.argv.includes('--remote')) {
  fail(
    `Refusing to run against non-local Supabase (${url}) without --remote.\n` +
      'Pass --remote (with SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY set) to target a hosted project.',
  );
}
console.log(`Target: ${url}${isLocal ? ' (local)' : ' (REMOTE)'}`);

const admin = createClient(url, serviceRole, {
  auth: { autoRefreshToken: false, persistSession: false },
});

// --- collect base words still needing a vector ------------------------------
type Row = { id: number; word: string; rank: number };
const pending: Row[] = [];
for (let from = 0; ; from += 1000) {
  const { data, error } = await admin
    .from('words')
    .select('id, word, rank')
    .is('base_word_id', null)
    .is('embedding', null)
    .order('id')
    .range(from, from + 999);
  if (error) fail(error.message);
  pending.push(...(data as Row[]));
  if (!data || data.length < 1000) break;
}
if (pending.length === 0) {
  console.log('Nothing to embed — all base words already have vectors.');
  process.exit(0);
}
console.log(`Embedding ${pending.length} base words with ${MODEL} …`);

// --- embed + upsert ---------------------------------------------------------
const extractor = await pipeline('feature-extraction', MODEL);

const started = Date.now();
for (let i = 0; i < pending.length; i += EMBED_BATCH) {
  const batch = pending.slice(i, i + EMBED_BATCH);
  const output = await extractor(
    batch.map((r) => r.word),
    { pooling: 'mean', normalize: true },
  );
  const vectors = output.tolist() as number[][];

  const { error } = await admin.from('words').upsert(
    batch.map((row, j) => ({
      id: row.id,
      word: row.word,
      rank: row.rank,
      embedding: JSON.stringify(vectors[j]),
    })),
    { onConflict: 'id' },
  );
  if (error)
    fail(`Upsert failed at batch ${i / EMBED_BATCH}: ${error.message}`);

  const done = i + batch.length;
  if (done % 3200 === 0 || done === pending.length) {
    const rate = done / ((Date.now() - started) / 1000);
    console.log(`  ${done}/${pending.length} (${rate.toFixed(0)} words/s)`);
  }
}

// --- verify ------------------------------------------------------------------
const { count: embedded } = await admin
  .from('words')
  .select('*', { count: 'exact', head: true })
  .not('embedding', 'is', null);
const { count: bases } = await admin
  .from('words')
  .select('*', { count: 'exact', head: true })
  .is('base_word_id', null);
console.log(`\nDone. base words: ${bases}, embedded: ${embedded}`);
if (embedded !== bases) fail('Mismatch: some base words are missing vectors.');
