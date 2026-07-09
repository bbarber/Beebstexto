-- HNSW index on words.embedding (cosine ops) — the "later migration" promised
-- by create_words. The game API's top-N lookups (`getWordAtRank`'s
-- `order by w.embedding operator(extensions.<=>) s.embedding ... limit/offset`)
-- are exactly the ORDER-BY-distance shape HNSW serves, turning a full scan of
-- ~35k vectors into a graph walk.
--
-- Deliberately NOT accelerated: the count-based rank query in `scoreGuess`
-- (`count(*) where distance < guess-distance`) is an exact scan by nature —
-- no ANN index can answer "how many are closer", and that's fine at this
-- scale.
--
-- HNSW is approximate, but with ~35k L2-normalized MiniLM vectors and default
-- build parameters, recall is effectively total.

create index words_embedding_hnsw_idx
  on public.words
  using hnsw (embedding extensions.vector_cosine_ops);
