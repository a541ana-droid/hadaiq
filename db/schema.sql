PRAGMA foreign_keys = ON;

-- 1. FAMILIES (Multi-tenant public platform — 100% isolation per family)
CREATE TABLE IF NOT EXISTS families (
  id TEXT PRIMARY KEY,
  title TEXT NOT NULL,
  owner_telegram_id INTEGER NOT NULL UNIQUE,
  drive_root_folder_id TEXT,
  drive_videos_folder_id TEXT,
  drive_stories_folder_id TEXT,
  drive_games_folder_id TEXT,
  parent_pin_sha256 TEXT,
  parent_pin_salt TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
) STRICT;

-- 2. FAMILY_PARENTS (Supports Mom & Dad / Older Brother managing the same family)
CREATE TABLE IF NOT EXISTS family_parents (
  family_id TEXT NOT NULL REFERENCES families(id) ON DELETE CASCADE,
  telegram_user_id INTEGER NOT NULL,
  display_name TEXT NOT NULL,
  role TEXT NOT NULL CHECK (role IN ('OWNER', 'CO_PARENT')),
  created_at TEXT NOT NULL,
  PRIMARY KEY (family_id, telegram_user_id)
) STRICT;

CREATE INDEX IF NOT EXISTS idx_family_parents_tg ON family_parents(telegram_user_id);

-- 3. CHILDREN (Child profiles inside a family; id matches ^c[a-z0-9]{6}$ for Android APK compatibility!)
CREATE TABLE IF NOT EXISTS children (
  id TEXT PRIMARY KEY,
  family_id TEXT NOT NULL REFERENCES families(id) ON DELETE CASCADE,
  settings_file_id TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  color TEXT NOT NULL DEFAULT '#FF7A9C',
  places_json TEXT NOT NULL DEFAULT '{"watch":true,"stories":true,"games":true,"seeds":true,"channels":true}',
  tasks_json TEXT NOT NULL DEFAULT '[]',
  confirmed_json TEXT NOT NULL DEFAULT '{}',
  rules_json TEXT NOT NULL DEFAULT '{"quota_min":{"day":90,"week":540},"windows":{}}',
  messages_json TEXT NOT NULL DEFAULT '[]',
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  UNIQUE (family_id, id)
) STRICT;

-- 4. PAIRING_CODES (6-digit ephemeral pairing codes generated on kid tablet/app)
CREATE TABLE IF NOT EXISTS pairing_codes (
  code TEXT PRIMARY KEY,
  device_id TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('WAITING', 'LINKED', 'DELIVERED', 'EXPIRED')),
  linked_family_id TEXT,
  linked_child_id TEXT,
  one_time_token TEXT,
  settings_file_id TEXT,
  expires_at TEXT NOT NULL,
  created_at TEXT NOT NULL
) STRICT;

CREATE INDEX IF NOT EXISTS idx_pairing_device ON pairing_codes(device_id, created_at DESC);

-- 5. KID_DEVICES (Bound devices storing ONLY sha256(token) — zero plaintext device tokens at rest)
CREATE TABLE IF NOT EXISTS kid_devices (
  token_sha256 TEXT PRIMARY KEY,
  family_id TEXT NOT NULL REFERENCES families(id) ON DELETE CASCADE,
  child_id TEXT NOT NULL REFERENCES children(id) ON DELETE CASCADE,
  device_id TEXT NOT NULL,
  device_label TEXT NOT NULL DEFAULT 'جهاز الطفل',
  is_active INTEGER NOT NULL DEFAULT 1 CHECK (is_active IN (0, 1)),
  linked_at TEXT NOT NULL,
  last_seen_at TEXT NOT NULL,
  UNIQUE (child_id, device_id)
) STRICT;

-- 6. KID_EVENTS (Append-only idempotent activity & task ledger synced from offline outbox)
CREATE TABLE IF NOT EXISTS kid_events (
  family_id TEXT NOT NULL REFERENCES families(id) ON DELETE CASCADE,
  child_id TEXT NOT NULL REFERENCES children(id) ON DELETE CASCADE,
  event_id TEXT NOT NULL,
  event_type TEXT NOT NULL CHECK (event_type IN ('task_done', 'task_undone', 'watched', 'story_read', 'game_played')),
  target_id TEXT NOT NULL,
  duration_sec INTEGER NOT NULL DEFAULT 0,
  riyadh_date TEXT NOT NULL,
  occurred_at TEXT NOT NULL,
  created_at TEXT NOT NULL,
  PRIMARY KEY (child_id, event_id)
) STRICT;

CREATE INDEX IF NOT EXISTS idx_kid_events_date ON kid_events(child_id, riyadh_date, occurred_at DESC);

-- 7. STORE_CATALOG («متجر ومكتبة حدائق المشترك» — Curated Public Games, Stories, Channels & Task Packs)
CREATE TABLE IF NOT EXISTS store_catalog (
  id TEXT PRIMARY KEY,
  item_kind TEXT NOT NULL CHECK (item_kind IN ('GAME', 'STORY', 'VIDEO_CHANNEL', 'VIDEO', 'TASK_PACK')),
  title TEXT NOT NULL,
  subtitle TEXT NOT NULL DEFAULT '',
  description TEXT NOT NULL DEFAULT '',
  category TEXT NOT NULL DEFAULT 'عام',
  age_range TEXT NOT NULL DEFAULT '٤–١٠ سنوات',
  cover_url TEXT NOT NULL,
  drive_folder_id TEXT,
  drive_file_id TEXT,
  builtin_slug TEXT,
  payload_json TEXT NOT NULL DEFAULT '{}',
  size_kb INTEGER NOT NULL DEFAULT 50,
  is_official INTEGER NOT NULL DEFAULT 1 CHECK (is_official IN (0, 1)),
  is_published INTEGER NOT NULL DEFAULT 1 CHECK (is_published IN (0, 1)),
  created_at TEXT NOT NULL
) STRICT;

-- 8. FAMILY_CHANNELS (Custom channels/folders created by Parent in Google Drive or Telegram Bot)
CREATE TABLE IF NOT EXISTS family_channels (
  id TEXT PRIMARY KEY,
  family_id TEXT NOT NULL REFERENCES families(id) ON DELETE CASCADE,
  channel_kind TEXT NOT NULL CHECK (channel_kind IN ('VIDEOS', 'STORIES', 'GAMES')),
  title TEXT NOT NULL,
  cover_url TEXT NOT NULL DEFAULT '/assets/art/garden.jpg',
  drive_folder_id TEXT,
  sort_order INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL,
  UNIQUE (family_id, id)
) STRICT;

-- 9. FAMILY_ITEMS (Parent-uploaded or Drive-synced videos, illustrated stories, PDFs, or games)
CREATE TABLE IF NOT EXISTS family_items (
  id TEXT PRIMARY KEY,
  family_id TEXT NOT NULL REFERENCES families(id) ON DELETE CASCADE,
  channel_id TEXT REFERENCES family_channels(id) ON DELETE SET NULL,
  item_kind TEXT NOT NULL CHECK (item_kind IN ('VIDEO', 'STORY', 'GAME', 'CHANNEL_LOGO')),
  title TEXT NOT NULL,
  category TEXT NOT NULL DEFAULT 'عام',
  cover_url TEXT NOT NULL DEFAULT '/assets/art/nature.jpg',
  source_mode TEXT NOT NULL CHECK (source_mode IN ('GOOGLE_DRIVE', 'TELEGRAM_FILE', 'STORE_REF', 'BUILTIN')),
  drive_file_id TEXT,
  telegram_file_id TEXT,
  store_item_id TEXT,
  mime_type TEXT NOT NULL DEFAULT 'application/octet-stream',
  duration_sec INTEGER NOT NULL DEFAULT 0,
  payload_json TEXT NOT NULL DEFAULT '{}',
  created_at TEXT NOT NULL,
  UNIQUE (family_id, id)
) STRICT;

-- 10. CHILD_ITEM_PERMISSIONS (Per-child granular allow/hide of Store items & Family items)
CREATE TABLE IF NOT EXISTS child_item_permissions (
  family_id TEXT NOT NULL REFERENCES families(id) ON DELETE CASCADE,
  child_id TEXT NOT NULL REFERENCES children(id) ON DELETE CASCADE,
  item_source TEXT NOT NULL CHECK (item_source IN ('STORE', 'FAMILY')),
  item_id TEXT NOT NULL,
  enabled INTEGER NOT NULL DEFAULT 1 CHECK (enabled IN (0, 1)),
  updated_at TEXT NOT NULL,
  PRIMARY KEY (child_id, item_source, item_id)
) STRICT;

-- 11. PENDING_BOT_UPLOADS (Holds dropped Telegram video/image/PDF while Parent chooses folder/role)
CREATE TABLE IF NOT EXISTS pending_bot_uploads (
  id TEXT PRIMARY KEY,
  family_id TEXT NOT NULL REFERENCES families(id) ON DELETE CASCADE,
  telegram_user_id INTEGER NOT NULL,
  chat_id TEXT NOT NULL,
  detected_kind TEXT NOT NULL CHECK (detected_kind IN ('VIDEO', 'IMAGE', 'PDF_STORY', 'HTML_GAME', 'DRIVE_LINK')),
  suggested_role TEXT NOT NULL,
  suggested_category TEXT NOT NULL DEFAULT 'عام',
  suggested_title TEXT NOT NULL,
  telegram_file_id TEXT,
  drive_id_or_url TEXT,
  mime_type TEXT,
  file_name TEXT,
  duration_sec INTEGER NOT NULL DEFAULT 0,
  byte_size INTEGER NOT NULL DEFAULT 0,
  expires_at TEXT NOT NULL,
  created_at TEXT NOT NULL
) STRICT;

-- 12. PROCESSED_WEBHOOKS & PER-KEY RATE_LIMITS (Fixes global lockout DoS G11)
CREATE TABLE IF NOT EXISTS processed_webhooks (
  dedup_key TEXT PRIMARY KEY,
  processed_at TEXT NOT NULL
) STRICT;

CREATE TABLE IF NOT EXISTS rate_limits (
  bucket_key TEXT PRIMARY KEY,
  fail_count INTEGER NOT NULL DEFAULT 0,
  window_expires_at TEXT NOT NULL
) STRICT;

-- 13. PARENT_SESSIONS (For PIN-authenticated web/GAS compatibility alongside Telegram initData)
CREATE TABLE IF NOT EXISTS parent_sessions (
  session_sha256 TEXT PRIMARY KEY,
  family_id TEXT NOT NULL REFERENCES families(id) ON DELETE CASCADE,
  expires_at TEXT NOT NULL,
  created_at TEXT NOT NULL
) STRICT;

-- 14. FAMILY_SHARE_PACKS (Decentralized WhatsApp-style family sharing + owner-reviewed official store submissions)
CREATE TABLE IF NOT EXISTS family_share_packs (
  id TEXT PRIMARY KEY,
  share_code TEXT NOT NULL UNIQUE,
  creator_family_id TEXT NOT NULL,
  creator_name TEXT NOT NULL,
  pack_kind TEXT NOT NULL CHECK (pack_kind IN ('VIDEO_CHANNEL', 'VIDEO', 'STORY', 'GAME', 'TASK_PACK')),
  title TEXT NOT NULL,
  category TEXT NOT NULL DEFAULT 'عام',
  payload_json TEXT NOT NULL,
  review_status TEXT NOT NULL DEFAULT 'PRIVATE' CHECK (review_status IN ('PRIVATE', 'PENDING_STORE', 'APPROVED', 'REJECTED')),
  created_at TEXT NOT NULL
) STRICT;

CREATE INDEX IF NOT EXISTS idx_family_share_packs_creator ON family_share_packs(creator_family_id, created_at DESC);

-- 15. FAMILY_DRIVE_AUTH (Per-family Google OAuth 2.0 tokens with drive.file scope)
CREATE TABLE IF NOT EXISTS family_drive_auth (
  family_id TEXT PRIMARY KEY REFERENCES families(id) ON DELETE CASCADE,
  google_email TEXT,
  access_token TEXT,
  refresh_token TEXT,
  expires_at TEXT,
  updated_at TEXT NOT NULL
) STRICT;

-- 16. OAUTH_STATES (Ephemeral 10-minute single-use CSRF state tokens for Google OAuth callbacks)
CREATE TABLE IF NOT EXISTS oauth_states (
  state_token TEXT PRIMARY KEY,
  family_id TEXT NOT NULL,
  expires_at TEXT NOT NULL,
  created_at TEXT NOT NULL
) STRICT;

CREATE INDEX IF NOT EXISTS idx_oauth_states_expires ON oauth_states(expires_at);

-- 17. FAMILY_MEMBER_PROFILES (Multi-parent roles, Arabic relation labels, and RBAC levels)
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

-- 18. FAMILY_INVITES (Single-use 48-hour invite links generated by family OWNER)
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

UPDATE family_invites
SET permission_level = 'MONITOR'
WHERE permission_level NOT IN ('FULL', 'CONTENT', 'MONITOR');
