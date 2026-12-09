PRAGMA foreign_keys = ON;

-- Idempotent migration for both `--local` and `--remote` Cloudflare D1 databases:
-- 1. Multi-parent member profiles & permission levels (OWNER, FULL, CONTENT, MONITOR)
CREATE TABLE IF NOT EXISTS family_member_profiles (
  family_id TEXT NOT NULL REFERENCES families(id) ON DELETE CASCADE,
  telegram_user_id TEXT NOT NULL,
  display_name TEXT NOT NULL DEFAULT '',
  relation_label TEXT NOT NULL DEFAULT 'ولي أمر',
  permission_level TEXT NOT NULL DEFAULT 'MONITOR' CHECK (permission_level IN ('OWNER', 'FULL', 'CONTENT', 'MONITOR')),
  invited_by_telegram_id TEXT,
  last_active_at TEXT,
  created_at TEXT NOT NULL,
  PRIMARY KEY (family_id, telegram_user_id)
) STRICT;

CREATE INDEX IF NOT EXISTS idx_family_member_profiles_tg ON family_member_profiles(telegram_user_id);

-- Backfill every legacy family parent without overwriting an existing profile.
INSERT OR IGNORE INTO family_member_profiles (
  family_id,
  telegram_user_id,
  display_name,
  relation_label,
  permission_level,
  invited_by_telegram_id,
  last_active_at,
  created_at
)
SELECT
  fp.family_id,
  CAST(fp.telegram_user_id AS TEXT),
  fp.display_name,
  'ولي أمر',
  CASE
    WHEN fp.role = 'OWNER' OR f.owner_telegram_id = fp.telegram_user_id THEN 'OWNER'
    ELSE 'MONITOR'
  END,
  NULL,
  NULL,
  fp.created_at
FROM family_parents fp
INNER JOIN families f ON f.id = fp.family_id;

-- Repair rows created by an earlier partial version of this migration. The
-- canonical owner is derived from `families` / `family_parents`, never from a
-- profile default that could accidentally elevate a co-parent.
UPDATE family_member_profiles
SET permission_level = 'OWNER'
WHERE EXISTS (
  SELECT 1
  FROM family_parents fp
  INNER JOIN families f ON f.id = fp.family_id
  WHERE fp.family_id = family_member_profiles.family_id
    AND CAST(fp.telegram_user_id AS TEXT) = family_member_profiles.telegram_user_id
    AND (fp.role = 'OWNER' OR f.owner_telegram_id = fp.telegram_user_id)
);

UPDATE family_member_profiles
SET permission_level = 'MONITOR'
WHERE permission_level = 'OWNER'
  AND NOT EXISTS (
    SELECT 1
    FROM family_parents fp
    INNER JOIN families f ON f.id = fp.family_id
    WHERE fp.family_id = family_member_profiles.family_id
      AND CAST(fp.telegram_user_id AS TEXT) = family_member_profiles.telegram_user_id
      AND (fp.role = 'OWNER' OR f.owner_telegram_id = fp.telegram_user_id)
  );

-- 2. Single-use family invite tokens (48-hour TTL)
CREATE TABLE IF NOT EXISTS family_invites (
  invite_token TEXT PRIMARY KEY,
  family_id TEXT NOT NULL REFERENCES families(id) ON DELETE CASCADE,
  invited_by_telegram_id TEXT NOT NULL,
  relation_label TEXT NOT NULL DEFAULT 'ولي أمر',
  permission_level TEXT NOT NULL DEFAULT 'MONITOR' CHECK (permission_level IN ('FULL', 'CONTENT', 'MONITOR')),
  expires_at TEXT NOT NULL,
  used_by_telegram_id TEXT,
  used_at TEXT,
  created_at TEXT NOT NULL,
  CHECK (
    (used_by_telegram_id IS NULL AND used_at IS NULL) OR
    (used_by_telegram_id IS NOT NULL AND used_at IS NOT NULL)
  )
) STRICT;

CREATE INDEX IF NOT EXISTS idx_family_invites_family ON family_invites(family_id, expires_at);

-- Earlier development builds allowed OWNER on invite rows. Invites can never
-- grant ownership, so make reruns self-healing before runtime reads them.
UPDATE family_invites
SET permission_level = 'MONITOR'
WHERE permission_level NOT IN ('FULL', 'CONTENT', 'MONITOR');
