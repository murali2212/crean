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

-- One row per cloud machine. The agent on it authenticates with a one-time token (only its hash is kept)
-- and reports here; the control plane never trusts these reports for billing (plan S7).
CREATE TABLE IF NOT EXISTS nodes (
  id TEXT PRIMARY KEY,               -- the provider's machine id
  session_id TEXT NOT NULL REFERENCES sessions(id),
  provider TEXT NOT NULL,
  token_hash TEXT UNIQUE NOT NULL,
  created_at REAL NOT NULL,
  step TEXT NOT NULL DEFAULT 'booting',  -- booting | verifying | preparing | ready | saved | failed | off
  health TEXT,                       -- the agent's health report (JSON)
  health_ok INTEGER,                 -- NULL until checked, then 0 or 1
  health_problems TEXT,
  idle_seconds REAL,
  gpu_busy INTEGER NOT NULL DEFAULT 0,
  app_exited INTEGER NOT NULL DEFAULT 0,
  metrics TEXT,
  reported_at REAL,
  lease_until REAL,                  -- the agent saves and shuts down by itself if it cannot renew by then
  stop_requested_at REAL,            -- save-and-stop asked; destroyed once the agent says saved, or after a timeout
  destroyed_at REAL
);

-- Machines that fail the health gate lower their provider's score; low scores are skipped (plan S6).
CREATE TABLE IF NOT EXISTS provider_scores (
  provider TEXT PRIMARY KEY,
  score REAL NOT NULL,
  failures INTEGER NOT NULL DEFAULT 0,
  updated_at REAL NOT NULL
);

-- A top-up checkout. Credit is only ever added from a signature-verified payment provider event.
CREATE TABLE IF NOT EXISTS payments (
  id TEXT PRIMARY KEY,               -- our reference, sent to the provider
  user_id TEXT NOT NULL REFERENCES users(id),
  amount_paise INTEGER NOT NULL,
  provider TEXT NOT NULL,
  provider_ref TEXT,                 -- the provider's order or link id
  status TEXT NOT NULL CHECK (status IN ('created', 'paid', 'failed', 'expired')),
  checkout_url TEXT,
  created_at REAL NOT NULL,
  paid_at REAL
);

-- In-app notices: data breach notices (DPDP Act) and other account messages. Shown until read.
CREATE TABLE IF NOT EXISTS notices (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id TEXT NOT NULL REFERENCES users(id),
  created_at REAL NOT NULL,
  kind TEXT NOT NULL,                -- breach | account
  title TEXT NOT NULL,
  body TEXT NOT NULL,
  read_at REAL
);

-- Every personal data breach, what was done, and the report prepared for the Data Protection Board.
CREATE TABLE IF NOT EXISTS breaches (
  id TEXT PRIMARY KEY,
  reported_at REAL NOT NULL,         -- when we became aware and recorded it
  occurred_at REAL,
  description TEXT NOT NULL,
  data_affected TEXT NOT NULL,
  measures TEXT NOT NULL,            -- what we did and what users should do
  users_affected INTEGER NOT NULL,
  board_report TEXT NOT NULL         -- path of the report prepared for the Board
);

-- One-way hash of an erased account's email and when it was erased. Sign-in tokens issued before that
-- moment are refused, so an old token cannot quietly bring the account back.
CREATE TABLE IF NOT EXISTS erasures (
  email_hash TEXT PRIMARY KEY,
  at REAL NOT NULL
);

-- DPDP Act s.6: every consent given or withdrawn, per purpose, never edited (the consent log).
CREATE TABLE IF NOT EXISTS consent_log (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id TEXT NOT NULL REFERENCES users(id),
  purpose TEXT NOT NULL,             -- service | marketing_email | product_analytics
  granted INTEGER NOT NULL,
  policy_version TEXT,
  at REAL NOT NULL
);

-- DPDP Act s.13: privacy complaints, with the date by which we must answer.
CREATE TABLE IF NOT EXISTS grievances (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id),
  created_at REAL NOT NULL,
  topic TEXT NOT NULL,
  message TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('open', 'answered', 'closed')),
  due_at REAL NOT NULL,
  answer TEXT,
  answered_at REAL
);

-- DPDP Act s.14: the person who may act for the user on death or incapacity.
CREATE TABLE IF NOT EXISTS nominees (
  user_id TEXT PRIMARY KEY REFERENCES users(id),
  name TEXT NOT NULL,
  email TEXT NOT NULL,
  relation TEXT NOT NULL,
  updated_at REAL NOT NULL
);
