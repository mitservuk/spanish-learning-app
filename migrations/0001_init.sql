-- Día a día: initial schema

CREATE TABLE IF NOT EXISTS scenarios (
  id           TEXT PRIMARY KEY,
  title        TEXT NOT NULL,
  title_es     TEXT NOT NULL DEFAULT '',
  summary      TEXT NOT NULL DEFAULT '',
  position     INTEGER NOT NULL DEFAULT 100,
  last_used_at INTEGER,
  plays        INTEGER NOT NULL DEFAULT 0,
  created_at   INTEGER NOT NULL
);

-- A role-play. kind is 'main' (the script you learn) or 'variant' (hard mode).
-- lines is a JSON array of { who: 'them' | 'me', es, en, sid }.
CREATE TABLE IF NOT EXISTS scripts (
  id          TEXT PRIMARY KEY,
  scenario_id TEXT NOT NULL,
  title       TEXT NOT NULL,
  kind        TEXT NOT NULL DEFAULT 'main',
  lines       TEXT NOT NULL,
  created_at  INTEGER NOT NULL
);

-- One row per distinct Spanish sentence. The id is a hash of the Spanish text,
-- so importing the same sentence twice never creates a duplicate card.
CREATE TABLE IF NOT EXISTS sentences (
  id          TEXT PRIMARY KEY,
  es          TEXT NOT NULL,
  en          TEXT NOT NULL DEFAULT '',
  scenario_id TEXT,
  speaker     TEXT NOT NULL DEFAULT 'me',     -- 'me' (I say it) or 'them' (I hear it)
  source      TEXT NOT NULL DEFAULT 'script', -- 'script', 'import' or 'quick'
  note        TEXT NOT NULL DEFAULT '',
  has_audio   INTEGER NOT NULL DEFAULT 0,
  created_at  INTEGER NOT NULL
);

-- Spaced-repetition state for a sentence.
CREATE TABLE IF NOT EXISTS progress (
  sentence_id   TEXT PRIMARY KEY,
  reps          INTEGER NOT NULL DEFAULT 0,
  lapses        INTEGER NOT NULL DEFAULT 0,
  ease          REAL NOT NULL DEFAULT 2.3,
  interval_days REAL NOT NULL DEFAULT 0,
  due_at        INTEGER NOT NULL,
  last_at       INTEGER NOT NULL
);

-- One row per calendar day (the phone's local date).
CREATE TABLE IF NOT EXISTS activity (
  day           TEXT PRIMARY KEY,
  seconds       INTEGER NOT NULL DEFAULT 0,
  reviews       INTEGER NOT NULL DEFAULT 0,
  conversations INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS settings (
  key   TEXT PRIMARY KEY,
  value TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS login_attempts (
  ip TEXT NOT NULL,
  at INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_sentences_scenario ON sentences (scenario_id);
CREATE INDEX IF NOT EXISTS idx_scripts_scenario ON scripts (scenario_id);
CREATE INDEX IF NOT EXISTS idx_login_attempts ON login_attempts (ip, at);
