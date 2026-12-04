-- E-mail notifications on Cloudflare D1 (binding MAIL_DB). Safe to run again.
-- Apply once: npx wrangler d1 execute geosavjet-mail --remote --file=functions/mail/schema.sql
-- No IP address and no readable token is stored. Unsubscribing deletes the row.

CREATE TABLE IF NOT EXISTS subs (
  id            TEXT PRIMARY KEY,
  email         TEXT NOT NULL,
  confirm_hash  TEXT NOT NULL UNIQUE,   -- sha256 of the token in the confirmation mail; "used:<id>" once confirmed
  manage_hash   TEXT NOT NULL UNIQUE,   -- sha256 of the token in every later mail (unsubscribe, interval)
  crop_id       TEXT NOT NULL,
  slug          TEXT NOT NULL,
  lon           REAL NOT NULL,          -- rounded to 4 decimals, about 11 m
  lat           REAL NOT NULL,
  name          TEXT,                   -- optional parcel name
  interval_days INTEGER NOT NULL CHECK (interval_days BETWEEN 1 AND 90),
  danger        INTEGER NOT NULL CHECK (danger IN (0, 1)),
  created       INTEGER NOT NULL,       -- unix seconds
  confirmed     INTEGER,                -- unix seconds; NULL = no consent yet, no report, the row expires after 48 h
  last_report   INTEGER,                -- unix seconds
  last_try      INTEGER,                -- unix seconds of the last report attempt: a row that keeps failing goes to the back
  danger_try    INTEGER                 -- the same for a danger mail that failed
);
CREATE INDEX IF NOT EXISTS subs_email ON subs (email);

-- one danger mail per hazard and date; rows go with the subscription or when the date has passed
CREATE TABLE IF NOT EXISTS danger_log (
  sub_id TEXT NOT NULL,
  hazard TEXT NOT NULL,
  date   TEXT NOT NULL,                 -- local date YYYY-MM-DD
  PRIMARY KEY (sub_id, hazard, date)
);

-- abuse caps (src/agent/server/limits.ts); keys are keyed hashes (HMAC) of IP or address, never the value itself
CREATE TABLE IF NOT EXISTS counters (
  key     TEXT PRIMARY KEY,
  n       INTEGER NOT NULL,
  expires INTEGER NOT NULL
);

-- local development only (MAIL_MODE=outbox on localhost): mails land here and nothing is sent. Stays empty in production.
CREATE TABLE IF NOT EXISTS outbox (
  id   INTEGER PRIMARY KEY AUTOINCREMENT,
  at   INTEGER NOT NULL,
  mail TEXT NOT NULL                    -- JSON {to, subject, text, html, headers}
);
