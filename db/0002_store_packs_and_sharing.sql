PRAGMA foreign_keys = ON;

-- Idempotent migration for both `--local` and `--remote` Cloudflare D1 databases:
-- 1. Safely rebuild `store_catalog` to allow `'TASK_PACK'` in `item_kind` while preserving all existing rows.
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

CREATE TABLE IF NOT EXISTS store_catalog_v2 (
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

INSERT OR IGNORE INTO store_catalog_v2 (
  id, item_kind, title, subtitle, description, category, age_range,
  cover_url, drive_folder_id, drive_file_id, builtin_slug,
  payload_json, size_kb, is_official, is_published, created_at
)
SELECT
  id, item_kind, title, subtitle, description, category, age_range,
  cover_url, drive_folder_id, drive_file_id, builtin_slug,
  payload_json, size_kb, is_official, is_published, created_at
FROM store_catalog;

DROP TABLE store_catalog;
ALTER TABLE store_catalog_v2 RENAME TO store_catalog;

-- 2. Decentralized WhatsApp-style family sharing & official store submissions table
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
