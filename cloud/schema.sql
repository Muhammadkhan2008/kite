-- Kite Cloud storage. Holds accounts, sign-in sessions (hashed) and a usage
-- ledger of counts. No prompts, code or provider keys are stored.
CREATE TABLE IF NOT EXISTS users (
  id TEXT PRIMARY KEY,
  login TEXT NOT NULL,
  created INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS sessions (
  hash TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  expires INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS usage (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id TEXT NOT NULL,
  at INTEGER NOT NULL,
  model TEXT NOT NULL,
  input INTEGER NOT NULL,
  output INTEGER NOT NULL,
  status INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS usage_user_at ON usage (user_id, at);
-- Sign-ins waiting for the user to approve a code (Clerk). Minutes only.
CREATE TABLE IF NOT EXISTS pending (
  hash TEXT PRIMARY KEY,
  user_code TEXT NOT NULL UNIQUE,
  expires INTEGER NOT NULL,
  user_id TEXT
);
