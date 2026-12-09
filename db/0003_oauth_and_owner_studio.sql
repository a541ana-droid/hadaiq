PRAGMA foreign_keys = ON;

-- Idempotent migration for both `--local` and `--remote` Cloudflare D1 databases:
-- 1. Google OAuth 2.0 per-family Drive authentication tokens
CREATE TABLE IF NOT EXISTS family_drive_auth (
  family_id TEXT PRIMARY KEY REFERENCES families(id) ON DELETE CASCADE,
  google_email TEXT,
  access_token TEXT,
  refresh_token TEXT,
  expires_at TEXT,
  updated_at TEXT NOT NULL
) STRICT;

-- 2. Single-use ephemeral OAuth CSRF state tokens (10-minute TTL)
CREATE TABLE IF NOT EXISTS oauth_states (
  state_token TEXT PRIMARY KEY,
  family_id TEXT NOT NULL,
  expires_at TEXT NOT NULL,
  created_at TEXT NOT NULL
) STRICT;

CREATE INDEX IF NOT EXISTS idx_oauth_states_expires ON oauth_states(expires_at);
