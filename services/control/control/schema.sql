-- shortcut: SQLite for local dev, move to Supabase Postgres with row-level security before any real user exists.
CREATE TABLE IF NOT EXISTS users (
  id TEXT PRIMARY KEY,
  email TEXT UNIQUE NOT NULL,
  created_at REAL NOT NULL
);

-- Append-only. Balance is SUM(amount_paise). Never UPDATE or DELETE rows here.
-- shortcut: single-entry ledger, upgrade to double-entry when real payments go live.
CREATE TABLE IF NOT EXISTS ledger (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id TEXT NOT NULL REFERENCES users(id),
  amount_paise INTEGER NOT NULL,
  kind TEXT NOT NULL CHECK (kind IN ('trial', 'topup', 'usage', 'render')),
  ref TEXT,
  idem_key TEXT UNIQUE,
  created_at REAL NOT NULL
);

CREATE TABLE IF NOT EXISTS settings (
  user_id TEXT PRIMARY KEY REFERENCES users(id),
  data TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS projects (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id),
  name TEXT NOT NULL,
  app_id TEXT NOT NULL,
  folder TEXT NOT NULL,          -- path inside the user's drive, e.g. Projects/Short Film
  created_at REAL NOT NULL,
  updated_at REAL NOT NULL,
  last_opened_at REAL,
  deleted_at REAL                -- soft delete: the folder moves to the drive trash
);

CREATE TABLE IF NOT EXISTS sessions (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id),
  app_id TEXT NOT NULL,
  project_id TEXT REFERENCES projects(id),
  provider TEXT NOT NULL,
  node_id TEXT,
  state TEXT NOT NULL CHECK (state IN ('starting', 'running', 'stopped', 'failed')),
  stop_reason TEXT,
  rate_paise_per_hour INTEGER NOT NULL,
  charged_paise INTEGER NOT NULL DEFAULT 0,
  created_at REAL NOT NULL,
  started_at REAL,
  ended_at REAL,
  last_seen_at REAL           -- last time the desktop app checked in
);

-- One live session per user, enforced by the database and not only by code.
CREATE UNIQUE INDEX IF NOT EXISTS one_active_session
  ON sessions(user_id) WHERE state IN ('starting', 'running');

-- A background render job. Separate from an interactive session on purpose.
CREATE TABLE IF NOT EXISTS renders (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id),
  project_id TEXT NOT NULL REFERENCES projects(id),
  name TEXT NOT NULL,
  state TEXT NOT NULL CHECK (state IN ('queued', 'preparing', 'rendering', 'completed', 'failed', 'cancelled')),
  frames_total INTEGER NOT NULL,
  frames_done INTEGER NOT NULL DEFAULT 0,
  est_paise INTEGER NOT NULL,
  charged_paise INTEGER NOT NULL DEFAULT 0,
  error TEXT,
  output TEXT NOT NULL,
  created_at REAL NOT NULL,
  started_at REAL,
  last_at REAL,
  ended_at REAL
);

-- What the drive trash holds and where it came from, so a delete can be undone.
CREATE TABLE IF NOT EXISTS trash (
  user_id TEXT NOT NULL REFERENCES users(id),
  entry TEXT NOT NULL,           -- name inside the user's .trash folder
  original TEXT NOT NULL,        -- path it was deleted from
  project_id TEXT,               -- set when a whole project was deleted
  created_at REAL NOT NULL,
  PRIMARY KEY (user_id, entry)
);

CREATE TABLE IF NOT EXISTS audit_log (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  at REAL NOT NULL,
  user_id TEXT,
  project_id TEXT,
  event TEXT NOT NULL,
  detail TEXT
);
