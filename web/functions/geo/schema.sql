-- GEO on Cloudflare D1 (binding GEO_DB). Apply once: npx wrangler d1 execute geosavjet-geo --remote --file=functions/geo/schema.sql
-- Safe to run again. Nothing here holds an IP address or a visitor id: counters use a hash of IP + day.

-- quota counters (limits.ts): one atomic UPDATE per count; rows past `expires` are ignored and purged lazily
CREATE TABLE IF NOT EXISTS counters (
  key     TEXT PRIMARY KEY,
  n       INTEGER NOT NULL,
  expires INTEGER NOT NULL            -- unix seconds
);

-- answer archive (answers.ts): only answers that passed finish(); `question` is the masked question text
CREATE TABLE IF NOT EXISTS answers (
  key            TEXT PRIMARY KEY,    -- sha256(CACHE_VERSION | SOURCE_VERSION | section | crop | municipality | normalised question)
  source_version TEXT NOT NULL,
  section        TEXT NOT NULL,
  question       TEXT NOT NULL,
  answer_json    TEXT NOT NULL,
  emb            TEXT,                -- base64 of the int8 unit vector of the question (semantic cache), NULL without the AI binding
  created        INTEGER NOT NULL,    -- unix seconds
  expires        INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS answers_section ON answers (section, source_version);

-- "one request calls the model for a key": INSERT OR IGNORE, a row older than 20 s is stale
CREATE TABLE IF NOT EXISTS locks (
  key     TEXT PRIMARY KEY,
  started INTEGER NOT NULL            -- unix milliseconds
);

-- semantic cache, log-only mode: what would have been served, never served yet
CREATE TABLE IF NOT EXISTS semantic_log (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  at         INTEGER NOT NULL,        -- unix seconds
  section    TEXT NOT NULL,
  question   TEXT NOT NULL,
  matched    TEXT NOT NULL,           -- the stored question it came close to
  similarity REAL NOT NULL,
  entities   INTEGER NOT NULL,        -- 1 when crops, places and numbers agree
  would_hit  INTEGER NOT NULL         -- 1 when similarity >= threshold and the guard passes
);
