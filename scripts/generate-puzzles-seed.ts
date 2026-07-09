#!/usr/bin/env node
// One-off generator: pick 365 daily-puzzle secret words and emit the seed SQL
// for the `puzzles` table.
//
//   node scripts/generate-puzzles-seed.ts [--sample] > seed.sql
//
// Selection recipe ("fun words to guess"):
//   - BASE words only (lemmas — guesses resolve to these)
//   - frequency rank 800..16000: common enough that players know them,
//     rare enough to be interesting; also excludes function words ("yes",
//     "the") which are all ultra-common
//   - 3+ letters
//   - WordNet says noun AND NOT verb AND NOT adjective — kills "can", "do",
//     "run", "utmost" while keeping concrete nouns like "volcano", "hotdog"
//   - not a proper noun: WordNet lemmas preserve capitalization and senses
//     are frequency-ordered, so a word whose DOMINANT noun sense is
//     capitalized ("berlin" -> Berlin, "rupert" -> Rupert) is dropped, while
//     common nouns with an incidental name sense ("coward" -> coward) stay
//   - not on the profanity denylist (scripts/data/profanity-en.txt, LDNOOBW)
//   - deterministic seeded shuffle, first 365 win — re-rolling the list is
//     just changing SEED and regenerating
//
// Reads candidates from the LOCAL database (the words table is the source of
// truth for base-ness and rank). Run after the words migration is applied.

import { readFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import path from 'node:path';
import { createClient } from '@supabase/supabase-js';
import WordPOS from 'wordpos';

const RANK_MIN = 800;
const RANK_MAX = 16000;
const DAYS = 365;
const START_DATE = '2026-07-09';
const SEED = 20260709;

function fail(msg: string): never {
  console.error(`\nERROR: ${msg}`);
  process.exit(1);
}

// Local stack credentials (same approach as scripts/embed-words.ts).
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
const url = /^URL="?([^"\n]*)"?$/m.exec(status.stdout ?? '')?.[1];
const key = /^KEY="?([^"\n]*)"?$/m.exec(status.stdout ?? '')?.[1];
if (!url || !key) fail('Could not read local credentials (pnpm run db:start).');
if (!['127.0.0.1', 'localhost', '::1'].includes(new URL(url).hostname)) {
  fail(`Refusing non-local Supabase: ${url} — this generator is local-only.`);
}
const admin = createClient(url, key, {
  auth: { autoRefreshToken: false, persistSession: false },
});

// Candidates: base words in the rank window.
const candidates: { word: string; rank: number }[] = [];
for (let from = 0; ; from += 1000) {
  const { data, error } = await admin
    .from('words')
    .select('word, rank')
    .is('base_word_id', null)
    .gte('rank', RANK_MIN)
    .lte('rank', RANK_MAX)
    .order('rank')
    .range(from, from + 999);
  if (error) fail(error.message);
  candidates.push(...(data as { word: string; rank: number }[]));
  if (!data || data.length < 1000) break;
}

const profanity = new Set(
  readFileSync(
    path.join(import.meta.dirname, 'data', 'profanity-en.txt'),
    'utf8',
  )
    .split('\n')
    .map((w) => w.trim())
    .filter(Boolean),
);

const wordpos = new WordPOS();
const nouns: { word: string; rank: number }[] = [];
for (const c of candidates) {
  if (c.word.length < 3 || profanity.has(c.word)) continue;
  const [isNoun, isVerb, isAdjective] = await Promise.all([
    wordpos.isNoun(c.word),
    wordpos.isVerb(c.word),
    wordpos.isAdjective(c.word),
  ]);
  if (!isNoun || isVerb || isAdjective) continue;

  // Proper-noun check on the dominant (first, most frequent) noun sense.
  const senses = await wordpos.lookupNoun(c.word);
  if (senses.length === 0) continue;
  const lemma = senses[0].synonyms.find(
    (s: string) => s.toLowerCase() === c.word,
  );
  if (!lemma || lemma[0] !== lemma[0].toLowerCase()) continue;

  nouns.push(c);
}

// Deterministic shuffle (mulberry32) so the migration is reproducible.
function mulberry32(seed: number) {
  return () => {
    seed |= 0;
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const rand = mulberry32(SEED);
for (let i = nouns.length - 1; i > 0; i--) {
  const j = Math.floor(rand() * (i + 1));
  [nouns[i], nouns[j]] = [nouns[j], nouns[i]];
}
const picks = nouns.slice(0, DAYS);
if (picks.length < DAYS)
  fail(`Only ${picks.length} candidates survived filtering.`);

if (process.argv.includes('--sample')) {
  console.error(`candidates in rank window: ${candidates.length}`);
  console.error(`noun-only survivors:       ${nouns.length}`);
  console.error(`\nfirst 30 picks (day 1 = ${START_DATE}):`);
  for (let i = 0; i < 30; i++) {
    console.error(
      `  day ${String(i + 1).padStart(3)}: ${picks[i].word} (rank ${picks[i].rank})`,
    );
  }
  process.exit(0);
}

// Emit SQL: (date, word) pairs joined to words for the id — resilient to id
// differences between environments.
const lines: string[] = [];
lines.push(
  '-- Generated by scripts/generate-puzzles-seed.ts — do not edit by hand.',
);
lines.push('insert into public.puzzles (puzzle_date, word_id)');
lines.push('select m.puzzle_date::date, w.id');
lines.push('from (values');
lines.push(
  picks
    .map((p, i) => {
      const d = new Date(`${START_DATE}T00:00:00Z`);
      d.setUTCDate(d.getUTCDate() + i);
      return `('${d.toISOString().slice(0, 10)}', '${p.word}')`;
    })
    .join(',\n'),
);
lines.push(') as m(puzzle_date, word)');
lines.push('join public.words w on w.word = m.word;');
console.log(lines.join('\n'));
