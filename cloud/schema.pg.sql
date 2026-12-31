-- Kite Cloud storage for Postgres (Supabase). Holds accounts, sign-in
-- sessions (hashed), sign-ins waiting for approval and a usage ledger of
-- counts. No prompts or code are stored; provider keys only encrypted.
--
-- The server connects as its own role (kite_cloud_server) that can only
-- read and write these tables. Supabase's Data API never exposes this
-- schema, and row level security is on with policies only for that role,
-- so the public anon and authenticated roles can see nothing.
CREATE SCHEMA IF NOT EXISTS kite_cloud;

CREATE TABLE IF NOT EXISTS kite_cloud.users (
  id text PRIMARY KEY,
  login text NOT NULL,
  created bigint NOT NULL
);
CREATE TABLE IF NOT EXISTS kite_cloud.sessions (
  hash text PRIMARY KEY,
  user_id text NOT NULL,
  expires bigint NOT NULL
);
CREATE INDEX IF NOT EXISTS sessions_user ON kite_cloud.sessions (user_id);
CREATE TABLE IF NOT EXISTS kite_cloud.pending (
  hash text PRIMARY KEY,
  user_code text NOT NULL UNIQUE,
  expires bigint NOT NULL,
  user_id text
);
CREATE TABLE IF NOT EXISTS kite_cloud.usage (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  user_id text NOT NULL,
  at bigint NOT NULL,
  model text NOT NULL,
  input integer NOT NULL,
  output integer NOT NULL,
  status integer NOT NULL
);
ALTER TABLE kite_cloud.usage ADD COLUMN IF NOT EXISTS provider_id text;
CREATE INDEX IF NOT EXISTS usage_user_at ON kite_cloud.usage (user_id, at);
CREATE INDEX IF NOT EXISTS usage_provider_at ON kite_cloud.usage (provider_id, at);

-- Model providers added on the admin page. key_enc is AES-GCM sealed with
-- PROVIDER_KEY_SECRET, which only the server has; key_hint is the last 4.
CREATE TABLE IF NOT EXISTS kite_cloud.providers (
  id text PRIMARY KEY,
  name text NOT NULL,
  base_url text NOT NULL,
  key_enc text NOT NULL,
  key_hint text NOT NULL,
  models jsonb NOT NULL,
  rpm integer NOT NULL DEFAULT 0,
  concurrency integer NOT NULL DEFAULT 0,
  daily_tokens bigint NOT NULL DEFAULT 0,
  priority integer NOT NULL DEFAULT 100,
  enabled boolean NOT NULL DEFAULT true,
  created bigint NOT NULL
);
CREATE INDEX IF NOT EXISTS usage_at ON kite_cloud.usage (at);

-- Founder console: blocked accounts and per-user limits, the team the
-- founder appointed, settings changed on /admin and an audit log of every
-- change made there.
ALTER TABLE kite_cloud.users ADD COLUMN IF NOT EXISTS blocked boolean NOT NULL DEFAULT false;
ALTER TABLE kite_cloud.users ADD COLUMN IF NOT EXISTS limits jsonb NOT NULL DEFAULT '{}'::jsonb;
CREATE INDEX IF NOT EXISTS users_created ON kite_cloud.users (created);
-- The user's plan id; '' is the default plan from the settings.
ALTER TABLE kite_cloud.users ADD COLUMN IF NOT EXISTS plan text NOT NULL DEFAULT '';
-- A hash of the user's mailbox, made with a secret only the server has: a new
-- sign-in with the same address is the same account.
ALTER TABLE kite_cloud.users ADD COLUMN IF NOT EXISTS mail text;
CREATE INDEX IF NOT EXISTS users_mail ON kite_cloud.users (mail);
CREATE TABLE IF NOT EXISTS kite_cloud.team (
  user_id text PRIMARY KEY,
  role text NOT NULL,
  name text NOT NULL DEFAULT '',
  added_by text NOT NULL,
  added bigint NOT NULL
);
CREATE TABLE IF NOT EXISTS kite_cloud.settings (
  id text PRIMARY KEY,
  value jsonb NOT NULL,
  updated bigint NOT NULL
);
CREATE TABLE IF NOT EXISTS kite_cloud.audit (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  at bigint NOT NULL,
  actor text NOT NULL,
  action text NOT NULL,
  target text NOT NULL DEFAULT '',
  detail jsonb NOT NULL DEFAULT '{}'::jsonb
);
CREATE INDEX IF NOT EXISTS audit_at ON kite_cloud.audit (at);
-- A user's sessions and usage go with the account, whatever deletes it.
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'sessions_user_fk') THEN
    ALTER TABLE kite_cloud.sessions ADD CONSTRAINT sessions_user_fk
      FOREIGN KEY (user_id) REFERENCES kite_cloud.users (id) ON DELETE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'usage_user_fk') THEN
    ALTER TABLE kite_cloud.usage ADD CONSTRAINT usage_user_fk
      FOREIGN KEY (user_id) REFERENCES kite_cloud.users (id) ON DELETE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'usage_counts') THEN
    ALTER TABLE kite_cloud.usage ADD CONSTRAINT usage_counts CHECK (input >= 0 AND output >= 0);
  END IF;
END $$;
-- Deleted accounts: only a one-way hash of the id with that day's counts
-- and whether it was blocked, so deleting an account does not reset the
-- daily limit or lift a block. Dropped the next day unless blocked.
CREATE TABLE IF NOT EXISTS kite_cloud.departed (
  hash text PRIMARY KEY,
  day bigint NOT NULL,
  requests integer NOT NULL DEFAULT 0,
  tokens bigint NOT NULL DEFAULT 0,
  blocked boolean NOT NULL DEFAULT false
);

-- ApiDoct's database, encrypted by ApiDoct itself, one copy per start.
CREATE TABLE IF NOT EXISTS kite_cloud.gateway_backup (
  started_at bigint PRIMARY KEY,
  saved_at bigint NOT NULL,
  data bytea NOT NULL
);

ALTER TABLE kite_cloud.users ENABLE ROW LEVEL SECURITY;
ALTER TABLE kite_cloud.sessions ENABLE ROW LEVEL SECURITY;
ALTER TABLE kite_cloud.pending ENABLE ROW LEVEL SECURITY;
ALTER TABLE kite_cloud.usage ENABLE ROW LEVEL SECURITY;
ALTER TABLE kite_cloud.providers ENABLE ROW LEVEL SECURITY;
ALTER TABLE kite_cloud.team ENABLE ROW LEVEL SECURITY;
ALTER TABLE kite_cloud.settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE kite_cloud.audit ENABLE ROW LEVEL SECURITY;
ALTER TABLE kite_cloud.departed ENABLE ROW LEVEL SECURITY;
ALTER TABLE kite_cloud.gateway_backup ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON SCHEMA kite_cloud FROM PUBLIC, anon, authenticated;
REVOKE ALL ON ALL TABLES IN SCHEMA kite_cloud FROM PUBLIC, anon, authenticated;

-- The server's role. Its password is set separately and never committed:
--   ALTER ROLE kite_cloud_server WITH LOGIN PASSWORD '...';
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'kite_cloud_server') THEN
    CREATE ROLE kite_cloud_server NOLOGIN;
  END IF;
END $$;
GRANT USAGE ON SCHEMA kite_cloud TO kite_cloud_server;
GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA kite_cloud TO kite_cloud_server;

DROP POLICY IF EXISTS server_only ON kite_cloud.users;
DROP POLICY IF EXISTS server_only ON kite_cloud.sessions;
DROP POLICY IF EXISTS server_only ON kite_cloud.pending;
DROP POLICY IF EXISTS server_only ON kite_cloud.usage;
DROP POLICY IF EXISTS server_only ON kite_cloud.providers;
DROP POLICY IF EXISTS server_only ON kite_cloud.team;
DROP POLICY IF EXISTS server_only ON kite_cloud.settings;
DROP POLICY IF EXISTS server_only ON kite_cloud.audit;
DROP POLICY IF EXISTS server_only ON kite_cloud.departed;
DROP POLICY IF EXISTS server_only ON kite_cloud.gateway_backup;
CREATE POLICY server_only ON kite_cloud.users TO kite_cloud_server USING (true) WITH CHECK (true);
CREATE POLICY server_only ON kite_cloud.sessions TO kite_cloud_server USING (true) WITH CHECK (true);
CREATE POLICY server_only ON kite_cloud.pending TO kite_cloud_server USING (true) WITH CHECK (true);
CREATE POLICY server_only ON kite_cloud.usage TO kite_cloud_server USING (true) WITH CHECK (true);
CREATE POLICY server_only ON kite_cloud.providers TO kite_cloud_server USING (true) WITH CHECK (true);
CREATE POLICY server_only ON kite_cloud.team TO kite_cloud_server USING (true) WITH CHECK (true);
CREATE POLICY server_only ON kite_cloud.settings TO kite_cloud_server USING (true) WITH CHECK (true);
CREATE POLICY server_only ON kite_cloud.audit TO kite_cloud_server USING (true) WITH CHECK (true);
CREATE POLICY server_only ON kite_cloud.departed TO kite_cloud_server USING (true) WITH CHECK (true);
CREATE POLICY server_only ON kite_cloud.gateway_backup TO kite_cloud_server USING (true) WITH CHECK (true);
