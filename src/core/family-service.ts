import {
  CHILD_PROFILE_COLORS,
  TASK_ICON_META,
  type ChildConfigPayload,
  type ChildMessage,
  type ChildPlaces,
  type ChildRules,
  type ChildTaskDef,
  type Env,
  type FamilyInviteSummary,
  type FamilyMemberProfile,
  type FamilyMemberRole,
  type FamilyMemberSummary,
  type FamilyPermissionLevel,
  type ShareReviewStatus,
  type StoreItemKind,
  type TaskIconKey,
  type WeekdayKey,
} from "../types";
import {
  buildDirectDriveMediaUrl,
  parseGoogleDriveIdFromInput,
} from "../drive/connector";
import {
  checkAndRecordRateLimit,
  generateChildId,
  generateDeviceToken43,
  generatePairingCode6,
  generateSettingsFileId,
  normalizeDigits,
  nowIso,
  randomId,
  resetRateLimit,
  riyadhNow,
  sha256Hex,
} from "./crypto";
import {
  STARTER_STORE_ITEM_IDS,
  ensureOfficialStoreSeeded,
  ensureStoreSchemaMigrated,
} from "./store-seed";

export class FamilyServiceError extends Error {
  readonly code: string;
  readonly status: number;

  constructor(code: string, message: string, status = 400) {
    super(message);
    this.name = "FamilyServiceError";
    this.code = code;
    this.status = status;
  }
}

export const ALL_WEEKDAYS: WeekdayKey[] = [
  "sat",
  "sun",
  "mon",
  "tue",
  "wed",
  "thu",
  "fri",
];

export const DEFAULT_CHILD_PLACES: ChildPlaces = {
  watch: true,
  stories: true,
  games: true,
  seeds: true,
  channels: true,
};

export const DEFAULT_CHILD_RULES: ChildRules = {
  quota_min: { day: 90, week: 540 },
  windows: {},
};

export function buildStarterDailyTasks(): ChildTaskDef[] {
  return [
    {
      id: "bed",
      title: TASK_ICON_META.bed.labelAr,
      icon: "bed",
      days: [...ALL_WEEKDAYS],
    },
    {
      id: "pray",
      title: TASK_ICON_META.pray.labelAr,
      icon: "pray",
      days: [...ALL_WEEKDAYS],
    },
    {
      id: "book",
      title: TASK_ICON_META.book.labelAr,
      icon: "book",
      days: [...ALL_WEEKDAYS],
    },
    {
      id: "tidy",
      title: TASK_ICON_META.tidy.labelAr,
      icon: "tidy",
      days: [...ALL_WEEKDAYS],
    },
  ];
}

export interface KidDeviceSummary {
  deviceId: string;
  deviceLabel: string;
  linkedAt: string;
  lastSeenAt: string;
}

export interface FamilyChildProfile {
  id: string;
  familyId: string;
  settingsFileId: string;
  name: string;
  color: string;
  places: ChildPlaces;
  tasks: ChildTaskDef[];
  confirmed: Record<string, string[]>;
  rules: ChildRules;
  messages: ChildMessage[];
  paired: boolean;
  devices: string[];
  deviceDetails: KidDeviceSummary[];
  todayCompletedTasks: string[];
  todayConfirmedTasks: string[];
  todayWatchedSec: number;
  createdAt: string;
  updatedAt: string;
}

export interface LibraryItemForChild {
  id: string;
  itemSource: "STORE" | "FAMILY";
  itemKind: StoreItemKind | "CHANNEL_LOGO";
  title: string;
  subtitle: string;
  description: string;
  category: string;
  ageRange: string;
  coverUrl: string;
  channelId: string | null;
  channelTitle: string;
  sourceMode: string;
  builtinSlug: string | null;
  driveFileId: string | null;
  driveFolderId: string | null;
  telegramFileId: string | null;
  enabled: boolean;
  isOfficial?: boolean;
  sharedBy?: string | null;
}

export interface ParentTaskNotification {
  familyId: string;
  parentTelegramIds: number[];
  childId: string;
  childName: string;
  taskId: string;
  taskTitle: string;
}

export type KidRpcResult =
  | {
      ok: true;
      code: string;
      expires_in: number;
      expires_at: string;
    }
  | {
      ok: true;
      status: "waiting";
      pending: true;
      expires_at: string;
    }
  | {
      ok: true;
      status: "linked";
      child_id: string;
      token: string;
      settings_file_id: string;
    }
  | {
      ok: true;
      config: ChildConfigPayload;
      today_completed_tasks: string[];
      today_watched_sec: number;
    }
  | {
      ok: true;
      ack: string[];
      accepted: number;
      duplicate: number;
      rejected: string[];
      notifyParents: ParentTaskNotification[];
    }
  | {
      ok: false;
      error: string;
      message: string;
    };

interface ChildRow {
  id: string;
  family_id: string;
  settings_file_id: string;
  name: string;
  color: string;
  places_json: string;
  tasks_json: string;
  confirmed_json: string;
  rules_json: string;
  messages_json: string;
  created_at: string;
  updated_at: string;
}

interface StoreCatalogRow {
  id: string;
  item_kind: StoreItemKind;
  title: string;
  subtitle: string;
  description: string;
  category: string;
  age_range: string;
  cover_url: string;
  drive_folder_id: string | null;
  drive_file_id: string | null;
  builtin_slug: string | null;
  payload_json: string;
  size_kb: number;
  is_official?: number;
}

interface FamilyItemRow {
  id: string;
  family_id: string;
  channel_id: string | null;
  channel_title: string | null;
  item_kind: "VIDEO" | "STORY" | "GAME" | "CHANNEL_LOGO";
  title: string;
  category: string;
  cover_url: string;
  source_mode: "GOOGLE_DRIVE" | "TELEGRAM_FILE" | "STORE_REF" | "BUILTIN";
  drive_file_id: string | null;
  telegram_file_id: string | null;
  store_item_id: string | null;
  mime_type: string;
  duration_sec: number;
  payload_json: string;
}

const VALID_ICONS = new Set<TaskIconKey>([
  "bed",
  "book",
  "help",
  "care",
  "tidy",
  "pray",
  "water",
]);
const VALID_DAYS = new Set<WeekdayKey>(ALL_WEEKDAYS);
const VALID_COLOR_RE = /^#[0-9A-Fa-f]{6}$/;
const VALID_DEVICE_ID_RE = /^[A-Za-z0-9_-]{8,64}$/;
const VALID_TOKEN_RE = /^[A-Za-z0-9_-]{32,128}$/;
const VALID_EVENT_ID_RE = /^[A-Za-z0-9_.:-]{1,64}$/;
const VALID_TARGET_ID_RE = /^[A-Za-z0-9_.:-]{1,128}$/;
const MAX_CHILD_TASKS = 48;

export function safeJsonParse<T>(raw: string | null | undefined, fallback: T): T {
  if (!raw) return fallback;
  try {
    const parsed = JSON.parse(raw) as T;
    return parsed ?? fallback;
  } catch {
    return fallback;
  }
}

function normalizePlaces(raw: Partial<ChildPlaces> | null | undefined): ChildPlaces {
  return {
    watch: typeof raw?.watch === "boolean" ? raw.watch : DEFAULT_CHILD_PLACES.watch,
    stories:
      typeof raw?.stories === "boolean" ? raw.stories : DEFAULT_CHILD_PLACES.stories,
    games: typeof raw?.games === "boolean" ? raw.games : DEFAULT_CHILD_PLACES.games,
    seeds: typeof raw?.seeds === "boolean" ? raw.seeds : DEFAULT_CHILD_PLACES.seeds,
    channels:
      typeof raw?.channels === "boolean"
        ? raw.channels
        : DEFAULT_CHILD_PLACES.channels,
  };
}

function normalizeRules(raw: Partial<ChildRules> | null | undefined): ChildRules {
  const day = Math.max(
    0,
    Math.min(720, Math.round(Number(raw?.quota_min?.day ?? 90) || 90))
  );
  const week = Math.max(
    0,
    Math.min(5040, Math.round(Number(raw?.quota_min?.week ?? 540) || 540))
  );
  const windows: Partial<Record<WeekdayKey, Array<[string, string]>>> = {};
  if (raw?.windows && typeof raw.windows === "object") {
    for (const wd of ALL_WEEKDAYS) {
      const slots = raw.windows[wd];
      if (Array.isArray(slots)) {
        const validSlots = slots.filter(
          (pair): pair is [string, string] =>
            Array.isArray(pair) &&
            pair.length === 2 &&
            typeof pair[0] === "string" &&
            typeof pair[1] === "string" &&
            /^([01]\d|2[0-3]):[0-5]\d$/.test(pair[0]) &&
            /^([01]\d|2[0-3]):[0-5]\d$/.test(pair[1])
        );
        if (validSlots.length > 0) {
          windows[wd] = validSlots;
        }
      }
    }
  }
  return {
    quota_min: { day, week },
    windows,
    ...(typeof raw?.quiet_mode === "boolean" ? { quiet_mode: raw.quiet_mode } : {}),
  };
}

function sanitizeTasks(tasks: ChildTaskDef[]): ChildTaskDef[] {
  if (!Array.isArray(tasks)) {
    throw new FamilyServiceError("bad_tasks", "قائمة المهام غير صالحة");
  }
  if (tasks.length > MAX_CHILD_TASKS) {
    throw new FamilyServiceError("bad_tasks", "تم تجاوز الحد الأقصى للمهام لدى الطفل");
  }
  const seen = new Set<string>();
  return tasks.map((t) => {
    const id =
      typeof t.id === "string" && t.id.trim()
        ? t.id.trim()
        : randomId("task").slice(0, 24);
    if (!/^[A-Za-z0-9_-]{1,32}$/.test(id) || seen.has(id)) {
      throw new FamilyServiceError("bad_task_id", "معرّف المهمة غير صالح أو مكرر");
    }
    seen.add(id);
    const title = typeof t.title === "string" ? t.title.trim() : "";
    if (!title || title.length > 60) {
      throw new FamilyServiceError("bad_task_title", "عنوان المهمة مطلوب");
    }
    const icon: TaskIconKey = VALID_ICONS.has(t.icon) ? t.icon : "book";
    const days = Array.isArray(t.days)
      ? ALL_WEEKDAYS.filter((d) => t.days.includes(d) && VALID_DAYS.has(d))
      : [...ALL_WEEKDAYS];
    return {
      id,
      title,
      icon,
      days: days.length > 0 ? days : [...ALL_WEEKDAYS],
    };
  });
}

function normalizePackTasks(rawTasks: unknown): ChildTaskDef[] {
  if (!Array.isArray(rawTasks) || rawTasks.length === 0) {
    throw new FamilyServiceError("bad_tasks", "حزمة المهام يجب أن تحتوي على مهمة واحدة على الأقل");
  }
  const normalizedInput = rawTasks.map((entry) => {
    if (!entry || typeof entry !== "object") {
      throw new FamilyServiceError("bad_tasks", "بيانات المهمة داخل الحزمة غير صالحة");
    }
    const t = entry as Record<string, unknown>;
    return {
      id: typeof t.id === "string" ? t.id : "",
      title: typeof t.title === "string" ? t.title : "",
      icon: (typeof t.icon === "string" ? t.icon : "book") as TaskIconKey,
      days: Array.isArray(t.days) ? (t.days as WeekdayKey[]) : [...ALL_WEEKDAYS],
    };
  });
  return sanitizeTasks(normalizedInput);
}

function mergeTasksIdempotently(
  existingTasks: ChildTaskDef[],
  incomingTasks: ChildTaskDef[]
): { merged: ChildTaskDef[]; addedCount: number } {
  const merged = [...existingTasks];
  const seenIds = new Set(existingTasks.map((t) => t.id));
  let addedCount = 0;
  for (const task of incomingTasks) {
    if (seenIds.has(task.id)) continue;
    if (merged.length >= MAX_CHILD_TASKS) break;
    merged.push(task);
    seenIds.add(task.id);
    addedCount++;
  }
  return { merged, addedCount };
}

async function assertChildInFamily(
  db: D1Database,
  familyId: string,
  childId: string
): Promise<ChildRow> {
  const row = await db
    .prepare(
      `SELECT id, family_id, settings_file_id, name, color,
              places_json, tasks_json, confirmed_json, rules_json, messages_json,
              created_at, updated_at
       FROM children
       WHERE id = ?1 AND family_id = ?2
       LIMIT 1`
    )
    .bind(childId, familyId)
    .first<ChildRow>();

  if (!row) {
    throw new FamilyServiceError(
      "not_found",
      "الطفل غير موجود أو لا ينتمي إلى هذه العائلة",
      404
    );
  }
  return row;
}

async function computeTodayActivityForChild(
  db: D1Database,
  childId: string,
  riyadhDate: string
): Promise<{ completedTasks: string[]; watchedSec: number }> {
  const eventsRes = await db
    .prepare(
      `SELECT event_type, target_id, duration_sec
       FROM kid_events
       WHERE child_id = ?1 AND riyadh_date = ?2
       ORDER BY occurred_at ASC, rowid ASC`
    )
    .bind(childId, riyadhDate)
    .all<{
      event_type: string;
      target_id: string;
      duration_sec: number;
    }>();

  const doneSet = new Set<string>();
  let watchedSec = 0;

  for (const ev of eventsRes.results || []) {
    if (ev.event_type === "task_done") {
      doneSet.add(ev.target_id);
    } else if (ev.event_type === "task_undone") {
      doneSet.delete(ev.target_id);
    } else if (ev.event_type === "watched") {
      watchedSec += Math.max(0, Number(ev.duration_sec) || 0);
    }
  }

  return {
    completedTasks: Array.from(doneSet),
    watchedSec,
  };
}

async function hydrateChildRow(
  db: D1Database,
  row: ChildRow,
  todayStr: string
): Promise<FamilyChildProfile> {
  const devicesRes = await db
    .prepare(
      `SELECT device_id, device_label, linked_at, last_seen_at
       FROM kid_devices
       WHERE child_id = ?1 AND family_id = ?2 AND is_active = 1
       ORDER BY device_id ASC`
    )
    .bind(row.id, row.family_id)
    .all<{
      device_id: string;
      device_label: string;
      linked_at: string;
      last_seen_at: string;
    }>();

  const deviceDetails: KidDeviceSummary[] = (devicesRes.results || []).map(
    (d) => ({
      deviceId: d.device_id,
      deviceLabel: d.device_label,
      linkedAt: d.linked_at,
      lastSeenAt: d.last_seen_at,
    })
  );
  const devices = deviceDetails.map((d) => d.deviceId);
  const confirmed = safeJsonParse<Record<string, string[]>>(
    row.confirmed_json,
    {}
  );
  const activity = await computeTodayActivityForChild(db, row.id, todayStr);

  return {
    id: row.id,
    familyId: row.family_id,
    settingsFileId: row.settings_file_id,
    name: row.name,
    color: row.color,
    places: normalizePlaces(safeJsonParse(row.places_json, DEFAULT_CHILD_PLACES)),
    tasks: safeJsonParse<ChildTaskDef[]>(row.tasks_json, []),
    confirmed,
    rules: normalizeRules(safeJsonParse(row.rules_json, DEFAULT_CHILD_RULES)),
    messages: safeJsonParse<ChildMessage[]>(row.messages_json, []),
    paired: devices.length > 0,
    devices,
    deviceDetails,
    todayCompletedTasks: activity.completedTasks,
    todayConfirmedTasks: confirmed[todayStr] || [],
    todayWatchedSec: activity.watchedSec,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

async function seedStarterPermissionsForChild(
  db: D1Database,
  familyId: string,
  childId: string,
  ts: string
): Promise<void> {
  const statements = STARTER_STORE_ITEM_IDS.map((storeId) =>
    db
      .prepare(
        `INSERT INTO child_item_permissions (
          family_id, child_id, item_source, item_id, enabled, updated_at
        ) VALUES (?1, ?2, 'STORE', ?3, 1, ?4)
        ON CONFLICT(child_id, item_source, item_id) DO NOTHING`
      )
      .bind(familyId, childId, storeId, ts)
  );
  await db.batch(statements);
}

async function mintUniqueChildIds(
  db: D1Database
): Promise<{ childId: string; settingsFileId: string }> {
  for (let attempt = 0; attempt < 15; attempt++) {
    const childId = generateChildId();
    const existing = await db
      .prepare("SELECT id FROM children WHERE id = ?1")
      .bind(childId)
      .first<{ id: string }>();
    if (!existing) {
      return {
        childId,
        settingsFileId: generateSettingsFileId(childId),
      };
    }
  }
  throw new FamilyServiceError("id_collision", "تعذّر توليد معرّف فريد للطفل", 500);
}

export async function ensureOfficialStoreSeededOnce(
  db: D1Database,
  env: Pick<Env, "OFFICIAL_STORE_VIDEOS_FOLDER_ID">
): Promise<void> {
  await ensureStoreSchemaMigrated(db);
  const existing = await db
    .prepare(
      "SELECT 1 AS ok FROM store_catalog WHERE id = 'pack_tasks_knowledge' LIMIT 1"
    )
    .first<{ ok: number }>();
  if (!existing) {
    await ensureOfficialStoreSeeded(db, env);
  }
}

/**
 * Multi-tenant family bootstrap for a Telegram parent.
 * Seeds official store, finds or creates isolated family, and provisions 1 starter child
 * with 4 daily tasks + 3 official stories + 4 official games enabled out of the box.
 */
export async function ensureFamilyForParent(
  db: D1Database,
  env: Pick<Env, "OFFICIAL_STORE_VIDEOS_FOLDER_ID">,
  tgUser: { id: number; first_name: string }
): Promise<{
  familyId: string;
  familyTitle: string;
  isNew: boolean;
  childCount: number;
}> {
  await ensureOfficialStoreSeededOnce(db, env);
  await ensureFamilyGovernanceSchema(db);

  const existingParent = await db
    .prepare(
      `SELECT f.id AS family_id, f.title AS family_title, f.owner_telegram_id, fp.role
       FROM family_parents fp
       INNER JOIN families f ON f.id = fp.family_id
       WHERE fp.telegram_user_id = ?1
       ORDER BY CASE WHEN fp.role = 'OWNER' THEN 0 ELSE 1 END, fp.created_at ASC
       LIMIT 1`
    )
    .bind(tgUser.id)
    .first<{
      family_id: string;
      family_title: string;
      owner_telegram_id: number;
      role: "OWNER" | "CO_PARENT";
    }>();

  if (existingParent) {
    const ts = nowIso();
    const displayName = (tgUser.first_name || "").trim() || "ولي الأمر";
    const isOwner =
      existingParent.role === "OWNER" ||
      Number(existingParent.owner_telegram_id) === tgUser.id;
    await db
      .prepare(
        `INSERT INTO family_member_profiles (
          family_id, telegram_user_id, display_name, relation_label,
          permission_level, invited_by_telegram_id, last_active_at, created_at
        ) VALUES (?1, ?2, ?3, 'ولي أمر', ?4, NULL, ?5, ?5)
        ON CONFLICT(family_id, telegram_user_id) DO UPDATE SET
          last_active_at = excluded.last_active_at,
          display_name = CASE
            WHEN TRIM(family_member_profiles.display_name) = '' THEN excluded.display_name
            ELSE family_member_profiles.display_name
          END`
      )
      .bind(
        existingParent.family_id,
        String(tgUser.id),
        displayName,
        isOwner ? "OWNER" : "MONITOR",
        ts
      )
      .run();

    const countRow = await db
      .prepare(
        "SELECT COUNT(*) AS cnt FROM children WHERE family_id = ?1"
      )
      .bind(existingParent.family_id)
      .first<{ cnt: number }>();

    return {
      familyId: existingParent.family_id,
      familyTitle: existingParent.family_title,
      isNew: false,
      childCount: Number(countRow?.cnt ?? 0),
    };
  }

  const ts = nowIso();
  const displayName = (tgUser.first_name || "").trim() || "ولي الأمر";
  const familyId = randomId("fam");
  const familyTitle = `حديقة أسرة ${displayName}`;

  const famIns = await db
    .prepare(
      `INSERT OR IGNORE INTO families (
        id, title, owner_telegram_id, created_at, updated_at
      ) VALUES (?1, ?2, ?3, ?4, ?5)`
    )
    .bind(familyId, familyTitle, tgUser.id, ts, ts)
    .run();

  if ((famIns.meta?.changes ?? 0) === 0) {
    const raced = await db
      .prepare(
        "SELECT id, title FROM families WHERE owner_telegram_id = ?1 LIMIT 1"
      )
      .bind(tgUser.id)
      .first<{ id: string; title: string }>();
    if (raced) {
      await db.batch([
        db
          .prepare(
            `INSERT OR IGNORE INTO family_parents (
              family_id, telegram_user_id, display_name, role, created_at
            ) VALUES (?1, ?2, ?3, 'OWNER', ?4)`
          )
          .bind(raced.id, tgUser.id, displayName, ts),
        db
          .prepare(
            `INSERT OR IGNORE INTO family_member_profiles (
              family_id, telegram_user_id, display_name, relation_label,
              permission_level, invited_by_telegram_id, last_active_at, created_at
            ) VALUES (?1, ?2, ?3, 'ولي أمر', 'OWNER', NULL, ?4, ?4)`
          )
          .bind(raced.id, String(tgUser.id), displayName, ts),
      ]);
      const countRow = await db
        .prepare("SELECT COUNT(*) AS cnt FROM children WHERE family_id = ?1")
        .bind(raced.id)
        .first<{ cnt: number }>();
      return {
        familyId: raced.id,
        familyTitle: raced.title,
        isNew: false,
        childCount: Number(countRow?.cnt ?? 0),
      };
    }
  }

  await db.batch([
    db
      .prepare(
        `INSERT OR IGNORE INTO family_parents (
          family_id, telegram_user_id, display_name, role, created_at
        ) VALUES (?1, ?2, ?3, 'OWNER', ?4)`
      )
      .bind(familyId, tgUser.id, displayName, ts),
    db
      .prepare(
        `INSERT OR IGNORE INTO family_member_profiles (
          family_id, telegram_user_id, display_name, relation_label,
          permission_level, invited_by_telegram_id, last_active_at, created_at
        ) VALUES (?1, ?2, ?3, 'ولي أمر', 'OWNER', NULL, ?4, ?4)`
      )
      .bind(familyId, String(tgUser.id), displayName, ts),
  ]);

  const { childId, settingsFileId } = await mintUniqueChildIds(db);
  const starterTasks = buildStarterDailyTasks();

  await db
    .prepare(
      `INSERT INTO children (
        id, family_id, settings_file_id, name, color,
        places_json, tasks_json, confirmed_json, rules_json, messages_json,
        created_at, updated_at
      ) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, '{}', ?8, '[]', ?9, ?10)`
    )
    .bind(
      childId,
      familyId,
      settingsFileId,
      "الطفل ١",
      CHILD_PROFILE_COLORS[0],
      JSON.stringify(DEFAULT_CHILD_PLACES),
      JSON.stringify(starterTasks),
      JSON.stringify(DEFAULT_CHILD_RULES),
      ts,
      ts
    )
    .run();

  await seedStarterPermissionsForChild(db, familyId, childId, ts);

  return {
    familyId,
    familyTitle,
    isNew: true,
    childCount: 1,
  };
}

export async function getFamilyForTelegramUser(
  db: D1Database,
  telegramUserId: number
): Promise<{
  familyId: string;
  familyTitle: string;
  role: "OWNER" | "CO_PARENT";
  driveRootFolderId: string | null;
  driveVideosFolderId: string | null;
  driveStoriesFolderId: string | null;
  driveGamesFolderId: string | null;
} | null> {
  const row = await db
    .prepare(
      `SELECT f.id, f.title, fp.role,
              f.drive_root_folder_id, f.drive_videos_folder_id,
              f.drive_stories_folder_id, f.drive_games_folder_id
       FROM family_parents fp
       INNER JOIN families f ON f.id = fp.family_id
       WHERE fp.telegram_user_id = ?1
       ORDER BY CASE WHEN fp.role = 'OWNER' THEN 0 ELSE 1 END
       LIMIT 1`
    )
    .bind(telegramUserId)
    .first<{
      id: string;
      title: string;
      role: "OWNER" | "CO_PARENT";
      drive_root_folder_id: string | null;
      drive_videos_folder_id: string | null;
      drive_stories_folder_id: string | null;
      drive_games_folder_id: string | null;
    }>();

  if (!row) return null;
  return {
    familyId: row.id,
    familyTitle: row.title,
    role: row.role,
    driveRootFolderId: row.drive_root_folder_id,
    driveVideosFolderId: row.drive_videos_folder_id,
    driveStoriesFolderId: row.drive_stories_folder_id,
    driveGamesFolderId: row.drive_games_folder_id,
  };
}

export async function addCoParentToFamily(
  db: D1Database,
  familyId: string,
  coParent: { telegramUserId: number; displayName: string },
  options?: {
    permissionLevel?: Exclude<FamilyPermissionLevel, "OWNER">;
    relationLabel?: string;
    invitedByTelegramId?: number | string | null;
  }
): Promise<void> {
  await ensureFamilyGovernanceSchema(db);
  const fam = await db
    .prepare("SELECT id FROM families WHERE id = ?1")
    .bind(familyId)
    .first<{ id: string }>();
  if (!fam) {
    throw new FamilyServiceError("not_found", "العائلة غير موجودة", 404);
  }
  const ts = nowIso();
  const displayName = coParent.displayName.trim() || "ولي أمر مشارك";
  const perm = normalizeInvitablePermission(options?.permissionLevel ?? "MONITOR");
  const relationLabel = sanitizeRelationLabel(options?.relationLabel);
  const invitedBy = options?.invitedByTelegramId
    ? String(options.invitedByTelegramId).trim()
    : null;

  await db.batch([
    db
      .prepare(
        `INSERT INTO family_parents (family_id, telegram_user_id, display_name, role, created_at)
         VALUES (?1, ?2, ?3, 'CO_PARENT', ?4)
         ON CONFLICT(family_id, telegram_user_id) DO UPDATE SET
           display_name = excluded.display_name`
      )
      .bind(familyId, coParent.telegramUserId, displayName, ts),
    db
      .prepare(
        `INSERT INTO family_member_profiles (
          family_id, telegram_user_id, display_name, relation_label,
          permission_level, invited_by_telegram_id, last_active_at, created_at
        ) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?7)
        ON CONFLICT(family_id, telegram_user_id) DO UPDATE SET
          display_name = excluded.display_name,
          relation_label = excluded.relation_label,
          permission_level = excluded.permission_level`
      )
      .bind(
        familyId,
        String(coParent.telegramUserId),
        displayName,
        relationLabel,
        perm,
        invitedBy,
        ts
      ),
  ]);
}

export async function listFamilyChildren(
  db: D1Database,
  familyId: string
): Promise<FamilyChildProfile[]> {
  const rows = await db
    .prepare(
      `SELECT id, family_id, settings_file_id, name, color,
              places_json, tasks_json, confirmed_json, rules_json, messages_json,
              created_at, updated_at
       FROM children
       WHERE family_id = ?1
       ORDER BY created_at ASC, rowid ASC`
    )
    .bind(familyId)
    .all<ChildRow>();

  const todayStr = riyadhNow().dateStr;
  const results: FamilyChildProfile[] = [];
  for (const row of rows.results || []) {
    results.push(await hydrateChildRow(db, row, todayStr));
  }
  return results;
}

export async function getFamilyChild(
  db: D1Database,
  familyId: string,
  childId: string
): Promise<FamilyChildProfile> {
  const row = await assertChildInFamily(db, familyId, childId);
  return hydrateChildRow(db, row, riyadhNow().dateStr);
}

export async function createChildProfile(
  db: D1Database,
  familyId: string,
  input: { name: string; color?: string }
): Promise<FamilyChildProfile> {
  const fam = await db
    .prepare("SELECT id FROM families WHERE id = ?1")
    .bind(familyId)
    .first<{ id: string }>();
  if (!fam) {
    throw new FamilyServiceError("not_found", "العائلة غير موجودة", 404);
  }

  const countRow = await db
    .prepare("SELECT COUNT(*) AS cnt FROM children WHERE family_id = ?1")
    .bind(familyId)
    .first<{ cnt: number }>();
  const currentCount = Number(countRow?.cnt ?? 0);
  if (currentCount >= 12) {
    throw new FamilyServiceError("limit", "الحد الأقصى ١٢ طفلًا لكل عائلة");
  }

  const cleanName = (input.name || "").trim();
  if (!cleanName || cleanName.length > 32) {
    throw new FamilyServiceError(
      "bad_name",
      "اسم الطفل يجب أن يكون من ١ إلى ٣٢ حرفًا"
    );
  }

  const chosenColor =
    input.color && VALID_COLOR_RE.test(input.color)
      ? input.color
      : CHILD_PROFILE_COLORS[currentCount % CHILD_PROFILE_COLORS.length];

  const { childId, settingsFileId } = await mintUniqueChildIds(db);
  const ts = nowIso();
  const starterTasks = buildStarterDailyTasks();

  await db
    .prepare(
      `INSERT INTO children (
        id, family_id, settings_file_id, name, color,
        places_json, tasks_json, confirmed_json, rules_json, messages_json,
        created_at, updated_at
      ) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, '{}', ?8, '[]', ?9, ?10)`
    )
    .bind(
      childId,
      familyId,
      settingsFileId,
      cleanName,
      chosenColor,
      JSON.stringify(DEFAULT_CHILD_PLACES),
      JSON.stringify(starterTasks),
      JSON.stringify(DEFAULT_CHILD_RULES),
      ts,
      ts
    )
    .run();

  await seedStarterPermissionsForChild(db, familyId, childId, ts);
  return getFamilyChild(db, familyId, childId);
}

export async function updateChildProfile(
  db: D1Database,
  familyId: string,
  childId: string,
  patch: {
    name?: string;
    color?: string;
    places?: Partial<ChildPlaces>;
    tasks?: ChildTaskDef[];
    rules?: Partial<ChildRules>;
    appendMessage?: string | { text: string; until?: string | null };
    messages?: ChildMessage[];
  }
): Promise<FamilyChildProfile> {
  const current = await assertChildInFamily(db, familyId, childId);

  let nextName = current.name;
  if (patch.name !== undefined) {
    if (typeof patch.name !== "string") {
      throw new FamilyServiceError(
        "bad_name",
        "اسم الطفل يجب أن يكون من ١ إلى ٣٢ حرفًا"
      );
    }
    const trimmed = patch.name.trim();
    if (!trimmed || trimmed.length > 32) {
      throw new FamilyServiceError(
        "bad_name",
        "اسم الطفل يجب أن يكون من ١ إلى ٣٢ حرفًا"
      );
    }
    nextName = trimmed;
  }

  let nextColor = current.color;
  if (patch.color !== undefined) {
    if (!VALID_COLOR_RE.test(patch.color)) {
      throw new FamilyServiceError("bad_color", "لون الملف غير صالح");
    }
    nextColor = patch.color;
  }

  const currentPlaces = normalizePlaces(
    safeJsonParse(current.places_json, DEFAULT_CHILD_PLACES)
  );
  const nextPlaces = patch.places
    ? normalizePlaces({ ...currentPlaces, ...patch.places })
    : currentPlaces;

  let nextTasks = safeJsonParse<ChildTaskDef[]>(current.tasks_json, []);
  const nextConfirmed = safeJsonParse<Record<string, string[]>>(
    current.confirmed_json,
    {}
  );
  if (patch.tasks !== undefined) {
    nextTasks = sanitizeTasks(patch.tasks);
    const validIds = new Set(nextTasks.map((t) => t.id));
    for (const dateKey of Object.keys(nextConfirmed)) {
      const filtered = (nextConfirmed[dateKey] || []).filter((id) =>
        validIds.has(id)
      );
      if (filtered.length > 0) {
        nextConfirmed[dateKey] = filtered;
      } else {
        delete nextConfirmed[dateKey];
      }
    }
  }

  const currentRules = normalizeRules(
    safeJsonParse(current.rules_json, DEFAULT_CHILD_RULES)
  );
  const nextRules = patch.rules
    ? normalizeRules({
        quota_min: {
          ...currentRules.quota_min,
          ...(patch.rules.quota_min || {}),
        },
        windows:
          patch.rules.windows !== undefined
            ? patch.rules.windows
            : currentRules.windows,
        quiet_mode:
          patch.rules.quiet_mode !== undefined
            ? patch.rules.quiet_mode
            : currentRules.quiet_mode,
      })
    : currentRules;

  let nextMessages = safeJsonParse<ChildMessage[]>(current.messages_json, []);
  if (Array.isArray(patch.messages)) {
    nextMessages = patch.messages
      .filter((m) => m && typeof m.text === "string" && m.text.trim())
      .slice(-20)
      .map((m) => ({
        id: m.id || randomId("msg"),
        text: m.text.trim().slice(0, 280),
        at: m.at || nowIso(),
        until: m.until ?? null,
      }));
  }
  if (patch.appendMessage !== undefined) {
    const rawMsg =
      typeof patch.appendMessage === "string"
        ? { text: patch.appendMessage, until: null }
        : patch.appendMessage;
    const cleanText = (rawMsg.text || "").trim();
    if (cleanText) {
      nextMessages = [
        ...nextMessages,
        {
          id: randomId("msg"),
          text: cleanText.slice(0, 280),
          at: nowIso(),
          until: rawMsg.until ?? null,
        },
      ].slice(-20);
    }
  }

  const ts = nowIso();
  await db
    .prepare(
      `UPDATE children
       SET name = ?1,
           color = ?2,
           places_json = ?3,
           tasks_json = ?4,
           confirmed_json = ?5,
           rules_json = ?6,
           messages_json = ?7,
           updated_at = ?8
       WHERE id = ?9 AND family_id = ?10`
    )
    .bind(
      nextName,
      nextColor,
      JSON.stringify(nextPlaces),
      JSON.stringify(nextTasks),
      JSON.stringify(nextConfirmed),
      JSON.stringify(nextRules),
      JSON.stringify(nextMessages),
      ts,
      childId,
      familyId
    )
    .run();

  return getFamilyChild(db, familyId, childId);
}

export async function deleteChildProfile(
  db: D1Database,
  familyId: string,
  childId: string
): Promise<{ deleted: true; childId: string }> {
  await assertChildInFamily(db, familyId, childId);

  await db.batch([
    db
      .prepare(
        `UPDATE pairing_codes
         SET status = 'EXPIRED', one_time_token = NULL
         WHERE linked_child_id = ?1 AND linked_family_id = ?2`
      )
      .bind(childId, familyId),
    db
      .prepare("DELETE FROM kid_devices WHERE child_id = ?1 AND family_id = ?2")
      .bind(childId, familyId),
    db
      .prepare("DELETE FROM children WHERE id = ?1 AND family_id = ?2")
      .bind(childId, familyId),
  ]);

  return { deleted: true, childId };
}

/**
 * Links a kid device using its 6-digit pairing code (accepts Eastern Arabic & Persian digits).
 * Mints a 43-char CSPRNG token, stores ONLY sha256(token) in `kid_devices`, and stages
 * `one_time_token` in `pairing_codes` for single-use pickup by `pair_poll`.
 */
export async function linkKidDeviceByCode(
  db: D1Database,
  familyId: string,
  childId: string,
  rawCode: string,
  deviceLabel = "جهاز الطفل"
): Promise<{
  ok: true;
  childId: string;
  deviceId: string;
  settingsFileId: string;
}> {
  const child = await assertChildInFamily(db, familyId, childId);

  const rl = await checkAndRecordRateLimit(
    db,
    `parent_link:${familyId}`,
    10,
    600
  );
  if (!rl.allowed) {
    throw new FamilyServiceError(
      "rate_limit",
      "محاولات ربط كثيرة، يرجى الانتظار بضع دقائق",
      429
    );
  }

  const normalizedCode = normalizeDigits(String(rawCode ?? "")).replace(
    /\s+/g,
    ""
  );
  if (!/^\d{6}$/.test(normalizedCode)) {
    throw new FamilyServiceError("bad_code", "رمز الإقران يجب أن يتكون من ٦ أرقام");
  }

  const ts = nowIso();
  const pairing = await db
    .prepare(
      `SELECT code, device_id, status, one_time_token, expires_at
       FROM pairing_codes
       WHERE code = ?1
       LIMIT 1`
    )
    .bind(normalizedCode)
    .first<{
      code: string;
      device_id: string;
      status: string;
      one_time_token: string | null;
      expires_at: string;
    }>();

  if (
    !pairing ||
    pairing.status !== "WAITING" ||
    pairing.one_time_token !== null ||
    pairing.expires_at <= ts
  ) {
    throw new FamilyServiceError(
      "bad_code",
      "رمز الإقران غير صحيح أو منتهي الصلاحية"
    );
  }

  const token = generateDeviceToken43();
  const tokenSha256 = await sha256Hex(token);

  const claimRes = await db
    .prepare(
      `UPDATE pairing_codes
       SET status = 'LINKED',
           linked_family_id = ?1,
           linked_child_id = ?2,
           one_time_token = ?3,
           settings_file_id = ?4
       WHERE code = ?5 AND status = 'WAITING' AND expires_at > ?6`
    )
    .bind(
      familyId,
      childId,
      token,
      child.settings_file_id,
      normalizedCode,
      ts
    )
    .run();

  if ((claimRes.meta?.changes ?? 0) === 0) {
    throw new FamilyServiceError(
      "bad_code",
      "تم استخدام الرمز أو انتهت صلاحيته"
    );
  }

  // Drop any older binding for the same physical device_id inside this family before binding fresh token hash
  await db.batch([
    db
      .prepare(
        "DELETE FROM kid_devices WHERE family_id = ?1 AND device_id = ?2"
      )
      .bind(familyId, pairing.device_id),
    db
      .prepare(
        `INSERT INTO kid_devices (
          token_sha256, family_id, child_id, device_id, device_label,
          is_active, linked_at, last_seen_at
        ) VALUES (?1, ?2, ?3, ?4, ?5, 1, ?6, ?7)`
      )
      .bind(
        tokenSha256,
        familyId,
        childId,
        pairing.device_id,
        deviceLabel.trim() || "جهاز الطفل",
        ts,
        ts
      ),
    db
      .prepare(
        "UPDATE children SET updated_at = ?1 WHERE id = ?2 AND family_id = ?3"
      )
      .bind(ts, childId, familyId),
  ]);

  await resetRateLimit(db, `parent_link:${familyId}`);

  return {
    ok: true,
    childId,
    deviceId: pairing.device_id,
    settingsFileId: child.settings_file_id,
  };
}

export async function unlinkKidDevice(
  db: D1Database,
  familyId: string,
  childId: string,
  deviceId: string
): Promise<{ ok: true; paired: boolean; remainingDevices: number }> {
  await assertChildInFamily(db, familyId, childId);

  const delRes =
    deviceId === "*"
      ? await db
          .prepare(
            "DELETE FROM kid_devices WHERE family_id = ?1 AND child_id = ?2"
          )
          .bind(familyId, childId)
          .run()
      : await db
          .prepare(
            "DELETE FROM kid_devices WHERE family_id = ?1 AND child_id = ?2 AND device_id = ?3"
          )
          .bind(familyId, childId, deviceId)
          .run();

  if ((delRes.meta?.changes ?? 0) === 0) {
    throw new FamilyServiceError(
      "not_found",
      "الجهاز غير مربوط بهذا الطفل",
      404
    );
  }

  if (deviceId !== "*") {
    await db
      .prepare(
        `UPDATE pairing_codes
         SET status = 'EXPIRED', one_time_token = NULL
         WHERE device_id = ?1 AND linked_family_id = ?2 AND linked_child_id = ?3`
      )
      .bind(deviceId, familyId, childId)
      .run();
  }

  const ts = nowIso();
  await db
    .prepare(
      "UPDATE children SET updated_at = ?1 WHERE id = ?2 AND family_id = ?3"
    )
    .bind(ts, childId, familyId)
    .run();

  const remRow = await db
    .prepare(
      "SELECT COUNT(*) AS cnt FROM kid_devices WHERE family_id = ?1 AND child_id = ?2 AND is_active = 1"
    )
    .bind(familyId, childId)
    .first<{ cnt: number }>();
  const remainingDevices = Number(remRow?.cnt ?? 0);

  return {
    ok: true,
    paired: remainingDevices > 0,
    remainingDevices,
  };
}

export async function confirmChildTaskToday(
  db: D1Database,
  familyId: string,
  childId: string,
  taskId: string,
  on: boolean
): Promise<{ date: string; confirmed: string[] }> {
  const child = await assertChildInFamily(db, familyId, childId);
  const tasks = safeJsonParse<ChildTaskDef[]>(child.tasks_json, []);
  if (!tasks.some((t) => t.id === taskId)) {
    throw new FamilyServiceError("not_found", "المهمة غير موجودة لهذا الطفل", 404);
  }

  const now = new Date();
  const today = riyadhNow(now).dateStr;
  const cutoff = riyadhNow(new Date(now.getTime() - 30 * 86_400_000)).dateStr;
  const confirmed = safeJsonParse<Record<string, string[]>>(
    child.confirmed_json,
    {}
  );

  const currentList = (confirmed[today] || []).filter((id) => id !== taskId);
  if (on) {
    currentList.push(taskId);
  }
  if (currentList.length > 0) {
    confirmed[today] = currentList;
  } else {
    delete confirmed[today];
  }

  for (const d of Object.keys(confirmed)) {
    if (d < cutoff) {
      delete confirmed[d];
    }
  }

  await db
    .prepare(
      `UPDATE children
       SET confirmed_json = ?1, updated_at = ?2
       WHERE id = ?3 AND family_id = ?4`
    )
    .bind(JSON.stringify(confirmed), nowIso(), childId, familyId)
    .run();

  return {
    date: today,
    confirmed: confirmed[today] || [],
  };
}

export async function setChildItemPermission(
  db: D1Database,
  familyId: string,
  childId: string,
  itemSource: "STORE" | "FAMILY",
  itemId: string,
  enabled: boolean
): Promise<{
  childId: string;
  itemSource: "STORE" | "FAMILY";
  itemId: string;
  enabled: boolean;
}> {
  await assertChildInFamily(db, familyId, childId);

  if (itemSource === "STORE") {
    const storeItem = await db
      .prepare("SELECT id FROM store_catalog WHERE id = ?1")
      .bind(itemId)
      .first<{ id: string }>();
    if (!storeItem) {
      throw new FamilyServiceError(
        "not_found",
        "عنصر المتجر غير موجود",
        404
      );
    }
  } else {
    const famItem = await db
      .prepare(
        "SELECT id FROM family_items WHERE id = ?1 AND family_id = ?2"
      )
      .bind(itemId, familyId)
      .first<{ id: string }>();
    if (!famItem) {
      throw new FamilyServiceError(
        "not_found",
        "العنصر غير موجود في مكتبة هذه العائلة",
        404
      );
    }
  }

  const ts = nowIso();
  await db.batch([
    db
      .prepare(
        `INSERT INTO child_item_permissions (
          family_id, child_id, item_source, item_id, enabled, updated_at
        ) VALUES (?1, ?2, ?3, ?4, ?5, ?6)
        ON CONFLICT(child_id, item_source, item_id) DO UPDATE SET
          enabled = excluded.enabled,
          updated_at = excluded.updated_at`
      )
      .bind(familyId, childId, itemSource, itemId, enabled ? 1 : 0, ts),
    db
      .prepare(
        "UPDATE children SET updated_at = ?1 WHERE id = ?2 AND family_id = ?3"
      )
      .bind(ts, childId, familyId),
  ]);

  return { childId, itemSource, itemId, enabled };
}

export async function listStoreAndFamilyLibraryForChild(
  db: D1Database,
  familyId: string,
  childId: string
): Promise<{
  storeItems: LibraryItemForChild[];
  familyItems: LibraryItemForChild[];
  allItems: LibraryItemForChild[];
}> {
  await assertChildInFamily(db, familyId, childId);

  const [storeRes, familyRes, permsRes] = await Promise.all([
    db
      .prepare(
        `SELECT id, item_kind, title, subtitle, description, category, age_range,
                cover_url, drive_folder_id, drive_file_id, builtin_slug, payload_json, size_kb, is_official
         FROM store_catalog
         WHERE is_published = 1
         ORDER BY rowid ASC`
      )
      .all<StoreCatalogRow>(),
    db
      .prepare(
        `SELECT fi.id, fi.family_id, fi.channel_id, fc.title AS channel_title,
                fi.item_kind, fi.title, fi.category, fi.cover_url, fi.source_mode,
                fi.drive_file_id, fi.telegram_file_id, fi.store_item_id,
                fi.mime_type, fi.duration_sec, fi.payload_json
         FROM family_items fi
         LEFT JOIN family_channels fc
           ON fc.id = fi.channel_id AND fc.family_id = fi.family_id
         WHERE fi.family_id = ?1 AND fi.item_kind != 'CHANNEL_LOGO'
         ORDER BY fi.created_at DESC, fi.rowid DESC`
      )
      .bind(familyId)
      .all<FamilyItemRow>(),
    db
      .prepare(
        `SELECT item_source, item_id, enabled
         FROM child_item_permissions
         WHERE child_id = ?1 AND family_id = ?2`
      )
      .bind(childId, familyId)
      .all<{
        item_source: "STORE" | "FAMILY";
        item_id: string;
        enabled: number;
      }>(),
  ]);

  const permMap = new Map<string, number>();
  for (const p of permsRes.results || []) {
    permMap.set(`${p.item_source}:${p.item_id}`, Number(p.enabled));
  }

  const storeItems: LibraryItemForChild[] = (storeRes.results || []).map(
    (s) => ({
      id: s.id,
      itemSource: "STORE",
      itemKind: s.item_kind,
      title: s.title,
      subtitle: s.subtitle,
      description: s.description,
      category: s.category,
      ageRange: s.age_range,
      coverUrl: sanitizeSafeUrl(s.cover_url) ?? DEFAULT_COVER_BY_KIND[s.item_kind],
      channelId: null,
      channelTitle: "متجر ومكتبة حدائق المشتركة",
      sourceMode: s.builtin_slug ? "BUILTIN" : "STORE_REF",
      builtinSlug: s.builtin_slug,
      driveFileId: s.drive_file_id,
      driveFolderId: s.drive_folder_id,
      telegramFileId: null,
      enabled: permMap.get(`STORE:${s.id}`) === 1,
      isOfficial: Number(s.is_official ?? 1) === 1,
      sharedBy: null,
    })
  );

  const familyItems: LibraryItemForChild[] = (familyRes.results || []).map(
    (f) => {
      const payload = safeJsonParse<Record<string, unknown>>(f.payload_json, {});
      const sharedBy =
        typeof payload.sharedBy === "string" && payload.sharedBy.trim()
          ? payload.sharedBy.trim()
          : null;
      return {
        id: f.id,
        itemSource: "FAMILY",
        itemKind: f.item_kind,
        title: f.title,
        subtitle:
          f.channel_title ||
          (sharedBy ? `مشاركة من ${sharedBy}` : "مكتبة العائلة"),
        description: "",
        category: f.category,
        ageRange: "جميع الأعمار",
        coverUrl:
          sanitizeSafeUrl(f.cover_url) ??
          DEFAULT_COVER_BY_KIND[f.item_kind as StoreItemKind] ??
          SAFE_FALLBACK_COVER,
        channelId: f.channel_id,
        channelTitle: f.channel_title || "مكتبة العائلة",
        sourceMode: f.source_mode,
        builtinSlug: null,
        driveFileId: f.drive_file_id,
        driveFolderId: null,
        telegramFileId: f.telegram_file_id,
        // Family items are default-enabled for family children unless explicitly disabled (enabled === 0)
        enabled: permMap.get(`FAMILY:${f.id}`) !== 0,
        isOfficial: false,
        sharedBy,
      };
    }
  );

  return {
    storeItems,
    familyItems,
    allItems: [...storeItems, ...familyItems],
  };
}

export async function listFamilyChannels(
  db: D1Database,
  familyId: string
): Promise<
  Array<{
    id: string;
    channelKind: "VIDEOS" | "STORIES" | "GAMES";
    title: string;
    coverUrl: string;
    driveFolderId: string | null;
  }>
> {
  const res = await db
    .prepare(
      `SELECT id, channel_kind, title, cover_url, drive_folder_id
       FROM family_channels
       WHERE family_id = ?1
       ORDER BY sort_order ASC, created_at ASC`
    )
    .bind(familyId)
    .all<{
      id: string;
      channel_kind: "VIDEOS" | "STORIES" | "GAMES";
      title: string;
      cover_url: string;
      drive_folder_id: string | null;
    }>();

  return (res.results || []).map((r) => ({
    id: r.id,
    channelKind: r.channel_kind,
    title: r.title,
    coverUrl: sanitizeSafeUrl(r.cover_url) ?? "/assets/art/sea.jpg",
    driveFolderId: r.drive_folder_id,
  }));
}

export async function addFamilyMediaItem(
  db: D1Database,
  familyId: string,
  params: {
    channelId?: string | null;
    newChannelTitle?: string;
    itemKind: "VIDEO" | "STORY" | "GAME" | "CHANNEL_LOGO";
    title: string;
    category?: string;
    coverUrl?: string;
    sourceMode: "GOOGLE_DRIVE" | "TELEGRAM_FILE" | "STORE_REF" | "BUILTIN";
    driveFileId?: string;
    telegramFileId?: string;
    storeItemId?: string;
    mimeType?: string;
    durationSec?: number;
    payload?: Record<string, unknown>;
    enableForAllChildren?: boolean;
  }
): Promise<{
  itemId: string;
  channelId: string | null;
  familyId: string;
  title: string;
}> {
  const fam = await db
    .prepare("SELECT id FROM families WHERE id = ?1")
    .bind(familyId)
    .first<{ id: string }>();
  if (!fam) {
    throw new FamilyServiceError("not_found", "العائلة غير موجودة", 404);
  }

  const cleanTitle = (params.title || "").trim();
  if (!cleanTitle) {
    throw new FamilyServiceError("bad_title", "عنوان العنصر مطلوب");
  }

  const ts = nowIso();
  let resolvedChannelId: string | null = params.channelId ?? null;

  const clean = sanitizeSafeUrl(params.coverUrl);
  const resolvedCover = clean ?? "/assets/art/garden.jpg";
  if (resolvedChannelId) {
    const ch = await db
      .prepare(
        "SELECT id FROM family_channels WHERE id = ?1 AND family_id = ?2"
      )
      .bind(resolvedChannelId, familyId)
      .first<{ id: string }>();
    if (!ch) {
      throw new FamilyServiceError(
        "not_found",
        "القناة غير موجودة في هذه العائلة",
        404
      );
    }
  } else if (params.newChannelTitle && params.newChannelTitle.trim()) {
    const channelKind: "VIDEOS" | "STORIES" | "GAMES" =
      params.itemKind === "STORY"
        ? "STORIES"
        : params.itemKind === "GAME"
        ? "GAMES"
        : "VIDEOS";
    resolvedChannelId = randomId("fch");
    await db
      .prepare(
        `INSERT INTO family_channels (
          id, family_id, channel_kind, title, cover_url, drive_folder_id, sort_order, created_at
        ) VALUES (?1, ?2, ?3, ?4, ?5, NULL, 0, ?6)`
      )
      .bind(
        resolvedChannelId,
        familyId,
        channelKind,
        params.newChannelTitle.trim(),
        resolvedCover,
        ts
      )
      .run();
  }

  const defaultCover =
    params.itemKind === "STORY"
      ? "/assets/art/stories.jpg"
      : params.itemKind === "GAME"
      ? "/assets/art/drawing.jpg"
      : "/assets/art/nature.jpg";

  const sanitizedItemPayload =
    params.itemKind === "CHANNEL_LOGO"
      ? params.payload || {}
      : sanitizeSharePayload(params.itemKind, params.payload || {});

  const itemId = randomId("fit");
  await db
    .prepare(
      `INSERT INTO family_items (
        id, family_id, channel_id, item_kind, title, category, cover_url,
        source_mode, drive_file_id, telegram_file_id, store_item_id,
        mime_type, duration_sec, payload_json, created_at
      ) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?13, ?14, ?15)`
    )
    .bind(
      itemId,
      familyId,
      resolvedChannelId,
      params.itemKind,
      cleanTitle,
      (params.category || "مكتبة العائلة").trim(),
      clean ?? defaultCover,
      params.sourceMode,
      params.driveFileId ?? null,
      params.telegramFileId ?? null,
      params.storeItemId ?? null,
      params.mimeType || "application/octet-stream",
      Math.max(0, Math.round(Number(params.durationSec) || 0)),
      JSON.stringify(sanitizedItemPayload),
      ts
    )
    .run();

  if (params.itemKind === "CHANNEL_LOGO" && resolvedChannelId) {
    const sig = await computeFamilyMediaSig(familyId, itemId);
    const logoCover =
      clean ||
      (params.driveFileId
        ? buildDirectDriveMediaUrl(params.driveFileId, "")
        : params.telegramFileId
        ? `/api/media/family/${encodeURIComponent(itemId)}?sig=${sig}`
        : null);
    if (logoCover) {
      await db
        .prepare(
          "UPDATE family_channels SET cover_url = ?1 WHERE id = ?2 AND family_id = ?3"
        )
        .bind(logoCover, resolvedChannelId, familyId)
        .run();
    }
  }

  if (
    params.itemKind !== "CHANNEL_LOGO" &&
    params.enableForAllChildren !== undefined
  ) {
    const childrenRes = await db
      .prepare("SELECT id FROM children WHERE family_id = ?1")
      .bind(familyId)
      .all<{ id: string }>();
    const flag = params.enableForAllChildren ? 1 : 0;
    const permStatements = (childrenRes.results || []).map((c) =>
      db
        .prepare(
          `INSERT INTO child_item_permissions (
            family_id, child_id, item_source, item_id, enabled, updated_at
          ) VALUES (?1, ?2, 'FAMILY', ?3, ?4, ?5)
          ON CONFLICT(child_id, item_source, item_id) DO UPDATE SET
            enabled = excluded.enabled,
            updated_at = excluded.updated_at`
        )
        .bind(familyId, c.id, itemId, flag, ts)
    );
    if (permStatements.length > 0) {
      await db.batch(permStatements);
    }
  }

  return {
    itemId,
    channelId: resolvedChannelId,
    familyId,
    title: cleanTitle,
  };
}

export async function computeFamilyMediaSig(
  familyId: string,
  itemId: string
): Promise<string> {
  const hex = await sha256Hex(`hadaiq_media_v2:${familyId}:${itemId}`);
  return hex.slice(0, 24);
}

async function buildFamilyMediaUrl(
  item: FamilyItemRow,
  appOrigin: string
): Promise<string> {
  const cleanOrigin = (appOrigin || "").trim().replace(/\/+$/, "");
  if (item.source_mode === "GOOGLE_DRIVE" && item.drive_file_id) {
    return buildDirectDriveMediaUrl(item.drive_file_id, cleanOrigin);
  }
  const sig = await computeFamilyMediaSig(item.family_id, item.id);
  if (item.source_mode === "TELEGRAM_FILE" && item.telegram_file_id) {
    return `${cleanOrigin}/api/media/telegram/${encodeURIComponent(item.id)}?sig=${sig}`;
  }
  const payload = safeJsonParse<Record<string, unknown>>(item.payload_json, {});
  const safeStreamUrl = sanitizeSafeUrl(payload.streamUrl);
  if (safeStreamUrl) {
    return safeStreamUrl;
  }
  return `${cleanOrigin}/api/media/family/${encodeURIComponent(item.id)}?sig=${sig}`;
}

function toSafePackToken(raw: string, prefix: string): string {
  const cleaned = raw.replace(/[^A-Za-z0-9_-]/g, "_");
  const candidate = `${prefix}_${cleaned}`;
  return candidate.length >= 10
    ? candidate.slice(0, 96)
    : `${candidate}_hadaiq0000`.slice(0, 96);
}

/**
 * Builds the complete ChildConfigPayload (v: 1) enforcing Two-Layer Filtering:
 * - Layer 1 (Tab/Place lock): `places.games === false` -> `catalog.games = []`,
 *   `places.stories === false` -> `catalog.stories = []`,
 *   `places.watch === false` -> `catalog.videos = []`.
 * - Layer 2 (Per-Child Item Permission): Only items enabled for THIS child are included.
 */
export async function buildChildConfigPayload(
  db: D1Database,
  childId: string,
  appOrigin: string
): Promise<ChildConfigPayload> {
  const child = await db
    .prepare(
      `SELECT id, family_id, settings_file_id, name, color,
              places_json, tasks_json, confirmed_json, rules_json, messages_json,
              created_at, updated_at
       FROM children
       WHERE id = ?1
       LIMIT 1`
    )
    .bind(childId)
    .first<ChildRow>();

  if (!child) {
    throw new FamilyServiceError("not_found", "ملف الطفل غير موجود", 404);
  }

  const [devicesRes, storeRes, familyRes, permsRes] = await Promise.all([
    db
      .prepare(
        `SELECT device_id
         FROM kid_devices
         WHERE child_id = ?1 AND family_id = ?2 AND is_active = 1
         ORDER BY device_id ASC`
      )
      .bind(child.id, child.family_id)
      .all<{ device_id: string }>(),
    db
      .prepare(
        `SELECT id, item_kind, title, subtitle, description, category, age_range,
                cover_url, drive_folder_id, drive_file_id, builtin_slug, payload_json, size_kb
         FROM store_catalog
         WHERE is_published = 1
         ORDER BY rowid ASC`
      )
      .all<StoreCatalogRow>(),
    db
      .prepare(
        `SELECT fi.id, fi.family_id, fi.channel_id, fc.title AS channel_title,
                fi.item_kind, fi.title, fi.category, fi.cover_url, fi.source_mode,
                fi.drive_file_id, fi.telegram_file_id, fi.store_item_id,
                fi.mime_type, fi.duration_sec, fi.payload_json
         FROM family_items fi
         LEFT JOIN family_channels fc
           ON fc.id = fi.channel_id AND fc.family_id = fi.family_id
         WHERE fi.family_id = ?1 AND fi.item_kind != 'CHANNEL_LOGO'
         ORDER BY fi.created_at DESC, fi.rowid DESC`
      )
      .bind(child.family_id)
      .all<FamilyItemRow>(),
    db
      .prepare(
        `SELECT item_source, item_id, enabled
         FROM child_item_permissions
         WHERE child_id = ?1 AND family_id = ?2`
      )
      .bind(child.id, child.family_id)
      .all<{
        item_source: "STORE" | "FAMILY";
        item_id: string;
        enabled: number;
      }>(),
  ]);

  const devices = (devicesRes.results || []).map((d) => d.device_id);
  const places = normalizePlaces(
    safeJsonParse(child.places_json, DEFAULT_CHILD_PLACES)
  );
  const tasks = safeJsonParse<ChildTaskDef[]>(child.tasks_json, []);
  const confirmed = safeJsonParse<Record<string, string[]>>(
    child.confirmed_json,
    {}
  );
  const rules = normalizeRules(
    safeJsonParse(child.rules_json, DEFAULT_CHILD_RULES)
  );
  const messages = safeJsonParse<ChildMessage[]>(child.messages_json, []);

  const permMap = new Map<string, number>();
  for (const p of permsRes.results || []) {
    permMap.set(`${p.item_source}:${p.item_id}`, Number(p.enabled));
  }

  const isStoreEnabled = (id: string): boolean =>
    permMap.get(`STORE:${id}`) === 1;
  const isFamilyEnabled = (id: string): boolean =>
    permMap.get(`FAMILY:${id}`) !== 0;

  const packs: ChildConfigPayload["packs"] = [];
  const videos: NonNullable<ChildConfigPayload["catalog"]>["videos"] = [];
  const stories: NonNullable<ChildConfigPayload["catalog"]>["stories"] = [];
  const games: NonNullable<ChildConfigPayload["catalog"]>["games"] = [];

  for (const s of storeRes.results || []) {
    if (!isStoreEnabled(s.id)) {
      continue;
    }
    const payload = safeJsonParse<Record<string, unknown>>(s.payload_json, {});

    if (s.item_kind === "STORY") {
      if (!places.stories) continue;
      const storyCover = sanitizeSafeUrl(s.cover_url) ?? DEFAULT_COVER_BY_KIND.STORY;
      const rawPages = Array.isArray(payload.pages) ? payload.pages : [];
      const pages = rawPages
        .filter(
          (p): p is { img: string; text: string } =>
            Boolean(p) &&
            typeof p === "object" &&
            typeof (p as { img?: unknown }).img === "string" &&
            typeof (p as { text?: unknown }).text === "string"
        )
        .map((p) => ({
          img: sanitizeSafeUrl(p.img) ?? SAFE_FALLBACK_COVER,
          text: p.text,
        }));
      const storePdfUrl = s.drive_file_id
        ? buildDirectDriveMediaUrl(s.drive_file_id, appOrigin)
        : sanitizeSafeUrl(payload.pdfUrl) ??
          sanitizeSafeUrl(payload.sourceUrl) ??
          sanitizeSafeUrl(payload.mediaUrl);

      stories.push({
        id: s.id,
        title: s.title,
        subtitle: s.subtitle,
        category: s.category,
        coverUrl: storyCover,
        pages,
        ...(storePdfUrl ? { pdfUrl: storePdfUrl } : {}),
      });
      packs.push({
        id: s.id,
        title: s.title,
        kind: "STORY",
        manifest: toSafePackToken(s.id, "mf"),
        file: s.drive_file_id || toSafePackToken(s.id, "pk"),
      });
    } else if (s.item_kind === "GAME") {
      if (!places.games) continue;
      const sanitizedGameCfg = sanitizeSharePayload("GAME", payload);
      if (!sanitizedGameCfg.htmlUrl && !sanitizedGameCfg.gameUrl) {
        const fallbackGameUrl = s.drive_file_id
          ? buildDirectDriveMediaUrl(s.drive_file_id, appOrigin)
          : sanitizeSafeUrl(sanitizedGameCfg.launchUrl) ??
            sanitizeSafeUrl(sanitizedGameCfg.sourceUrl) ??
            sanitizeSafeUrl(sanitizedGameCfg.mediaUrl);
        if (fallbackGameUrl) {
          sanitizedGameCfg.gameUrl = fallbackGameUrl;
        }
      }
      games.push({
        id: s.id,
        slug: s.builtin_slug || s.id,
        title: s.title,
        subtitle: s.subtitle,
        category: s.category,
        ageRange: s.age_range,
        coverUrl: sanitizeSafeUrl(s.cover_url) ?? DEFAULT_COVER_BY_KIND.GAME,
        config: sanitizedGameCfg,
      });
      packs.push({
        id: s.id,
        title: s.title,
        kind: "GAME",
        manifest: toSafePackToken(s.id, "mf"),
        file: toSafePackToken(s.builtin_slug || s.id, "gm"),
      });
    } else if (s.item_kind === "VIDEO") {
      if (!places.watch) continue;
      const streamUrl = s.drive_file_id
        ? buildDirectDriveMediaUrl(s.drive_file_id, appOrigin)
        : sanitizeSafeUrl(payload.streamUrl) ??
          sanitizeSafeUrl(payload.mediaUrl) ??
          sanitizeSafeUrl(payload.sourceUrl) ??
          "";
      if (streamUrl) {
        videos.push({
          id: s.id,
          title: s.title,
          channelTitle: s.subtitle || "قنوات حدائق",
          category: s.category,
          coverUrl: sanitizeSafeUrl(s.cover_url) ?? DEFAULT_COVER_BY_KIND.VIDEO,
          streamUrl,
          durationSec: Number(payload.durationSec) || 0,
        });
      }
      packs.push({
        id: s.id,
        title: s.title,
        kind: "VIDEO",
        manifest: toSafePackToken(s.id, "mf"),
        file: s.drive_file_id || toSafePackToken(s.id, "vd"),
      });
    } else if (s.item_kind === "VIDEO_CHANNEL") {
      if (!places.watch) continue;
      const channelCover =
        sanitizeSafeUrl(s.cover_url) ?? DEFAULT_COVER_BY_KIND.VIDEO_CHANNEL;
      const embeddedVideos = Array.isArray(payload.videos)
        ? payload.videos
        : [];
      for (let idx = 0; idx < embeddedVideos.length; idx++) {
        const v = embeddedVideos[idx];
        if (v && typeof v === "object") {
          const vObj = v as Record<string, unknown>;
          const vDriveId =
            typeof vObj.driveFileId === "string" ? vObj.driveFileId : null;
          const vStream = vDriveId
            ? buildDirectDriveMediaUrl(vDriveId, appOrigin)
            : sanitizeSafeUrl(vObj.streamUrl) ??
              sanitizeSafeUrl(vObj.mediaUrl) ??
              sanitizeSafeUrl(vObj.sourceUrl) ??
              "";
          const vId =
            typeof vObj.id === "string" && vObj.id.trim()
              ? vObj.id.trim()
              : `${s.id}_v${idx + 1}`;
          if (vStream) {
            videos.push({
              id: vId,
              title:
                typeof vObj.title === "string" ? vObj.title : s.title,
              channelTitle: s.title,
              category: s.category,
              coverUrl:
                sanitizeSafeUrl(vObj.coverUrl) ?? channelCover,
              streamUrl: vStream,
              durationSec: Number(vObj.durationSec) || 0,
            });
          }
        }
      }
      packs.push({
        id: s.id,
        title: s.title,
        kind: "VIDEO_CHANNEL",
        manifest: s.drive_folder_id || toSafePackToken(s.id, "ch"),
        file: s.drive_folder_id || toSafePackToken(s.id, "chf"),
      });
    } else if (s.item_kind === "TASK_PACK") {
      if (!places.seeds) continue;
      packs.push({
        id: s.id,
        title: s.title,
        kind: "TASK_PACK",
        manifest: toSafePackToken(s.id, "mf"),
        file: toSafePackToken(s.id, "tp"),
      });
    }
  }

  for (const f of familyRes.results || []) {
    if (!isFamilyEnabled(f.id)) {
      continue;
    }
    const payload = safeJsonParse<Record<string, unknown>>(f.payload_json, {});

    if (f.item_kind === "VIDEO") {
      if (!places.watch) continue;
      videos.push({
        id: f.id,
        title: f.title,
        channelTitle: f.channel_title || "قنوات العائلة",
        category: f.category,
        coverUrl: sanitizeSafeUrl(f.cover_url) ?? DEFAULT_COVER_BY_KIND.VIDEO,
        streamUrl: await buildFamilyMediaUrl(f, appOrigin),
        durationSec: Math.max(0, Number(f.duration_sec) || 0),
      });
      packs.push({
        id: f.id,
        title: f.title,
        kind: "VIDEO",
        manifest: toSafePackToken(f.id, "fmf"),
        file: f.drive_file_id || toSafePackToken(f.id, "fvd"),
      });
    } else if (f.item_kind === "STORY") {
      if (!places.stories) continue;
      const storyCover = sanitizeSafeUrl(f.cover_url) ?? DEFAULT_COVER_BY_KIND.STORY;
      const rawPages = Array.isArray(payload.pages) ? payload.pages : [];
      const pages = rawPages
        .filter(
          (p): p is { img: string; text: string } =>
            Boolean(p) &&
            typeof p === "object" &&
            typeof (p as { img?: unknown }).img === "string" &&
            typeof (p as { text?: unknown }).text === "string"
        )
        .map((p) => ({
          img: sanitizeSafeUrl(p.img) ?? SAFE_FALLBACK_COVER,
          text: p.text,
        }));

      const safePayloadPdf = sanitizeSafeUrl(payload.pdfUrl);
      const isPdf =
        f.mime_type === "application/pdf" ||
        Boolean(f.drive_file_id || f.telegram_file_id || safePayloadPdf);
      const resolvedPdfUrl =
        f.drive_file_id || f.telegram_file_id
          ? await buildFamilyMediaUrl(f, appOrigin)
          : safePayloadPdf;

      stories.push({
        id: f.id,
        title: f.title,
        subtitle: f.channel_title || "قصص العائلة",
        category: f.category,
        coverUrl: storyCover,
        pages,
        ...(isPdf && pages.length === 0 && resolvedPdfUrl
          ? { pdfUrl: resolvedPdfUrl }
          : {}),
      });
      packs.push({
        id: f.id,
        title: f.title,
        kind: "STORY",
        manifest: toSafePackToken(f.id, "fmf"),
        file: f.drive_file_id || toSafePackToken(f.id, "fst"),
      });
    } else if (f.item_kind === "GAME") {
      if (!places.games) continue;
      const sanitizedGameConfig = sanitizeSharePayload("GAME", payload);
      games.push({
        id: f.id,
        slug:
          typeof payload.slug === "string" && payload.slug
            ? payload.slug
            : f.id,
        title: f.title,
        subtitle: f.channel_title || "ألعاب العائلة",
        category: f.category,
        ageRange:
          typeof payload.ageRange === "string"
            ? payload.ageRange
            : "٤–١١ سنة",
        coverUrl: sanitizeSafeUrl(f.cover_url) ?? DEFAULT_COVER_BY_KIND.GAME,
        config: {
          ...sanitizedGameConfig,
          ...(f.drive_file_id || f.telegram_file_id
            ? { gameUrl: await buildFamilyMediaUrl(f, appOrigin) }
            : {}),
        },
      });
      packs.push({
        id: f.id,
        title: f.title,
        kind: "GAME",
        manifest: toSafePackToken(f.id, "fmf"),
        file: f.drive_file_id || toSafePackToken(f.id, "fgm"),
      });
    }
  }

  return {
    v: 1,
    id: child.id,
    name: child.name,
    color: child.color,
    updated: child.updated_at,
    places,
    tasks,
    confirmed,
    packs,
    rules,
    messages,
    paired: devices.length > 0,
    devices,
    catalog: {
      videos: places.watch ? videos : [],
      stories: places.stories ? stories : [],
      games: places.games ? games : [],
    },
  };
}

export async function buildChildConfigBySettingsFileId(
  db: D1Database,
  settingsFileId: string,
  appOrigin: string
): Promise<ChildConfigPayload | null> {
  const row = await db
    .prepare("SELECT id FROM children WHERE settings_file_id = ?1 LIMIT 1")
    .bind(settingsFileId)
    .first<{ id: string }>();
  if (!row) return null;
  return buildChildConfigPayload(db, row.id, appOrigin);
}

export async function listRecentChildEvents(
  db: D1Database,
  familyId: string,
  childId: string,
  limit = 100
): Promise<
  Array<{
    eventId: string;
    eventType: string;
    targetId: string;
    durationSec: number;
    riyadhDate: string;
    occurredAt: string;
  }>
> {
  await assertChildInFamily(db, familyId, childId);
  const safeLimit = Math.max(1, Math.min(500, Math.floor(limit)));
  const res = await db
    .prepare(
      `SELECT event_id, event_type, target_id, duration_sec, riyadh_date, occurred_at
       FROM kid_events
       WHERE family_id = ?1 AND child_id = ?2
       ORDER BY occurred_at DESC, rowid DESC
       LIMIT ?3`
    )
    .bind(familyId, childId, safeLimit)
    .all<{
      event_id: string;
      event_type: string;
      target_id: string;
      duration_sec: number;
      riyadh_date: string;
      occurred_at: string;
    }>();

  return (res.results || []).map((r) => ({
    eventId: r.event_id,
    eventType: r.event_type,
    targetId: r.target_id,
    durationSec: r.duration_sec,
    riyadhDate: r.riyadh_date,
    occurredAt: r.occurred_at,
  }));
}

async function resolveActiveKidDevice(
  db: D1Database,
  rawToken: unknown
): Promise<{
  tokenSha256: string;
  familyId: string;
  childId: string;
  deviceId: string;
} | null> {
  if (typeof rawToken !== "string" || !VALID_TOKEN_RE.test(rawToken)) {
    return null;
  }
  const tokenSha256 = await sha256Hex(rawToken);
  const row = await db
    .prepare(
      `SELECT token_sha256, family_id, child_id, device_id
       FROM kid_devices
       WHERE token_sha256 = ?1 AND is_active = 1
       LIMIT 1`
    )
    .bind(tokenSha256)
    .first<{
      token_sha256: string;
      family_id: string;
      child_id: string;
      device_id: string;
    }>();
  if (!row) return null;
  return {
    tokenSha256: row.token_sha256,
    familyId: row.family_id,
    childId: row.child_id,
    deviceId: row.device_id,
  };
}

function normalizeIncomingEventType(
  rawType: unknown
):
  | "task_done"
  | "task_undone"
  | "watched"
  | "story_read"
  | "game_played"
  | null {
  if (rawType === "done" || rawType === "task_done") return "task_done";
  if (rawType === "undone" || rawType === "task_undone") return "task_undone";
  if (rawType === "watched") return "watched";
  if (rawType === "story_read") return "story_read";
  if (rawType === "game_played") return "game_played";
  return null;
}

/**
 * Kid PWA & Android APK backward-compatible JSON RPC dispatcher:
 * - `pair_start`
 * - `pair_poll`
 * - `child_config`
 * - `events`
 */
export async function handleKidRpcAction(
  db: D1Database,
  body: Record<string, unknown>,
  optionsOrOrigin: string | { appOrigin?: string; clientIp?: string } = ""
): Promise<KidRpcResult> {
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    return { ok: false, error: "bad_request", message: "طلب غير صالح" };
  }

  const appOrigin =
    typeof optionsOrOrigin === "string"
      ? optionsOrOrigin
      : optionsOrOrigin.appOrigin || "";
  const clientIp =
    typeof optionsOrOrigin === "object" && optionsOrOrigin.clientIp
      ? optionsOrOrigin.clientIp
      : "local";

  const action = typeof body.action === "string" ? body.action.trim() : "";

  if (action === "pair_start") {
    const device = typeof body.device === "string" ? body.device.trim() : "";
    if (!VALID_DEVICE_ID_RE.test(device)) {
      return {
        ok: false,
        error: "bad_device",
        message: "معرّف الجهاز غير صالح",
      };
    }

    const rl = await checkAndRecordRateLimit(
      db,
      `pair_start:${device}:${clientIp}`,
      30,
      600
    );
    if (!rl.allowed) {
      return {
        ok: false,
        error: "rate_limit",
        message: "طلبات إقران كثيرة، حاول بعد قليل",
      };
    }

    const now = new Date();
    const nowStr = now.toISOString();
    const expiresIn = 600;
    const expiresAt = new Date(now.getTime() + expiresIn * 1000).toISOString();

    // Expire stale WAITING codes and replace any active unlinked code for this device
    await db.batch([
      db
        .prepare(
          `UPDATE pairing_codes
           SET status = 'EXPIRED', one_time_token = NULL
           WHERE status = 'WAITING' AND expires_at <= ?1`
        )
        .bind(nowStr),
      db
        .prepare(
          "DELETE FROM pairing_codes WHERE device_id = ?1 AND status = 'WAITING'"
        )
        .bind(device),
    ]);

    let mintedCode: string | null = null;
    for (let i = 0; i < 15; i++) {
      const candidate = generatePairingCode6();
      const collision = await db
        .prepare(
          "SELECT code, status, expires_at FROM pairing_codes WHERE code = ?1"
        )
        .bind(candidate)
        .first<{ code: string; status: string; expires_at: string }>();

      if (!collision) {
        mintedCode = candidate;
        break;
      }
      if (
        (collision.status === "EXPIRED" || collision.status === "DELIVERED") &&
        collision.expires_at <= nowStr
      ) {
        await db
          .prepare("DELETE FROM pairing_codes WHERE code = ?1")
          .bind(candidate)
          .run();
        mintedCode = candidate;
        break;
      }
    }

    if (!mintedCode) {
      return { ok: false, error: "busy", message: "الخادم مشغول، حاول مجدداً" };
    }

    await db
      .prepare(
        `INSERT INTO pairing_codes (
          code, device_id, status, linked_family_id, linked_child_id,
          one_time_token, settings_file_id, expires_at, created_at
        ) VALUES (?1, ?2, 'WAITING', NULL, NULL, NULL, NULL, ?3, ?4)`
      )
      .bind(mintedCode, device, expiresAt, nowStr)
      .run();

    return {
      ok: true,
      code: mintedCode,
      expires_in: expiresIn,
      expires_at: expiresAt,
    };
  }

  if (action === "pair_poll") {
    const device = typeof body.device === "string" ? body.device.trim() : "";
    const code = normalizeDigits(String(body.code ?? "")).replace(/\s+/g, "");
    if (!VALID_DEVICE_ID_RE.test(device) || !/^\d{6}$/.test(code)) {
      return { ok: false, error: "bad_code", message: "الرمز غير صحيح" };
    }

    const pollRl = await checkAndRecordRateLimit(
      db,
      `pair_poll:${device}`,
      180,
      600
    );
    if (!pollRl.allowed) {
      return {
        ok: false,
        error: "rate_limit",
        message: "محاولات كثيرة، انتظر قليلًا",
      };
    }

    const row = await db
      .prepare(
        `SELECT code, device_id, status, linked_child_id,
                one_time_token, settings_file_id, expires_at
         FROM pairing_codes
         WHERE code = ?1
         LIMIT 1`
      )
      .bind(code)
      .first<{
        code: string;
        device_id: string;
        status: "WAITING" | "LINKED" | "DELIVERED" | "EXPIRED";
        linked_child_id: string | null;
        one_time_token: string | null;
        settings_file_id: string | null;
        expires_at: string;
      }>();

    if (!row || row.device_id !== device) {
      await checkAndRecordRateLimit(
        db,
        `pair_poll_bad:${device}:${clientIp}`,
        15,
        600
      );
      return { ok: false, error: "bad_code", message: "الرمز غير صحيح" };
    }

    if (row.status === "DELIVERED") {
      return {
        ok: false,
        error: "used",
        message: "تم استخدام الرمز مسبقاً",
      };
    }

    const nowStr = nowIso();
    if (
      row.status === "EXPIRED" ||
      (row.status === "WAITING" && row.expires_at <= nowStr)
    ) {
      if (row.status === "WAITING") {
        await db
          .prepare(
            "UPDATE pairing_codes SET status = 'EXPIRED', one_time_token = NULL WHERE code = ?1"
          )
          .bind(code)
          .run();
      }
      return {
        ok: false,
        error: "expired",
        message: "انتهت صلاحية الرمز، ابدأ من جديد",
      };
    }

    if (
      row.status === "LINKED" &&
      row.one_time_token &&
      row.linked_child_id &&
      row.settings_file_id
    ) {
      const claim = await db
        .prepare(
          `UPDATE pairing_codes
           SET one_time_token = NULL, status = 'DELIVERED'
           WHERE code = ?1 AND device_id = ?2 AND status = 'LINKED' AND one_time_token IS NOT NULL`
        )
        .bind(code, device)
        .run();

      if ((claim.meta?.changes ?? 0) === 0) {
        return {
          ok: false,
          error: "used",
          message: "تم استخدام الرمز مسبقاً",
        };
      }

      return {
        ok: true,
        status: "linked",
        child_id: row.linked_child_id,
        token: row.one_time_token,
        settings_file_id: row.settings_file_id,
      };
    }

    return {
      ok: true,
      status: "waiting",
      pending: true,
      expires_at: row.expires_at,
    };
  }

  if (action === "child_config") {
    const dev = await resolveActiveKidDevice(db, body.token);
    if (!dev) {
      return {
        ok: false,
        error: "unpaired",
        message: "ألغى ولي الأمر ربط هذا الجهاز أو أنه غير مربوط",
      };
    }

    const ts = nowIso();
    await db
      .prepare(
        "UPDATE kid_devices SET last_seen_at = ?1 WHERE token_sha256 = ?2"
      )
      .bind(ts, dev.tokenSha256)
      .run();

    const config = await buildChildConfigPayload(db, dev.childId, appOrigin);
    const todayStr = riyadhNow().dateStr;
    const activity = await computeTodayActivityForChild(
      db,
      dev.childId,
      todayStr
    );

    return {
      ok: true,
      config,
      today_completed_tasks: activity.completedTasks,
      today_watched_sec: activity.watchedSec,
    };
  }

  if (action === "events") {
    const dev = await resolveActiveKidDevice(db, body.token);
    if (!dev) {
      return {
        ok: false,
        error: "unpaired",
        message: "ألغى ولي الأمر ربط هذا الجهاز أو أنه غير مربوط",
      };
    }

    if (
      !Array.isArray(body.events) ||
      body.events.length < 1 ||
      body.events.length > 200
    ) {
      return {
        ok: false,
        error: "bad_events",
        message: "يجب إرسال ما بين ١ و ٢٠٠ حدث في الطلب الواحد",
      };
    }

    const [childRow, parentsRes] = await Promise.all([
      db
        .prepare(
          "SELECT id, name, tasks_json FROM children WHERE id = ?1 AND family_id = ?2 LIMIT 1"
        )
        .bind(dev.childId, dev.familyId)
        .first<{ id: string; name: string; tasks_json: string }>(),
      db
        .prepare(
          `SELECT telegram_user_id
           FROM family_parents
           WHERE family_id = ?1
           ORDER BY CASE WHEN role = 'OWNER' THEN 0 ELSE 1 END, created_at ASC`
        )
        .bind(dev.familyId)
        .all<{ telegram_user_id: number }>(),
    ]);

    if (!childRow) {
      return {
        ok: false,
        error: "unpaired",
        message: "ملف الطفل غير موجود",
      };
    }

    const parentTelegramIds = (parentsRes.results || []).map(
      (p) => p.telegram_user_id
    );
    const childTasks = safeJsonParse<ChildTaskDef[]>(childRow.tasks_json, []);
    const taskTitleById = new Map<string, string>();
    for (const t of childTasks) {
      taskTitleById.set(t.id, t.title);
    }

    const nowMs = Date.now();
    const nowStr = new Date(nowMs).toISOString();
    const ack: string[] = [];
    const rejected: string[] = [];
    const notifyParents: ParentTaskNotification[] = [];
    let accepted = 0;
    let duplicate = 0;

    for (const rawEv of body.events) {
      if (!rawEv || typeof rawEv !== "object") {
        continue;
      }
      const ev = rawEv as Record<string, unknown>;
      const rawId =
        typeof ev.id === "string"
          ? ev.id.trim()
          : typeof ev.event_id === "string"
          ? ev.event_id.trim()
          : "";
      const hasValidId = VALID_EVENT_ID_RE.test(rawId);

      const eventType = normalizeIncomingEventType(ev.type ?? ev.event_type);
      if (!hasValidId || !eventType) {
        if (hasValidId) {
          ack.push(rawId);
          rejected.push(rawId);
        }
        continue;
      }

      let rawTarget: unknown;
      if (eventType === "task_done" || eventType === "task_undone") {
        rawTarget = ev.task ?? ev.target_id ?? ev.item;
      } else if (eventType === "watched") {
        rawTarget = ev.item ?? ev.target_id;
      } else if (eventType === "story_read") {
        rawTarget = ev.story ?? ev.item ?? ev.target_id;
      } else {
        rawTarget = ev.game ?? ev.item ?? ev.target_id;
      }

      const targetId =
        typeof rawTarget === "string" ? rawTarget.trim() : "";
      if (!VALID_TARGET_ID_RE.test(targetId)) {
        ack.push(rawId);
        rejected.push(rawId);
        continue;
      }

      const rawSec = ev.sec ?? ev.duration_sec ?? 0;
      const numSec = Number(rawSec);
      if (!Number.isFinite(numSec) || numSec < 0 || numSec > 86_400) {
        ack.push(rawId);
        rejected.push(rawId);
        continue;
      }
      const durationSec = Math.round(numSec);

      const rawTime = ev.t ?? ev.occurred_at;
      let eventMs = nowMs;
      if (typeof rawTime === "number" && Number.isFinite(rawTime)) {
        eventMs =
          rawTime > 1_000_000_000 && rawTime < 100_000_000_000
            ? rawTime * 1000
            : rawTime;
      } else if (typeof rawTime === "string" && rawTime.trim()) {
        const parsedMs = Date.parse(rawTime);
        eventMs = Number.isFinite(parsedMs) ? parsedMs : NaN;
      }

      if (
        !Number.isFinite(eventMs) ||
        eventMs > nowMs + 86_400_000 ||
        eventMs < nowMs - 60 * 86_400_000
      ) {
        ack.push(rawId);
        rejected.push(rawId);
        continue;
      }

      const occurredDate = new Date(eventMs);
      const occurredAt = occurredDate.toISOString();
      const riyadhDate = riyadhNow(occurredDate).dateStr;

      const ins = await db
        .prepare(
          `INSERT OR IGNORE INTO kid_events (
            family_id, child_id, event_id, event_type, target_id,
            duration_sec, riyadh_date, occurred_at, created_at
          ) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9)`
        )
        .bind(
          dev.familyId,
          dev.childId,
          rawId,
          eventType,
          targetId,
          durationSec,
          riyadhDate,
          occurredAt,
          nowStr
        )
        .run();

      ack.push(rawId);

      if ((ins.meta?.changes ?? 0) > 0) {
        accepted++;
        if (
          eventType === "task_done" &&
          targetId.length <= 32 &&
          (taskTitleById.has(targetId) || targetId in TASK_ICON_META)
        ) {
          const fallbackMeta =
            targetId in TASK_ICON_META
              ? TASK_ICON_META[targetId as TaskIconKey].labelAr
              : targetId;
          notifyParents.push({
            familyId: dev.familyId,
            parentTelegramIds,
            childId: dev.childId,
            childName: childRow.name,
            taskId: targetId,
            taskTitle: taskTitleById.get(targetId) || fallbackMeta,
          });
        }
      } else {
        duplicate++;
      }
    }

    await db
      .prepare(
        "UPDATE kid_devices SET last_seen_at = ?1 WHERE token_sha256 = ?2"
      )
      .bind(nowStr, dev.tokenSha256)
      .run();

    return {
      ok: true,
      ack,
      accepted,
      duplicate,
      rejected,
      notifyParents,
    };
  }

  return {
    ok: false,
    error: "unknown_action",
    message: "إجراء غير معروف",
  };
}

/* -------------------- Store Pack Installation & Decentralized Family Sharing -------------------- */

const VALID_STORE_ITEM_KINDS = new Set<StoreItemKind>([
  "VIDEO_CHANNEL",
  "VIDEO",
  "STORY",
  "GAME",
  "TASK_PACK",
]);

const DEFAULT_COVER_BY_KIND: Record<StoreItemKind, string> = {
  VIDEO_CHANNEL: "/assets/art/sea.jpg",
  VIDEO: "/assets/art/nature.jpg",
  STORY: "/assets/art/stories.jpg",
  GAME: "/assets/art/drawing.jpg",
  TASK_PACK: "/assets/art/garden.jpg",
};

const SHARE_CODE_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
const SAFE_FALLBACK_COVER = "/assets/art/nature.jpg";
const SAFE_SHARE_DRIVE_ID_RE = /^[A-Za-z0-9_-]{10,100}$/;
const SHARE_DROP_URL_KEYS = [
  "pdfUrl",
  "streamUrl",
  "htmlUrl",
  "gameUrl",
  "sourceUrl",
  "mediaUrl",
  "launchUrl",
  "videoUrl",
  "thumbUrl",
  "thumbnailUrl",
  "imageUrl",
  "iconUrl",
  "linkUrl",
  "url",
  "src",
  "href",
  "pdf_url",
  "stream_url",
  "html_url",
  "game_url",
  "source_url",
  "media_url",
  "launch_url",
  "video_url",
  "thumb_url",
  "thumbnail_url",
  "image_url",
  "icon_url",
  "link_url",
] as const;

/**
 * Accepts only safe relative app paths (`/assets/...`, `/drive/...`, `/api/media/...`)
 * or canonical `https://` URLs with no embedded credentials or authority backslashes.
 */
export function sanitizeSafeUrl(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  if (/[\u0000-\u001f\u007f-\u009f]/.test(raw)) return null;
  const s = raw.trim();
  if (!s) return null;

  if (s.startsWith("/")) {
    if (s.startsWith("//") || s.includes("\\") || /["<>]/.test(s)) return null;
    try {
      const parsed = new URL(s, "https://hadaiq.local");
      if (parsed.origin !== "https://hadaiq.local" || !parsed.pathname.startsWith("/")) {
        return null;
      }
      return s;
    } catch {
      return null;
    }
  }

  if (!/^https:\/\//i.test(s)) return null;
  const afterProto = s.slice(8);
  const authEnd = afterProto.search(/[/?#]/);
  const authority = authEnd === -1 ? afterProto : afterProto.slice(0, authEnd);
  if (!authority || authority.includes("\\") || authority.includes("@")) {
    return null;
  }

  try {
    const parsed = new URL(s);
    if (
      parsed.protocol !== "https:" ||
      parsed.username ||
      parsed.password ||
      !parsed.hostname
    ) {
      return null;
    }
    return parsed.toString();
  } catch {
    return null;
  }
}

function sanitizeUrlKeysInRecord(
  obj: Record<string, unknown>,
  fallbackCover = SAFE_FALLBACK_COVER
): void {
  for (const coverKey of ["coverUrl", "cover_url"] as const) {
    if (coverKey in obj) {
      const rawCover = obj[coverKey];
      const isBlank = typeof rawCover === "string" && rawCover.trim() === "";
      if (rawCover === undefined || rawCover === null || isBlank) {
        delete obj[coverKey];
      } else {
        obj[coverKey] = sanitizeSafeUrl(rawCover) ?? fallbackCover;
      }
    }
  }

  const dropKeySet = new Set<string>(SHARE_DROP_URL_KEYS);
  for (const key of Object.keys(obj)) {
    if (key === "coverUrl" || key === "cover_url" || key === "img") continue;
    if (dropKeySet.has(key) || /(?:Url|_url)$/i.test(key)) {
      const safe = sanitizeSafeUrl(obj[key]);
      if (safe) {
        obj[key] = safe;
      } else {
        delete obj[key];
      }
    }
  }

  for (const driveKey of ["driveFileId", "driveFolderId", "drive_file_id", "drive_folder_id"] as const) {
    if (driveKey in obj) {
      const rawId = obj[driveKey];
      const trimmed = typeof rawId === "string" ? rawId.trim() : "";
      if (trimmed && SAFE_SHARE_DRIVE_ID_RE.test(trimmed)) {
        obj[driveKey] = trimmed;
      } else {
        delete obj[driveKey];
      }
    }
  }
}

function sanitizeNestedPayloadUrls(value: unknown, depth = 0): unknown {
  if (depth > 5 || value === null || typeof value !== "object") {
    return value;
  }
  if (Array.isArray(value)) {
    return value.map((entry) => sanitizeNestedPayloadUrls(entry, depth + 1));
  }
  const obj: Record<string, unknown> = { ...(value as Record<string, unknown>) };
  if ("img" in obj) {
    const rawImg = obj.img;
    const isBlank = typeof rawImg === "string" && rawImg.trim() === "";
    if (rawImg === undefined || rawImg === null || isBlank) {
      delete obj.img;
    } else {
      obj.img = sanitizeSafeUrl(rawImg) ?? SAFE_FALLBACK_COVER;
    }
  }
  sanitizeUrlKeysInRecord(obj, SAFE_FALLBACK_COVER);
  for (const key of Object.keys(obj)) {
    const child = obj[key];
    if (child && typeof child === "object") {
      obj[key] = sanitizeNestedPayloadUrls(child, depth + 1);
    }
  }
  return obj;
}

/**
 * Strips or replaces unsafe URL fields across share & store payloads (`coverUrl`, `pdfUrl`,
 * `streamUrl`, `htmlUrl`, `gameUrl`, `sourceUrl`, `mediaUrl`, `launchUrl`, `pages[].img`,
 * `videos[].coverUrl`, `videos[].streamUrl`, and any nested `*Url`/`url` field).
 */
export function sanitizeSharePayload(
  _packKind: StoreItemKind,
  rawPayload: unknown
): Record<string, unknown> {
  const src =
    rawPayload && typeof rawPayload === "object" && !Array.isArray(rawPayload)
      ? { ...(rawPayload as Record<string, unknown>) }
      : {};

  return sanitizeNestedPayloadUrls(src, 0) as Record<string, unknown>;
}

interface FamilySharePackRow {
  id: string;
  share_code: string;
  creator_family_id: string;
  creator_name: string;
  pack_kind: StoreItemKind;
  title: string;
  category: string;
  payload_json: string;
  review_status: ShareReviewStatus;
  created_at: string;
}

export interface FamilySharePack {
  id: string;
  shareCode: string;
  share_code: string;
  creatorFamilyId: string;
  creatorName: string;
  sharedBy: string;
  packKind: StoreItemKind;
  pack_kind: StoreItemKind;
  title: string;
  category: string;
  payload: Record<string, unknown>;
  reviewStatus: ShareReviewStatus;
  review_status: ShareReviewStatus;
  isOfficial: false;
  is_official: 0;
  createdAt: string;
  created_at: string;
}

export type PublicFamilySharePack = Omit<FamilySharePack, "creatorFamilyId">;

function formatSharePackRow(row: FamilySharePackRow): FamilySharePack {
  const rawPayload = safeJsonParse<Record<string, unknown>>(row.payload_json, {});
  return {
    id: row.id,
    shareCode: row.share_code,
    share_code: row.share_code,
    creatorFamilyId: row.creator_family_id,
    creatorName: row.creator_name,
    sharedBy: row.creator_name,
    packKind: row.pack_kind,
    pack_kind: row.pack_kind,
    title: row.title,
    category: row.category,
    payload: sanitizeSharePayload(row.pack_kind, rawPayload),
    reviewStatus: row.review_status,
    review_status: row.review_status,
    isOfficial: false,
    is_official: 0,
    createdAt: row.created_at,
    created_at: row.created_at,
  };
}

function formatPublicSharePackRow(
  row: Omit<FamilySharePackRow, "creator_family_id">
): PublicFamilySharePack {
  const rawPayload = safeJsonParse<Record<string, unknown>>(row.payload_json, {});
  return {
    id: row.id,
    shareCode: row.share_code,
    share_code: row.share_code,
    creatorName: row.creator_name,
    sharedBy: row.creator_name,
    packKind: row.pack_kind,
    pack_kind: row.pack_kind,
    title: row.title,
    category: row.category,
    payload: sanitizeSharePayload(row.pack_kind, rawPayload),
    reviewStatus: row.review_status,
    review_status: row.review_status,
    isOfficial: false,
    is_official: 0,
    createdAt: row.created_at,
    created_at: row.created_at,
  };
}

async function assertFamilyExists(db: D1Database, familyId: string): Promise<void> {
  const fam = await db
    .prepare("SELECT id FROM families WHERE id = ?1 LIMIT 1")
    .bind(familyId)
    .first<{ id: string }>();
  if (!fam) {
    throw new FamilyServiceError("not_found", "العائلة غير موجودة", 404);
  }
}

async function resolveTargetChildren(
  db: D1Database,
  familyId: string,
  targetChildIdOrAll: string
): Promise<{
  isAll: boolean;
  targetChildren: ChildRow[];
  allFamilyChildren: ChildRow[];
}> {
  await assertFamilyExists(db, familyId);
  const cleanTarget = String(targetChildIdOrAll ?? "").trim();
  if (!cleanTarget) {
    throw new FamilyServiceError("bad_target", "يرجى تحديد الطفل المستهدف أو اختيار الجميع");
  }

  const allRes = await db
    .prepare(
      `SELECT id, family_id, settings_file_id, name, color,
              places_json, tasks_json, confirmed_json, rules_json, messages_json,
              created_at, updated_at
       FROM children
       WHERE family_id = ?1
       ORDER BY created_at ASC, rowid ASC`
    )
    .bind(familyId)
    .all<ChildRow>();
  const allFamilyChildren = allRes.results || [];

  if (cleanTarget.toUpperCase() === "ALL") {
    return { isAll: true, targetChildren: allFamilyChildren, allFamilyChildren };
  }

  const matched = allFamilyChildren.find((c) => c.id === cleanTarget);
  if (!matched) {
    throw new FamilyServiceError(
      "not_found",
      "الطفل غير موجود أو لا ينتمي إلى هذه العائلة",
      404
    );
  }
  return { isAll: false, targetChildren: [matched], allFamilyChildren };
}

export function isPlatformOwner(
  telegramUserId: number | string,
  env: Pick<Env, "PLATFORM_OWNER_TELEGRAM_ID">
): boolean {
  const ownerId = String(env.PLATFORM_OWNER_TELEGRAM_ID ?? "").trim();
  const actorId = String(telegramUserId ?? "").trim();
  return Boolean(ownerId && actorId && actorId === ownerId);
}

function assertPlatformOwner(
  telegramUserId: number | string,
  env: Pick<Env, "PLATFORM_OWNER_TELEGRAM_ID">
): void {
  if (!isPlatformOwner(telegramUserId, env)) {
    throw new FamilyServiceError(
      "OWNER_ONLY",
      "هذا الإجراء مخصص لمالك المنصة فقط.",
      403
    );
  }
}

async function generateShareCode(db: D1Database): Promise<string> {
  const buf = new Uint8Array(8);
  for (let attempt = 0; attempt < 20; attempt++) {
    crypto.getRandomValues(buf);
    let suffix = "";
    for (let i = 0; i < 8; i++) {
      suffix += SHARE_CODE_ALPHABET[buf[i] % SHARE_CODE_ALPHABET.length];
    }
    const candidate = `HDQ-${suffix}`;
    const existing = await db
      .prepare("SELECT 1 AS ok FROM family_share_packs WHERE share_code = ?1 LIMIT 1")
      .bind(candidate)
      .first<{ ok: number }>();
    if (!existing) return candidate;
  }
  throw new FamilyServiceError("code_collision", "تعذّر توليد رمز مشاركة فريد", 500);
}

function normalizeShareCodeInput(rawCode: string): string {
  const cleaned = normalizeDigits(String(rawCode ?? ""))
    .trim()
    .toUpperCase()
    .replace(/\s+/g, "");
  if (/^HDQ[A-Z0-9]{4,12}$/.test(cleaned)) {
    return `HDQ-${cleaned.slice(3)}`;
  }
  return cleaned;
}

export async function installStoreItem(
  db: D1Database,
  familyId: string,
  itemId: string,
  targetChildIdOrAll: string
): Promise<{
  ok: true;
  itemId: string;
  itemKind: StoreItemKind;
  target: string;
  affectedChildIds: string[];
  addedTaskCount: number;
}> {
  await ensureStoreSchemaMigrated(db);
  const cleanItemId = String(itemId ?? "").trim();
  if (!cleanItemId) {
    throw new FamilyServiceError("bad_item", "معرّف عنصر المتجر مطلوب");
  }

  const storeItem = await db
    .prepare(
      `SELECT id, item_kind, title, payload_json, is_published
       FROM store_catalog
       WHERE id = ?1
       LIMIT 1`
    )
    .bind(cleanItemId)
    .first<{
      id: string;
      item_kind: StoreItemKind;
      title: string;
      payload_json: string;
      is_published: number;
    }>();

  if (!storeItem || Number(storeItem.is_published) !== 1) {
    throw new FamilyServiceError("not_found", "عنصر المتجر غير موجود", 404);
  }

  const { isAll, targetChildren } = await resolveTargetChildren(
    db,
    familyId,
    targetChildIdOrAll
  );

  let packTasks: ChildTaskDef[] = [];
  if (storeItem.item_kind === "TASK_PACK") {
    const payload = safeJsonParse<Record<string, unknown>>(storeItem.payload_json, {});
    packTasks = normalizePackTasks(payload.tasks);
  }

  const ts = nowIso();
  const statements: D1PreparedStatement[] = [];
  let addedTaskCount = 0;

  for (const child of targetChildren) {
    if (storeItem.item_kind === "TASK_PACK") {
      const existingTasks = safeJsonParse<ChildTaskDef[]>(child.tasks_json, []);
      const merged = mergeTasksIdempotently(existingTasks, packTasks);
      addedTaskCount += merged.addedCount;
      statements.push(
        db
          .prepare(
            "UPDATE children SET tasks_json = ?1, updated_at = ?2 WHERE id = ?3 AND family_id = ?4"
          )
          .bind(JSON.stringify(merged.merged), ts, child.id, familyId)
      );
    } else {
      statements.push(
        db
          .prepare(
            "UPDATE children SET updated_at = ?1 WHERE id = ?2 AND family_id = ?3"
          )
          .bind(ts, child.id, familyId)
      );
    }

    statements.push(
      db
        .prepare(
          `INSERT INTO child_item_permissions (
            family_id, child_id, item_source, item_id, enabled, updated_at
          ) VALUES (?1, ?2, 'STORE', ?3, 1, ?4)
          ON CONFLICT(child_id, item_source, item_id) DO UPDATE SET
            enabled = 1,
            updated_at = excluded.updated_at`
        )
        .bind(familyId, child.id, cleanItemId, ts)
    );
  }

  if (statements.length > 0) {
    await db.batch(statements);
  }

  return {
    ok: true,
    itemId: cleanItemId,
    itemKind: storeItem.item_kind,
    target: isAll ? "ALL" : targetChildren[0]?.id ?? targetChildIdOrAll,
    affectedChildIds: targetChildren.map((c) => c.id),
    addedTaskCount,
  };
}

export async function uninstallStoreItem(
  db: D1Database,
  familyId: string,
  itemId: string,
  targetChildIdOrAll: string
): Promise<{
  ok: true;
  itemId: string;
  itemKind: StoreItemKind;
  target: string;
  affectedChildIds: string[];
}> {
  await ensureStoreSchemaMigrated(db);
  const cleanItemId = String(itemId ?? "").trim();
  if (!cleanItemId) {
    throw new FamilyServiceError("bad_item", "معرّف عنصر المتجر مطلوب");
  }

  const storeItem = await db
    .prepare("SELECT id, item_kind FROM store_catalog WHERE id = ?1 LIMIT 1")
    .bind(cleanItemId)
    .first<{ id: string; item_kind: StoreItemKind }>();

  if (!storeItem) {
    throw new FamilyServiceError("not_found", "عنصر المتجر غير موجود", 404);
  }

  const { isAll, targetChildren } = await resolveTargetChildren(
    db,
    familyId,
    targetChildIdOrAll
  );

  const ts = nowIso();
  const statements: D1PreparedStatement[] = [];
  for (const child of targetChildren) {
    statements.push(
      db
        .prepare(
          `INSERT INTO child_item_permissions (
            family_id, child_id, item_source, item_id, enabled, updated_at
          ) VALUES (?1, ?2, 'STORE', ?3, 0, ?4)
          ON CONFLICT(child_id, item_source, item_id) DO UPDATE SET
            enabled = 0,
            updated_at = excluded.updated_at`
        )
        .bind(familyId, child.id, cleanItemId, ts)
    );
    statements.push(
      db
        .prepare(
          "UPDATE children SET updated_at = ?1 WHERE id = ?2 AND family_id = ?3"
        )
        .bind(ts, child.id, familyId)
    );
  }

  if (statements.length > 0) {
    await db.batch(statements);
  }

  return {
    ok: true,
    itemId: cleanItemId,
    itemKind: storeItem.item_kind,
    target: isAll ? "ALL" : targetChildren[0]?.id ?? targetChildIdOrAll,
    affectedChildIds: targetChildren.map((c) => c.id),
  };
}

export async function createFamilySharePack(
  db: D1Database,
  familyId: string,
  creatorName: string,
  input: {
    packKind: StoreItemKind;
    title: string;
    category?: string;
    payload: Record<string, unknown>;
  }
): Promise<FamilySharePack> {
  await ensureStoreSchemaMigrated(db);
  await assertFamilyExists(db, familyId);

  const packKindRaw = String(input.packKind ?? "").trim().toUpperCase() as StoreItemKind;
  if (!VALID_STORE_ITEM_KINDS.has(packKindRaw)) {
    throw new FamilyServiceError("bad_pack_kind", "نوع الحزمة غير صالح");
  }

  const cleanTitle = String(input.title ?? "").trim();
  if (!cleanTitle || cleanTitle.length > 80) {
    throw new FamilyServiceError("bad_title", "عنوان الحزمة مطلوب (بحد أقصى ٨٠ حرفاً)");
  }

  const cleanCategory = String(input.category ?? "عام").trim() || "عام";
  const cleanCreator = String(creatorName ?? "").trim() || "ولي أمر";
  const rawPayload = sanitizeSharePayload(packKindRaw, input.payload);

  if (packKindRaw === "TASK_PACK") {
    rawPayload.tasks = normalizePackTasks(rawPayload.tasks);
  }

  const id = randomId("fsp");
  const shareCode = await generateShareCode(db);
  const ts = nowIso();

  await db
    .prepare(
      `INSERT INTO family_share_packs (
        id, share_code, creator_family_id, creator_name, pack_kind,
        title, category, payload_json, review_status, created_at
      ) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, 'PRIVATE', ?9)`
    )
    .bind(
      id,
      shareCode,
      familyId,
      cleanCreator,
      packKindRaw,
      cleanTitle,
      cleanCategory,
      JSON.stringify(rawPayload),
      ts
    )
    .run();

  return formatSharePackRow({
    id,
    share_code: shareCode,
    creator_family_id: familyId,
    creator_name: cleanCreator,
    pack_kind: packKindRaw,
    title: cleanTitle,
    category: cleanCategory,
    payload_json: JSON.stringify(rawPayload),
    review_status: "PRIVATE",
    created_at: ts,
  });
}

export async function listFamilySharePacks(
  db: D1Database,
  familyId: string
): Promise<FamilySharePack[]> {
  await ensureStoreSchemaMigrated(db);
  await assertFamilyExists(db, familyId);

  const res = await db
    .prepare(
      `SELECT id, share_code, creator_family_id, creator_name, pack_kind,
              title, category, payload_json, review_status, created_at
       FROM family_share_packs
       WHERE creator_family_id = ?1
       ORDER BY created_at DESC, rowid DESC`
    )
    .bind(familyId)
    .all<FamilySharePackRow>();

  return (res.results || []).map(formatSharePackRow);
}

export async function getFamilySharePackByCode(
  db: D1Database,
  shareCode: string
): Promise<PublicFamilySharePack> {
  await ensureStoreSchemaMigrated(db);
  const normalizedCode = normalizeShareCodeInput(shareCode);
  if (!normalizedCode) {
    throw new FamilyServiceError("bad_share_code", "يرجى إدخال رمز المشاركة");
  }

  const row = await db
    .prepare(
      `SELECT id, share_code, creator_name, pack_kind,
              title, category, payload_json, review_status, created_at
       FROM family_share_packs
       WHERE share_code = ?1
       LIMIT 1`
    )
    .bind(normalizedCode)
    .first<Omit<FamilySharePackRow, "creator_family_id">>();

  if (!row) {
    throw new FamilyServiceError(
      "not_found",
      "لم يتم العثور على حزمة بهذا الرمز",
      404
    );
  }

  return formatPublicSharePackRow(row);
}

export async function importFamilySharePack(
  db: D1Database,
  familyId: string,
  shareCode: string,
  targetChildIdOrAll: string
): Promise<{
  ok: true;
  shareCode: string;
  packKind: StoreItemKind;
  title: string;
  sharedBy: string;
  isOfficial: false;
  target: string;
  affectedChildIds: string[];
  createdChannelId: string | null;
  createdItemIds: string[];
  addedTaskCount: number;
}> {
  const pack = await getFamilySharePackByCode(db, shareCode);
  const sanitizedPayload = sanitizeSharePayload(pack.packKind, pack.payload);
  const { isAll, targetChildren, allFamilyChildren } = await resolveTargetChildren(
    db,
    familyId,
    targetChildIdOrAll
  );

  const ts = nowIso();
  const targetIdSet = new Set(targetChildren.map((c) => c.id));
  const sharedMeta = {
    isOfficial: false,
    sharedBy: pack.creatorName,
    shareCode: pack.shareCode,
    sharePackId: pack.id,
  };

  let createdChannelId: string | null = null;
  const createdItemIds: string[] = [];
  let addedTaskCount = 0;

  if (pack.packKind === "TASK_PACK") {
    const packTasks = normalizePackTasks(sanitizedPayload.tasks);
    const statements: D1PreparedStatement[] = [];
    for (const child of targetChildren) {
      const existingTasks = safeJsonParse<ChildTaskDef[]>(child.tasks_json, []);
      const merged = mergeTasksIdempotently(existingTasks, packTasks);
      addedTaskCount += merged.addedCount;
      statements.push(
        db
          .prepare(
            "UPDATE children SET tasks_json = ?1, updated_at = ?2 WHERE id = ?3 AND family_id = ?4"
          )
          .bind(JSON.stringify(merged.merged), ts, child.id, familyId)
      );
    }
    if (statements.length > 0) {
      await db.batch(statements);
    }
  } else {
    const coverUrl =
      sanitizeSafeUrl(sanitizedPayload.coverUrl) ?? DEFAULT_COVER_BY_KIND[pack.packKind];
    const statements: D1PreparedStatement[] = [];

    if (pack.packKind === "VIDEO_CHANNEL") {
      createdChannelId = randomId("fch");
      const driveFolderId =
        typeof sanitizedPayload.driveFolderId === "string" &&
        sanitizedPayload.driveFolderId.trim()
          ? sanitizedPayload.driveFolderId.trim()
          : null;
      statements.push(
        db
          .prepare(
            `INSERT INTO family_channels (
              id, family_id, channel_kind, title, cover_url, drive_folder_id, sort_order, created_at
            ) VALUES (?1, ?2, 'VIDEOS', ?3, ?4, ?5, 0, ?6)`
          )
          .bind(
            createdChannelId,
            familyId,
            pack.title,
            coverUrl,
            driveFolderId,
            ts
          )
      );

      const rawVideos = Array.isArray(sanitizedPayload.videos)
        ? sanitizedPayload.videos
        : [];
      const entries =
        rawVideos.length > 0
          ? rawVideos
          : sanitizedPayload.driveFileId || sanitizedPayload.streamUrl
          ? [sanitizedPayload]
          : [];

      for (const rawEntry of entries) {
        if (!rawEntry || typeof rawEntry !== "object") continue;
        const entry = sanitizeSharePayload("VIDEO", rawEntry);
        const itemId = randomId("fit");
        const driveFileId =
          typeof entry.driveFileId === "string" && entry.driveFileId.trim()
            ? entry.driveFileId.trim()
            : null;
        const telegramFileId =
          typeof entry.telegramFileId === "string" && entry.telegramFileId.trim()
            ? entry.telegramFileId.trim()
            : null;
        const sourceMode = driveFileId
          ? "GOOGLE_DRIVE"
          : telegramFileId
          ? "TELEGRAM_FILE"
          : "BUILTIN";
        const itemTitle =
          typeof entry.title === "string" && entry.title.trim()
            ? entry.title.trim()
            : pack.title;
        const itemCover = sanitizeSafeUrl(entry.coverUrl) ?? coverUrl;
        const durationSec = Math.max(0, Math.round(Number(entry.durationSec) || 0));

        createdItemIds.push(itemId);
        statements.push(
          db
            .prepare(
              `INSERT INTO family_items (
                id, family_id, channel_id, item_kind, title, category, cover_url,
                source_mode, drive_file_id, telegram_file_id, store_item_id,
                mime_type, duration_sec, payload_json, created_at
              ) VALUES (?1, ?2, ?3, 'VIDEO', ?4, ?5, ?6, ?7, ?8, ?9, NULL, ?10, ?11, ?12, ?13)`
            )
            .bind(
              itemId,
              familyId,
              createdChannelId,
              itemTitle,
              pack.category,
              itemCover,
              sourceMode,
              driveFileId,
              telegramFileId,
              typeof entry.mimeType === "string" && entry.mimeType
                ? entry.mimeType
                : "video/mp4",
              durationSec,
              JSON.stringify({ ...entry, ...sharedMeta }),
              ts
            )
        );
      }
    } else {
      const channelTitle =
        typeof sanitizedPayload.channelTitle === "string"
          ? sanitizedPayload.channelTitle.trim()
          : "";
      if (channelTitle) {
        createdChannelId = randomId("fch");
        const channelKind =
          pack.packKind === "STORY"
            ? "STORIES"
            : pack.packKind === "GAME"
            ? "GAMES"
            : "VIDEOS";
        statements.push(
          db
            .prepare(
              `INSERT INTO family_channels (
                id, family_id, channel_kind, title, cover_url, drive_folder_id, sort_order, created_at
              ) VALUES (?1, ?2, ?3, ?4, ?5, NULL, 0, ?6)`
            )
            .bind(
              createdChannelId,
              familyId,
              channelKind,
              channelTitle,
              coverUrl,
              ts
            )
        );
      }

      const itemId = randomId("fit");
      const driveFileId =
        typeof sanitizedPayload.driveFileId === "string" &&
        sanitizedPayload.driveFileId.trim()
          ? sanitizedPayload.driveFileId.trim()
          : null;
      const telegramFileId =
        typeof sanitizedPayload.telegramFileId === "string" &&
        sanitizedPayload.telegramFileId.trim()
          ? sanitizedPayload.telegramFileId.trim()
          : null;
      const sourceMode = driveFileId
        ? "GOOGLE_DRIVE"
        : telegramFileId
        ? "TELEGRAM_FILE"
        : "BUILTIN";
      const mimeType =
        typeof sanitizedPayload.mimeType === "string" && sanitizedPayload.mimeType
          ? sanitizedPayload.mimeType
          : pack.packKind === "STORY"
          ? "application/json"
          : pack.packKind === "GAME"
          ? "text/html"
          : "video/mp4";
      const durationSec = Math.max(
        0,
        Math.round(Number(sanitizedPayload.durationSec) || 0)
      );

      createdItemIds.push(itemId);
      statements.push(
        db
          .prepare(
            `INSERT INTO family_items (
              id, family_id, channel_id, item_kind, title, category, cover_url,
              source_mode, drive_file_id, telegram_file_id, store_item_id,
              mime_type, duration_sec, payload_json, created_at
            ) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, NULL, ?11, ?12, ?13, ?14)`
          )
          .bind(
            itemId,
            familyId,
            createdChannelId,
            pack.packKind,
            pack.title,
            pack.category,
            coverUrl,
            sourceMode,
            driveFileId,
            telegramFileId,
            mimeType,
            durationSec,
            JSON.stringify({ ...sanitizedPayload, ...sharedMeta }),
            ts
          )
      );
    }

    for (const itemId of createdItemIds) {
      for (const child of allFamilyChildren) {
        const enabledFlag = targetIdSet.has(child.id) ? 1 : 0;
        statements.push(
          db
            .prepare(
              `INSERT INTO child_item_permissions (
                family_id, child_id, item_source, item_id, enabled, updated_at
              ) VALUES (?1, ?2, 'FAMILY', ?3, ?4, ?5)
              ON CONFLICT(child_id, item_source, item_id) DO UPDATE SET
                enabled = excluded.enabled,
                updated_at = excluded.updated_at`
            )
            .bind(familyId, child.id, itemId, enabledFlag, ts)
        );
      }
    }

    for (const child of targetChildren) {
      statements.push(
        db
          .prepare(
            "UPDATE children SET updated_at = ?1 WHERE id = ?2 AND family_id = ?3"
          )
          .bind(ts, child.id, familyId)
      );
    }

    if (statements.length > 0) {
      await db.batch(statements);
    }
  }

  return {
    ok: true,
    shareCode: pack.shareCode,
    packKind: pack.packKind,
    title: pack.title,
    sharedBy: pack.creatorName,
    isOfficial: false,
    target: isAll ? "ALL" : targetChildren[0]?.id ?? targetChildIdOrAll,
    affectedChildIds: targetChildren.map((c) => c.id),
    createdChannelId,
    createdItemIds,
    addedTaskCount,
  };
}

export async function submitSharePackForOfficialReview(
  db: D1Database,
  familyId: string,
  shareId: string
): Promise<FamilySharePack> {
  await ensureStoreSchemaMigrated(db);
  await assertFamilyExists(db, familyId);
  const cleanId = String(shareId ?? "").trim();
  if (!cleanId) {
    throw new FamilyServiceError("bad_share_id", "معرّف الحزمة مطلوب");
  }

  const row = await db
    .prepare(
      `SELECT id, share_code, creator_family_id, creator_name, pack_kind,
              title, category, payload_json, review_status, created_at
       FROM family_share_packs
       WHERE id = ?1 AND creator_family_id = ?2
       LIMIT 1`
    )
    .bind(cleanId, familyId)
    .first<FamilySharePackRow>();

  if (!row) {
    throw new FamilyServiceError(
      "not_found",
      "الحزمة غير موجودة أو لا تنتمي إلى هذه العائلة",
      404
    );
  }

  if (row.review_status === "APPROVED") {
    return formatSharePackRow(row);
  }

  await db
    .prepare(
      "UPDATE family_share_packs SET review_status = 'PENDING_STORE' WHERE id = ?1 AND creator_family_id = ?2"
    )
    .bind(cleanId, familyId)
    .run();

  return formatSharePackRow({ ...row, review_status: "PENDING_STORE" });
}

export async function listPendingShareSubmissions(
  telegramUserId: number | string,
  env: Pick<Env, "DB" | "PLATFORM_OWNER_TELEGRAM_ID">
): Promise<FamilySharePack[]> {
  assertPlatformOwner(telegramUserId, env);
  await ensureStoreSchemaMigrated(env.DB);

  const res = await env.DB
    .prepare(
      `SELECT id, share_code, creator_family_id, creator_name, pack_kind,
              title, category, payload_json, review_status, created_at
       FROM family_share_packs
       WHERE review_status = 'PENDING_STORE'
       ORDER BY created_at ASC, rowid ASC`
    )
    .all<FamilySharePackRow>();

  return (res.results || []).map(formatSharePackRow);
}

export async function reviewOfficialStoreSubmission(
  telegramUserId: number | string,
  env: Pick<Env, "DB" | "PLATFORM_OWNER_TELEGRAM_ID">,
  shareId: string,
  approve: boolean
): Promise<{
  ok: true;
  shareId: string;
  reviewStatus: ShareReviewStatus;
  approved: boolean;
  storeItemId: string | null;
}> {
  assertPlatformOwner(telegramUserId, env);
  await ensureStoreSchemaMigrated(env.DB);

  const cleanId = String(shareId ?? "").trim();
  if (!cleanId) {
    throw new FamilyServiceError("bad_share_id", "معرّف الحزمة مطلوب");
  }

  const row = await env.DB
    .prepare(
      `SELECT id, share_code, creator_family_id, creator_name, pack_kind,
              title, category, payload_json, review_status, created_at
       FROM family_share_packs
       WHERE id = ?1
       LIMIT 1`
    )
    .bind(cleanId)
    .first<FamilySharePackRow>();

  if (!row) {
    throw new FamilyServiceError("not_found", "طلب المراجعة غير موجود", 404);
  }

  if (!approve) {
    await env.DB
      .prepare("UPDATE family_share_packs SET review_status = 'REJECTED' WHERE id = ?1")
      .bind(cleanId)
      .run();
    return {
      ok: true,
      shareId: cleanId,
      reviewStatus: "REJECTED",
      approved: false,
      storeItemId: null,
    };
  }

  const rawPayload = safeJsonParse<Record<string, unknown>>(row.payload_json, {});
  const payload = sanitizeSharePayload(row.pack_kind, rawPayload);
  const sanitizedPayloadJson = JSON.stringify(payload);
  const storeItemId = `community_${row.id}`;
  const ts = nowIso();
  const subtitle =
    typeof payload.subtitle === "string" && payload.subtitle.trim()
      ? payload.subtitle.trim()
      : `مشاركة معتمدة من ${row.creator_name}`;
  const description =
    typeof payload.description === "string" ? payload.description.trim() : "";
  const ageRange =
    typeof payload.ageRange === "string" && payload.ageRange.trim()
      ? payload.ageRange.trim()
      : "٤–١٦ سنة";
  const coverUrl =
    sanitizeSafeUrl(payload.coverUrl) ?? DEFAULT_COVER_BY_KIND[row.pack_kind];
  const driveFolderId =
    typeof payload.driveFolderId === "string" && payload.driveFolderId.trim()
      ? payload.driveFolderId.trim()
      : null;
  const driveFileId =
    typeof payload.driveFileId === "string" && payload.driveFileId.trim()
      ? payload.driveFileId.trim()
      : null;
  const builtinSlug =
    typeof payload.slug === "string" && payload.slug.trim()
      ? payload.slug.trim()
      : null;
  const sizeKb = Math.max(1, Math.round(Number(payload.sizeKb) || 30));

  await env.DB.batch([
    env.DB
      .prepare(
        `INSERT INTO store_catalog (
          id, item_kind, title, subtitle, description, category, age_range,
          cover_url, drive_folder_id, drive_file_id, builtin_slug,
          payload_json, size_kb, is_official, is_published, created_at
        ) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?13, 1, 1, ?14)
        ON CONFLICT(id) DO UPDATE SET
          item_kind = excluded.item_kind,
          title = excluded.title,
          subtitle = excluded.subtitle,
          description = excluded.description,
          category = excluded.category,
          age_range = excluded.age_range,
          cover_url = excluded.cover_url,
          drive_folder_id = excluded.drive_folder_id,
          drive_file_id = excluded.drive_file_id,
          builtin_slug = excluded.builtin_slug,
          payload_json = excluded.payload_json,
          size_kb = excluded.size_kb,
          is_official = 1,
          is_published = 1`
      )
      .bind(
        storeItemId,
        row.pack_kind,
        row.title,
        subtitle,
        description,
        row.category,
        ageRange,
        coverUrl,
        driveFolderId,
        driveFileId,
        builtinSlug,
        sanitizedPayloadJson,
        sizeKb,
        ts
      ),
    env.DB
      .prepare("UPDATE family_share_packs SET review_status = 'APPROVED', payload_json = ?2 WHERE id = ?1")
      .bind(cleanId, sanitizedPayloadJson),
  ]);

  return {
    ok: true,
    shareId: cleanId,
    reviewStatus: "APPROVED",
    approved: true,
    storeItemId,
  };
}

/* -------------------- Owner Content Studio (Strict PLATFORM_OWNER_TELEGRAM_ID Only) -------------------- */

interface StoreCatalogFullRow extends StoreCatalogRow {
  is_published: number;
  created_at: string;
}

export interface OfficialStoreItemRecord {
  id: string;
  itemKind: StoreItemKind;
  item_kind: StoreItemKind;
  title: string;
  subtitle: string;
  description: string;
  category: string;
  ageRange: string;
  age_range: string;
  coverUrl: string;
  cover_url: string;
  driveFolderId: string | null;
  drive_folder_id: string | null;
  driveFileId: string | null;
  drive_file_id: string | null;
  builtinSlug: string | null;
  builtin_slug: string | null;
  payload: Record<string, unknown>;
  payload_json: string;
  sizeKb: number;
  size_kb: number;
  isOfficial: boolean;
  is_official: number;
  isPublished: boolean;
  is_published: number;
  createdAt: string;
  created_at: string;
}

export interface OwnerStoreUpsertInput {
  id?: string;
  itemKind?: StoreItemKind | string;
  item_kind?: StoreItemKind | string;
  title?: string;
  subtitle?: string;
  description?: string;
  category?: string;
  ageRange?: string;
  age_range?: string;
  coverUrl?: string;
  cover_url?: string;
  driveFolderId?: string | null;
  drive_folder_id?: string | null;
  driveFileId?: string | null;
  drive_file_id?: string | null;
  builtinSlug?: string | null;
  builtin_slug?: string | null;
  sizeKb?: number;
  size_kb?: number;
  isPublished?: boolean | number;
  is_published?: boolean | number;
  payload?: Record<string, unknown>;
  pdfUrl?: string;
  pdf_url?: string;
  streamUrl?: string;
  stream_url?: string;
  htmlUrl?: string;
  html_url?: string;
  gameUrl?: string;
  game_url?: string;
  sourceUrl?: string;
  source_url?: string;
  mediaUrl?: string;
  media_url?: string;
  launchUrl?: string;
  launch_url?: string;
  videoUrl?: string;
  thumbUrl?: string;
  thumbnailUrl?: string;
  imageUrl?: string;
  iconUrl?: string;
  url?: string;
  pages?: unknown;
  videos?: unknown;
  tasks?: unknown;
  durationSec?: number;
  mode?: string;
  theme?: string;
  slug?: string;
  topic?: string;
  curated?: boolean;
}

function formatOfficialStoreItemRow(
  row: StoreCatalogFullRow
): OfficialStoreItemRecord {
  const safeCover =
    sanitizeSafeUrl(row.cover_url) ?? DEFAULT_COVER_BY_KIND[row.item_kind];
  const sanitizedPayload = sanitizeSharePayload(
    row.item_kind,
    safeJsonParse<Record<string, unknown>>(row.payload_json, {})
  );
  const isOfficialInt = Number(row.is_official ?? 1) === 1 ? 1 : 0;
  const isPublishedInt = Number(row.is_published ?? 1) === 1 ? 1 : 0;

  return {
    id: row.id,
    itemKind: row.item_kind,
    item_kind: row.item_kind,
    title: row.title,
    subtitle: row.subtitle,
    description: row.description,
    category: row.category,
    ageRange: row.age_range,
    age_range: row.age_range,
    coverUrl: safeCover,
    cover_url: safeCover,
    driveFolderId: row.drive_folder_id,
    drive_folder_id: row.drive_folder_id,
    driveFileId: row.drive_file_id,
    drive_file_id: row.drive_file_id,
    builtinSlug: row.builtin_slug,
    builtin_slug: row.builtin_slug,
    payload: sanitizedPayload,
    payload_json: JSON.stringify(sanitizedPayload),
    sizeKb: row.size_kb,
    size_kb: row.size_kb,
    isOfficial: isOfficialInt === 1,
    is_official: isOfficialInt,
    isPublished: isPublishedInt === 1,
    is_published: isPublishedInt,
    createdAt: row.created_at,
    created_at: row.created_at,
  };
}

function normalizeOptionalDriveId(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;
  if (SAFE_SHARE_DRIVE_ID_RE.test(trimmed)) return trimmed;
  const parsed = parseGoogleDriveIdFromInput(trimmed);
  return parsed?.id ?? null;
}

export async function listAllOfficialStoreItemsForOwner(
  telegramUserId: number | string,
  env: Pick<Env, "DB" | "PLATFORM_OWNER_TELEGRAM_ID">
): Promise<OfficialStoreItemRecord[]> {
  assertPlatformOwner(telegramUserId, env);
  await ensureStoreSchemaMigrated(env.DB);

  const res = await env.DB
    .prepare(
      `SELECT id, item_kind, title, subtitle, description, category, age_range,
              cover_url, drive_folder_id, drive_file_id, builtin_slug,
              payload_json, size_kb, is_official, is_published, created_at
       FROM store_catalog
       ORDER BY rowid ASC`
    )
    .all<StoreCatalogFullRow>();

  return (res.results || []).map(formatOfficialStoreItemRow);
}

export async function upsertOfficialStoreItemForOwner(
  telegramUserId: number | string,
  env: Pick<Env, "DB" | "PLATFORM_OWNER_TELEGRAM_ID">,
  input: OwnerStoreUpsertInput
): Promise<{
  ok: true;
  created: boolean;
  item: OfficialStoreItemRecord;
}> {
  assertPlatformOwner(telegramUserId, env);
  await ensureStoreSchemaMigrated(env.DB);

  if (!input || typeof input !== "object" || Array.isArray(input)) {
    throw new FamilyServiceError("bad_request", "بيانات العنصر غير صالحة");
  }

  const itemKind = String(input.itemKind ?? input.item_kind ?? "")
    .trim()
    .toUpperCase() as StoreItemKind;
  if (!VALID_STORE_ITEM_KINDS.has(itemKind)) {
    throw new FamilyServiceError("bad_item_kind", "نوع عنصر المتجر غير صالح");
  }

  const cleanTitle = String(input.title ?? "").trim();
  if (!cleanTitle || cleanTitle.length > 120) {
    throw new FamilyServiceError(
      "bad_title",
      "عنوان العنصر مطلوب (بحد أقصى ١٢٠ حرفاً)"
    );
  }

  const rawId = typeof input.id === "string" ? input.id.trim() : "";
  if (rawId && !/^[A-Za-z0-9_-]{3,80}$/.test(rawId)) {
    throw new FamilyServiceError("bad_item_id", "معرّف العنصر غير صالح");
  }

  const prefixByKind: Record<StoreItemKind, string> = {
    STORY: "story",
    VIDEO: "video",
    VIDEO_CHANNEL: "chan",
    GAME: "game",
    TASK_PACK: "pack",
  };
  const itemId = rawId || randomId(prefixByKind[itemKind]);

  const existing = await env.DB
    .prepare(
      `SELECT id, item_kind, title, subtitle, description, category, age_range,
              cover_url, drive_folder_id, drive_file_id, builtin_slug,
              payload_json, size_kb, is_official, is_published, created_at
       FROM store_catalog
       WHERE id = ?1
       LIMIT 1`
    )
    .bind(itemId)
    .first<StoreCatalogFullRow>();

  const subtitle = (
    input.subtitle !== undefined ? String(input.subtitle ?? "") : existing?.subtitle ?? ""
  )
    .trim()
    .slice(0, 200);
  const description = (
    input.description !== undefined
      ? String(input.description ?? "")
      : existing?.description ?? ""
  )
    .trim()
    .slice(0, 1000);
  const category =
    input.category !== undefined
      ? String(input.category ?? "عام").trim() || "عام"
      : existing?.category || "عام";
  const rawAge = input.ageRange !== undefined ? input.ageRange : input.age_range;
  const ageRange =
    rawAge !== undefined
      ? String(rawAge ?? "٤–١٢ سنة").trim() || "٤–١٢ سنة"
      : existing?.age_range || "٤–١٢ سنة";

  const existingPayload =
    existing && existing.item_kind === itemKind
      ? safeJsonParse<Record<string, unknown>>(existing.payload_json, {})
      : {};
  const basePayload: Record<string, unknown> =
    input.payload && typeof input.payload === "object" && !Array.isArray(input.payload)
      ? { ...input.payload }
      : { ...existingPayload };

  const assignUrlField = (
    camelKey: string,
    camelVal: unknown,
    snakeVal?: unknown
  ) => {
    const val = camelVal !== undefined ? camelVal : snakeVal;
    if (val !== undefined) {
      basePayload[camelKey] = val;
    }
  };

  assignUrlField("pdfUrl", input.pdfUrl, input.pdf_url);
  assignUrlField("streamUrl", input.streamUrl, input.stream_url);
  assignUrlField("htmlUrl", input.htmlUrl, input.html_url);
  assignUrlField("gameUrl", input.gameUrl, input.game_url);
  assignUrlField("sourceUrl", input.sourceUrl, input.source_url);
  assignUrlField("mediaUrl", input.mediaUrl, input.media_url);
  assignUrlField("launchUrl", input.launchUrl, input.launch_url);
  if (input.videoUrl !== undefined) basePayload.videoUrl = input.videoUrl;
  if (input.thumbUrl !== undefined) basePayload.thumbUrl = input.thumbUrl;
  if (input.thumbnailUrl !== undefined) basePayload.thumbnailUrl = input.thumbnailUrl;
  if (input.imageUrl !== undefined) basePayload.imageUrl = input.imageUrl;
  if (input.iconUrl !== undefined) basePayload.iconUrl = input.iconUrl;
  if (input.url !== undefined) basePayload.url = input.url;

  if (input.pages !== undefined) basePayload.pages = input.pages;
  if (input.videos !== undefined) basePayload.videos = input.videos;
  if (input.tasks !== undefined) basePayload.tasks = input.tasks;
  if (input.durationSec !== undefined) basePayload.durationSec = input.durationSec;
  if (input.mode !== undefined) basePayload.mode = input.mode;
  if (input.theme !== undefined) basePayload.theme = input.theme;
  if (input.slug !== undefined) basePayload.slug = input.slug;
  if (input.topic !== undefined) basePayload.topic = input.topic;
  if (input.curated !== undefined) basePayload.curated = input.curated;

  const hasTopCover =
    input.coverUrl !== undefined || input.cover_url !== undefined;
  const rawTopCover = hasTopCover
    ? input.coverUrl !== undefined
      ? input.coverUrl
      : input.cover_url
    : basePayload.coverUrl !== undefined
    ? basePayload.coverUrl
    : existing?.cover_url;
  const coverUrl =
    sanitizeSafeUrl(rawTopCover) ?? DEFAULT_COVER_BY_KIND[itemKind];

  if ("coverUrl" in basePayload) {
    basePayload.coverUrl = coverUrl;
  }

  const sanitizedPayload = sanitizeSharePayload(itemKind, basePayload);
  if (itemKind === "TASK_PACK") {
    sanitizedPayload.tasks = normalizePackTasks(sanitizedPayload.tasks);
  }

  const hasDriveFolderInput =
    input.driveFolderId !== undefined || input.drive_folder_id !== undefined;
  const driveFolderId = hasDriveFolderInput
    ? normalizeOptionalDriveId(input.driveFolderId ?? input.drive_folder_id)
    : normalizeOptionalDriveId(
        sanitizedPayload.driveFolderId ?? existing?.drive_folder_id
      );

  const hasDriveFileInput =
    input.driveFileId !== undefined || input.drive_file_id !== undefined;
  const driveFileId = hasDriveFileInput
    ? normalizeOptionalDriveId(input.driveFileId ?? input.drive_file_id)
    : normalizeOptionalDriveId(
        sanitizedPayload.driveFileId ?? existing?.drive_file_id
      );

  const hasSlugInput =
    input.builtinSlug !== undefined || input.builtin_slug !== undefined;
  const rawSlugValue = hasSlugInput
    ? input.builtinSlug ?? input.builtin_slug
    : existing?.builtin_slug;
  const rawSlug = typeof rawSlugValue === "string" ? rawSlugValue.trim() : "";
  const builtinSlug =
    rawSlug && /^[A-Za-z0-9_-]{2,64}$/.test(rawSlug) ? rawSlug : null;

  const rawSize =
    input.sizeKb !== undefined
      ? input.sizeKb
      : input.size_kb !== undefined
      ? input.size_kb
      : sanitizedPayload.sizeKb !== undefined
      ? sanitizedPayload.sizeKb
      : existing?.size_kb;
  const sizeKb = Math.max(1, Math.round(Number(rawSize) || 50));

  const rawPublished =
    input.isPublished !== undefined ? input.isPublished : input.is_published;
  const isPublishedInt =
    rawPublished !== undefined
      ? rawPublished === true ||
        rawPublished === 1 ||
        String(rawPublished).toLowerCase() === "true" ||
        String(rawPublished) === "1"
        ? 1
        : 0
      : existing
      ? Number(existing.is_published)
      : 1;

  const createdAt = existing?.created_at || nowIso();
  const payloadJson = JSON.stringify(sanitizedPayload);

  await env.DB
    .prepare(
      `INSERT INTO store_catalog (
        id, item_kind, title, subtitle, description, category, age_range,
        cover_url, drive_folder_id, drive_file_id, builtin_slug,
        payload_json, size_kb, is_official, is_published, created_at
      ) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?13, 1, ?14, ?15)
      ON CONFLICT(id) DO UPDATE SET
        item_kind = excluded.item_kind,
        title = excluded.title,
        subtitle = excluded.subtitle,
        description = excluded.description,
        category = excluded.category,
        age_range = excluded.age_range,
        cover_url = excluded.cover_url,
        drive_folder_id = excluded.drive_folder_id,
        drive_file_id = excluded.drive_file_id,
        builtin_slug = excluded.builtin_slug,
        payload_json = excluded.payload_json,
        size_kb = excluded.size_kb,
        is_official = 1,
        is_published = excluded.is_published`
    )
    .bind(
      itemId,
      itemKind,
      cleanTitle,
      subtitle,
      description,
      category,
      ageRange,
      coverUrl,
      driveFolderId,
      driveFileId,
      builtinSlug,
      payloadJson,
      sizeKb,
      isPublishedInt,
      createdAt
    )
    .run();

  const savedRow = await env.DB
    .prepare(
      `SELECT id, item_kind, title, subtitle, description, category, age_range,
              cover_url, drive_folder_id, drive_file_id, builtin_slug,
              payload_json, size_kb, is_official, is_published, created_at
       FROM store_catalog
       WHERE id = ?1
       LIMIT 1`
    )
    .bind(itemId)
    .first<StoreCatalogFullRow>();

  const item = formatOfficialStoreItemRow(
    savedRow ?? {
      id: itemId,
      item_kind: itemKind,
      title: cleanTitle,
      subtitle,
      description,
      category,
      age_range: ageRange,
      cover_url: coverUrl,
      drive_folder_id: driveFolderId,
      drive_file_id: driveFileId,
      builtin_slug: builtinSlug,
      payload_json: payloadJson,
      size_kb: sizeKb,
      is_official: 1,
      is_published: isPublishedInt,
      created_at: createdAt,
    }
  );

  return {
    ok: true,
    created: !existing,
    item,
  };
}

export async function toggleOfficialStorePublishForOwner(
  telegramUserId: number | string,
  env: Pick<Env, "DB" | "PLATFORM_OWNER_TELEGRAM_ID">,
  itemId: string,
  isPublished: boolean
): Promise<{
  ok: true;
  itemId: string;
  isPublished: boolean;
  item: OfficialStoreItemRecord;
}> {
  assertPlatformOwner(telegramUserId, env);
  await ensureStoreSchemaMigrated(env.DB);

  const cleanId = String(itemId ?? "").trim();
  if (!cleanId) {
    throw new FamilyServiceError("bad_item", "معرّف عنصر المتجر مطلوب");
  }

  const existing = await env.DB
    .prepare(
      `SELECT id, item_kind, title, subtitle, description, category, age_range,
              cover_url, drive_folder_id, drive_file_id, builtin_slug,
              payload_json, size_kb, is_official, is_published, created_at
       FROM store_catalog
       WHERE id = ?1
       LIMIT 1`
    )
    .bind(cleanId)
    .first<StoreCatalogFullRow>();

  if (!existing) {
    throw new FamilyServiceError("not_found", "عنصر المتجر غير موجود", 404);
  }

  const nextPublishedInt = isPublished ? 1 : 0;
  await env.DB
    .prepare("UPDATE store_catalog SET is_published = ?1 WHERE id = ?2")
    .bind(nextPublishedInt, cleanId)
    .run();

  return {
    ok: true,
    itemId: cleanId,
    isPublished: nextPublishedInt === 1,
    item: formatOfficialStoreItemRow({
      ...existing,
      is_published: nextPublishedInt,
    }),
  };
}

/* ==================== Multi-Parent Family Governance & RBAC ==================== */

const governanceSchemaEnsured = new WeakSet<D1Database>();
const INVITABLE_PERMISSIONS = new Set<Exclude<FamilyPermissionLevel, "OWNER">>([
  "FULL",
  "CONTENT",
  "MONITOR",
]);

/**
 * Lazily ensures `family_member_profiles` and `family_invites` tables and indexes
 * exist on existing D1/SQLite databases before migration 0004 is run manually.
 */
export async function ensureFamilyGovernanceSchema(db: D1Database): Promise<void> {
  if (governanceSchemaEnsured.has(db)) {
    return;
  }

  await db.batch([
    db.prepare(
      `CREATE TABLE IF NOT EXISTS family_member_profiles (
        family_id TEXT NOT NULL REFERENCES families(id) ON DELETE CASCADE,
        telegram_user_id TEXT NOT NULL,
        display_name TEXT NOT NULL DEFAULT '',
        relation_label TEXT NOT NULL DEFAULT 'ولي أمر',
        permission_level TEXT NOT NULL DEFAULT 'MONITOR' CHECK (permission_level IN ('OWNER', 'FULL', 'CONTENT', 'MONITOR')),
        invited_by_telegram_id TEXT,
        last_active_at TEXT,
        created_at TEXT NOT NULL,
        PRIMARY KEY (family_id, telegram_user_id)
      ) STRICT`
    ),
    db.prepare(
      "CREATE INDEX IF NOT EXISTS idx_family_member_profiles_tg ON family_member_profiles(telegram_user_id)"
    ),
    db.prepare(
      `CREATE TABLE IF NOT EXISTS family_invites (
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
      ) STRICT`
    ),
    db.prepare(
      "CREATE INDEX IF NOT EXISTS idx_family_invites_family ON family_invites(family_id, expires_at)"
    ),
    db.prepare(
      `INSERT OR IGNORE INTO family_member_profiles (
        family_id, telegram_user_id, display_name, relation_label,
        permission_level, invited_by_telegram_id, last_active_at, created_at
      )
      SELECT fp.family_id,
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
      INNER JOIN families f ON f.id = fp.family_id`
    ),
    db.prepare(
      `UPDATE family_member_profiles
       SET permission_level = 'OWNER'
       WHERE EXISTS (
         SELECT 1
         FROM family_parents fp
         INNER JOIN families f ON f.id = fp.family_id
         WHERE fp.family_id = family_member_profiles.family_id
           AND CAST(fp.telegram_user_id AS TEXT) = family_member_profiles.telegram_user_id
           AND (fp.role = 'OWNER' OR f.owner_telegram_id = fp.telegram_user_id)
       )`
    ),
    db.prepare(
      `UPDATE family_member_profiles
       SET permission_level = 'MONITOR'
       WHERE permission_level = 'OWNER'
         AND NOT EXISTS (
           SELECT 1
           FROM family_parents fp
           INNER JOIN families f ON f.id = fp.family_id
           WHERE fp.family_id = family_member_profiles.family_id
             AND CAST(fp.telegram_user_id AS TEXT) = family_member_profiles.telegram_user_id
             AND (fp.role = 'OWNER' OR f.owner_telegram_id = fp.telegram_user_id)
         )`
    ),
    db.prepare(
      `UPDATE family_invites
       SET permission_level = 'MONITOR'
       WHERE permission_level NOT IN ('FULL', 'CONTENT', 'MONITOR')`
    ),
  ]);

  governanceSchemaEnsured.add(db);
}

export function permissionLevelArabicLabel(level: FamilyPermissionLevel): string {
  if (level === "OWNER") return "مدير العائلة";
  if (level === "FULL") return "إدارة كاملة";
  if (level === "CONTENT") return "المحتوى فقط";
  return "المتابعة والتشجيع";
}

function sanitizeRelationLabel(raw: unknown): string {
  const s = typeof raw === "string" ? raw.trim().replace(/\s+/g, " ") : "";
  if (!s) return "ولي أمر";
  return s.slice(0, 40);
}

function normalizeInvitablePermission(
  raw: unknown
): Exclude<FamilyPermissionLevel, "OWNER"> {
  const upper = typeof raw === "string" ? raw.trim().toUpperCase() : "";
  if (
    INVITABLE_PERMISSIONS.has(
      upper as Exclude<FamilyPermissionLevel, "OWNER">
    )
  ) {
    return upper as Exclude<FamilyPermissionLevel, "OWNER">;
  }
  throw new FamilyServiceError(
    "BAD_PERMISSION_LEVEL",
    "مستوى الصلاحية غير صالح (المتاح: FULL أو CONTENT أو MONITOR).",
    400
  );
}

function normalizeStoredPermission(
  raw: unknown,
  fallback: FamilyPermissionLevel
): FamilyPermissionLevel {
  const upper = typeof raw === "string" ? raw.trim().toUpperCase() : "";
  if (
    upper === "OWNER" ||
    upper === "FULL" ||
    upper === "CONTENT" ||
    upper === "MONITOR"
  ) {
    return upper;
  }
  return fallback;
}

function parseTelegramUserIdParam(raw: unknown): { idNum: number; idStr: string } {
  const normalized = normalizeDigits(String(raw ?? "")).trim();
  if (!/^\d{1,20}$/.test(normalized)) {
    throw new FamilyServiceError(
      "BAD_TELEGRAM_ID",
      "معرّف تيليجرام للعضو غير صالح.",
      400
    );
  }
  const idNum = Number(normalized);
  if (!Number.isSafeInteger(idNum) || idNum <= 0) {
    throw new FamilyServiceError(
      "BAD_TELEGRAM_ID",
      "معرّف تيليجرام للعضو غير صالح.",
      400
    );
  }
  return { idNum, idStr: normalized };
}

export async function getCurrentFamilyMember(
  db: D1Database,
  familyId: string,
  telegramUserId: number,
  fallbackDisplayName = "ولي الأمر"
): Promise<FamilyMemberProfile> {
  await ensureFamilyGovernanceSchema(db);
  const row = await db
    .prepare(
      `SELECT fp.telegram_user_id,
              fp.display_name AS parent_display_name,
              fp.role,
              f.owner_telegram_id,
              fmp.display_name AS profile_display_name,
              fmp.relation_label,
              fmp.permission_level,
              fmp.last_active_at
       FROM family_parents fp
       INNER JOIN families f ON f.id = fp.family_id
       LEFT JOIN family_member_profiles fmp
         ON fmp.family_id = fp.family_id
        AND fmp.telegram_user_id = CAST(fp.telegram_user_id AS TEXT)
       WHERE fp.family_id = ?1 AND fp.telegram_user_id = ?2
       LIMIT 1`
    )
    .bind(familyId, telegramUserId)
    .first<{
      telegram_user_id: number;
      parent_display_name: string;
      role: FamilyMemberRole;
      owner_telegram_id: number;
      profile_display_name: string | null;
      relation_label: string | null;
      permission_level: string | null;
      last_active_at: string | null;
    }>();

  if (!row) {
    throw new FamilyServiceError(
      "FORBIDDEN_PERMISSION",
      "لست عضواً في هذه العائلة.",
      403
    );
  }

  const isOwner =
    row.role === "OWNER" || Number(row.owner_telegram_id) === telegramUserId;
  const permissionLevel: FamilyPermissionLevel = isOwner
    ? "OWNER"
    : normalizeStoredPermission(row.permission_level, "MONITOR");
  if (permissionLevel === "OWNER" && !isOwner) {
    return {
      telegramUserId: String(telegramUserId),
      displayName:
        (row.profile_display_name || "").trim() ||
        (row.parent_display_name || "").trim() ||
        fallbackDisplayName,
      relationLabel: sanitizeRelationLabel(row.relation_label),
      role: "CO_PARENT",
      permissionLevel: "MONITOR",
      isFamilyOwner: false,
      lastActiveAt: row.last_active_at ?? null,
    };
  }

  return {
    telegramUserId: String(telegramUserId),
    displayName:
      (row.profile_display_name || "").trim() ||
      (row.parent_display_name || "").trim() ||
      fallbackDisplayName,
    relationLabel: sanitizeRelationLabel(row.relation_label),
    role: isOwner ? "OWNER" : "CO_PARENT",
    permissionLevel,
    isFamilyOwner: isOwner,
    lastActiveAt: row.last_active_at ?? null,
  };
}

export async function listFamilyMembers(
  db: D1Database,
  familyId: string
): Promise<FamilyMemberSummary[]> {
  await ensureFamilyGovernanceSchema(db);
  const res = await db
    .prepare(
      `SELECT fp.telegram_user_id,
              fp.display_name AS parent_display_name,
              fp.role,
              f.owner_telegram_id,
              fmp.display_name AS profile_display_name,
              fmp.relation_label,
              fmp.permission_level,
              fmp.last_active_at
       FROM family_parents fp
       INNER JOIN families f ON f.id = fp.family_id
       LEFT JOIN family_member_profiles fmp
         ON fmp.family_id = fp.family_id
        AND fmp.telegram_user_id = CAST(fp.telegram_user_id AS TEXT)
       WHERE fp.family_id = ?1
       ORDER BY CASE
         WHEN fp.role = 'OWNER' OR f.owner_telegram_id = fp.telegram_user_id THEN 0
         ELSE 1
       END, fp.created_at ASC`
    )
    .bind(familyId)
    .all<{
      telegram_user_id: number;
      parent_display_name: string;
      role: FamilyMemberRole;
      owner_telegram_id: number;
      profile_display_name: string | null;
      relation_label: string | null;
      permission_level: string | null;
      last_active_at: string | null;
    }>();

  return (res.results || []).map((row) => {
    const isOwner =
      row.role === "OWNER" ||
      Number(row.owner_telegram_id) === Number(row.telegram_user_id);
    const storedPerm = normalizeStoredPermission(
      row.permission_level,
      isOwner ? "OWNER" : "MONITOR"
    );
    const permissionLevel: FamilyPermissionLevel = isOwner
      ? "OWNER"
      : storedPerm === "OWNER"
      ? "MONITOR"
      : storedPerm;
    return {
      telegramUserId: String(row.telegram_user_id),
      displayName:
        (row.profile_display_name || "").trim() ||
        (row.parent_display_name || "").trim() ||
        "ولي الأمر",
      relationLabel: sanitizeRelationLabel(row.relation_label),
      role: isOwner ? "OWNER" : "CO_PARENT",
      permissionLevel,
      lastActiveAt: row.last_active_at ?? null,
    };
  });
}

export async function listActiveFamilyInvites(
  db: D1Database,
  familyId: string,
  botUsername: string
): Promise<FamilyInviteSummary[]> {
  await ensureFamilyGovernanceSchema(db);
  const cleanBot = (botUsername || "hadaiq_home_bot").trim().replace(/^@/, "");
  const nowStr = nowIso();
  const res = await db
    .prepare(
      `SELECT invite_token, relation_label, permission_level, expires_at
       FROM family_invites
       WHERE family_id = ?1
         AND used_by_telegram_id IS NULL
         AND used_at IS NULL
         AND expires_at > ?2
       ORDER BY created_at DESC
       LIMIT 25`
    )
    .bind(familyId, nowStr)
    .all<{
      invite_token: string;
      relation_label: string;
      permission_level: Exclude<FamilyPermissionLevel, "OWNER">;
      expires_at: string;
    }>();

  return (res.results || []).map((row) => ({
    inviteToken: row.invite_token,
    inviteUrl: `https://t.me/${cleanBot}?start=inv_${row.invite_token}`,
    relationLabel: sanitizeRelationLabel(row.relation_label),
    permissionLevel: normalizeInvitablePermission(row.permission_level),
    expiresAt: row.expires_at,
  }));
}

export async function createFamilyInvite(
  db: D1Database,
  env: Pick<Env, "BOT_USERNAME">,
  familyId: string,
  invitedByTelegramId: number,
  input: { relationLabel?: string; permissionLevel?: string }
): Promise<FamilyInviteSummary> {
  await ensureFamilyGovernanceSchema(db);
  const actor = await getCurrentFamilyMember(db, familyId, invitedByTelegramId);
  if (!actor.isFamilyOwner) {
    throw new FamilyServiceError(
      "FORBIDDEN_PERMISSION",
      "هذه الصلاحية مخصصة لمدير العائلة فقط.",
      403
    );
  }

  const permissionLevel =
    input.permissionLevel !== undefined &&
    String(input.permissionLevel).trim() !== ""
      ? normalizeInvitablePermission(input.permissionLevel)
      : "MONITOR";
  const relationLabel = sanitizeRelationLabel(input.relationLabel);
  const inviteToken = generateDeviceToken43();
  const now = new Date();
  const createdAt = now.toISOString();
  const expiresAt = new Date(now.getTime() + 48 * 60 * 60 * 1000).toISOString();
  const cleanBot = (env.BOT_USERNAME || "hadaiq_home_bot")
    .trim()
    .replace(/^@/, "");

  await db
    .prepare(
      `INSERT INTO family_invites (
        invite_token, family_id, invited_by_telegram_id,
        relation_label, permission_level, expires_at,
        used_by_telegram_id, used_at, created_at
      ) VALUES (?1, ?2, ?3, ?4, ?5, ?6, NULL, NULL, ?7)`
    )
    .bind(
      inviteToken,
      familyId,
      String(invitedByTelegramId),
      relationLabel,
      permissionLevel,
      expiresAt,
      createdAt
    )
    .run();

  return {
    inviteToken,
    inviteUrl: `https://t.me/${cleanBot}?start=inv_${inviteToken}`,
    relationLabel,
    permissionLevel,
    expiresAt,
  };
}

async function isUntouchedStarterFamily(
  db: D1Database,
  familyId: string,
  ownerTelegramId: number
): Promise<boolean> {
  const [
    devRow,
    evRow,
    itemRow,
    chRow,
    driveRow,
    shareRow,
    parentsRow,
    childrenRes,
  ] = await Promise.all([
    db
      .prepare("SELECT COUNT(*) AS cnt FROM kid_devices WHERE family_id = ?1")
      .bind(familyId)
      .first<{ cnt: number }>(),
    db
      .prepare("SELECT COUNT(*) AS cnt FROM kid_events WHERE family_id = ?1")
      .bind(familyId)
      .first<{ cnt: number }>(),
    db
      .prepare("SELECT COUNT(*) AS cnt FROM family_items WHERE family_id = ?1")
      .bind(familyId)
      .first<{ cnt: number }>(),
    db
      .prepare("SELECT COUNT(*) AS cnt FROM family_channels WHERE family_id = ?1")
      .bind(familyId)
      .first<{ cnt: number }>(),
    db
      .prepare(
        "SELECT COUNT(*) AS cnt FROM family_drive_auth WHERE family_id = ?1"
      )
      .bind(familyId)
      .first<{ cnt: number }>(),
    db
      .prepare(
        "SELECT COUNT(*) AS cnt FROM family_share_packs WHERE creator_family_id = ?1"
      )
      .bind(familyId)
      .first<{ cnt: number }>(),
    db
      .prepare(
        "SELECT COUNT(*) AS cnt FROM family_parents WHERE family_id = ?1"
      )
      .bind(familyId)
      .first<{ cnt: number }>(),
    db
      .prepare(
        "SELECT name, confirmed_json, messages_json FROM children WHERE family_id = ?1"
      )
      .bind(familyId)
      .all<{ name: string; confirmed_json: string; messages_json: string }>(),
  ]);

  if (
    Number(devRow?.cnt ?? 0) > 0 ||
    Number(evRow?.cnt ?? 0) > 0 ||
    Number(itemRow?.cnt ?? 0) > 0 ||
    Number(chRow?.cnt ?? 0) > 0 ||
    Number(driveRow?.cnt ?? 0) > 0 ||
    Number(shareRow?.cnt ?? 0) > 0 ||
    Number(parentsRow?.cnt ?? 0) > 1
  ) {
    return false;
  }

  const famRow = await db
    .prepare(
      "SELECT owner_telegram_id, drive_root_folder_id FROM families WHERE id = ?1 LIMIT 1"
    )
    .bind(familyId)
    .first<{ owner_telegram_id: number; drive_root_folder_id: string | null }>();
  if (
    !famRow ||
    Number(famRow.owner_telegram_id) !== ownerTelegramId ||
    famRow.drive_root_folder_id
  ) {
    return false;
  }

  const children = childrenRes.results || [];
  if (children.length > 1) {
    return false;
  }
  if (children.length === 1) {
    const c = children[0];
    if (
      c.name !== "الطفل ١" ||
      c.confirmed_json !== "{}" ||
      c.messages_json !== "[]"
    ) {
      return false;
    }
  }
  return true;
}

export async function acceptFamilyInvite(
  db: D1Database,
  env: Pick<Env, "OFFICIAL_STORE_VIDEOS_FOLDER_ID">,
  inviteTokenRaw: string,
  tgUser: { id: number; first_name: string }
): Promise<{
  ok: true;
  familyId: string;
  familyTitle: string;
  ownerTelegramId: number;
  displayName: string;
  relationLabel: string;
  permissionLevel: Exclude<FamilyPermissionLevel, "OWNER">;
}> {
  await ensureOfficialStoreSeededOnce(db, env);
  await ensureFamilyGovernanceSchema(db);

  const trimmed = String(inviteTokenRaw ?? "").trim();
  const token = trimmed.startsWith("inv_") ? trimmed.slice(4) : trimmed;
  if (!/^[A-Za-z0-9_-]{12,96}$/.test(token)) {
    throw new FamilyServiceError(
      "invite_not_found",
      "رابط الدعوة غير صالح أو غير مكتمل.",
      404
    );
  }

  const invite = await db
    .prepare(
      `SELECT invite_token, family_id, invited_by_telegram_id,
              relation_label, permission_level, expires_at,
              used_by_telegram_id, used_at
       FROM family_invites
       WHERE invite_token = ?1
       LIMIT 1`
    )
    .bind(token)
    .first<{
      invite_token: string;
      family_id: string;
      invited_by_telegram_id: string;
      relation_label: string;
      permission_level: string;
      expires_at: string;
      used_by_telegram_id: string | null;
      used_at: string | null;
    }>();

  if (!invite) {
    throw new FamilyServiceError(
      "invite_not_found",
      "رابط الدعوة غير صالح أو غير موجود.",
      404
    );
  }

  if (invite.used_by_telegram_id || invite.used_at) {
    throw new FamilyServiceError(
      "invite_used",
      "تم استخدام رابط الدعوة هذا مسبقاً.",
      409
    );
  }

  const ts = nowIso();
  if (invite.expires_at <= ts) {
    throw new FamilyServiceError(
      "invite_expired",
      "انتهت صلاحية رابط الدعوة (٤٨ ساعة). اطلب رابطاً جديداً من مدير العائلة.",
      410
    );
  }

  const targetFam = await db
    .prepare("SELECT id, title, owner_telegram_id FROM families WHERE id = ?1 LIMIT 1")
    .bind(invite.family_id)
    .first<{ id: string; title: string; owner_telegram_id: number }>();
  if (!targetFam) {
    throw new FamilyServiceError(
      "not_found",
      "مساحة العائلة المدعوة غير موجودة.",
      404
    );
  }

  if (Number(targetFam.owner_telegram_id) === tgUser.id) {
    throw new FamilyServiceError(
      "already_owner",
      "أنت مدير هذه العائلة بالفعل.",
      409
    );
  }

  const existingMemberships = await db
    .prepare("SELECT family_id, role FROM family_parents WHERE telegram_user_id = ?1")
    .bind(tgUser.id)
    .all<{ family_id: string; role: FamilyMemberRole }>();

  const starterFamiliesToClean: string[] = [];
  for (const membership of existingMemberships.results || []) {
    if (membership.family_id === invite.family_id) {
      continue;
    }
    const canDiscard = await isUntouchedStarterFamily(
      db,
      membership.family_id,
      tgUser.id
    );
    if (!canDiscard) {
      throw new FamilyServiceError(
        "already_in_family",
        "حسابك مرتبط بعائلة أخرى تحتوي على بيانات حالياً.",
        409
      );
    }
    starterFamiliesToClean.push(membership.family_id);
  }

  const displayName = (tgUser.first_name || "").trim() || "ولي الأمر";
  const relationLabel = sanitizeRelationLabel(invite.relation_label);
  const permissionLevel = normalizeInvitablePermission(invite.permission_level);
  const claimantId = String(tgUser.id);
  const claimGuardSql = `EXISTS (
    SELECT 1 FROM family_invites
    WHERE invite_token = ?2
      AND used_by_telegram_id = ?3
      AND used_at = ?4
  )`;
  const atomicStatements: D1PreparedStatement[] = [
    db
      .prepare(
        `UPDATE family_invites
         SET used_by_telegram_id = ?1, used_at = ?2
         WHERE invite_token = ?3
           AND used_by_telegram_id IS NULL
           AND used_at IS NULL
           AND expires_at > ?2`
      )
      .bind(claimantId, ts, token),
  ];

  // Every cleanup statement is guarded by this exact claim. If a concurrent
  // consumer won the token, the losing batch becomes a complete no-op.
  for (const oldFamId of starterFamiliesToClean) {
    atomicStatements.push(
      db
        .prepare(
          `DELETE FROM family_member_profiles
           WHERE family_id = ?1 AND ${claimGuardSql}`
        )
        .bind(oldFamId, token, claimantId, ts),
      db
        .prepare(
          `DELETE FROM family_invites
           WHERE family_id = ?1 AND ${claimGuardSql}`
        )
        .bind(oldFamId, token, claimantId, ts),
      db
        .prepare(
          `DELETE FROM families
           WHERE id = ?1 AND ${claimGuardSql}`
        )
        .bind(oldFamId, token, claimantId, ts)
    );
  }

  atomicStatements.push(
    db
      .prepare(
        `INSERT INTO family_parents (family_id, telegram_user_id, display_name, role, created_at)
         SELECT fi.family_id, ?1, ?2, 'CO_PARENT', ?3
         FROM family_invites fi
         WHERE fi.invite_token = ?4
           AND fi.family_id = ?5
           AND fi.used_by_telegram_id = ?6
           AND fi.used_at = ?3
         ON CONFLICT(family_id, telegram_user_id) DO UPDATE SET
           display_name = excluded.display_name`
      )
      .bind(
        tgUser.id,
        displayName,
        ts,
        token,
        invite.family_id,
        claimantId
      ),
    db
      .prepare(
        `INSERT INTO family_member_profiles (
          family_id, telegram_user_id, display_name, relation_label,
          permission_level, invited_by_telegram_id, last_active_at, created_at
        )
        SELECT fi.family_id, ?1, ?2, ?3, ?4, fi.invited_by_telegram_id, ?5, ?5
        FROM family_invites fi
        WHERE fi.invite_token = ?6
          AND fi.family_id = ?7
          AND fi.used_by_telegram_id = ?1
          AND fi.used_at = ?5
        ON CONFLICT(family_id, telegram_user_id) DO UPDATE SET
          display_name = excluded.display_name,
          relation_label = excluded.relation_label,
          permission_level = excluded.permission_level,
          invited_by_telegram_id = excluded.invited_by_telegram_id,
          last_active_at = excluded.last_active_at`
      )
      .bind(
        claimantId,
        displayName,
        relationLabel,
        permissionLevel,
        ts,
        token,
        invite.family_id
      ),
  );

  try {
    await db.batch(atomicStatements);
  } catch {
    throw new FamilyServiceError(
      "invite_accept_failed",
      "تعذر قبول الدعوة بأمان. يرجى إعادة المحاولة.",
      409
    );
  }

  const acceptedMembership = await db
    .prepare(
      `SELECT 1 AS ok
       FROM family_parents fp
       INNER JOIN family_member_profiles fmp
         ON fmp.family_id = fp.family_id
        AND fmp.telegram_user_id = CAST(fp.telegram_user_id AS TEXT)
       INNER JOIN family_invites fi
         ON fi.invite_token = ?1
        AND fi.family_id = fp.family_id
       WHERE fp.family_id = ?2
         AND fp.telegram_user_id = ?3
         AND fi.used_by_telegram_id = ?4
         AND fi.used_at = ?5
       LIMIT 1`
    )
    .bind(token, invite.family_id, tgUser.id, claimantId, ts)
    .first<{ ok: number }>();

  if (!acceptedMembership) {
    throw new FamilyServiceError(
      "invite_used",
      "تم استخدام رابط الدعوة هذا مسبقاً أو انتهت صلاحيته.",
      409
    );
  }

  return {
    ok: true,
    familyId: targetFam.id,
    familyTitle: targetFam.title,
    ownerTelegramId: Number(targetFam.owner_telegram_id),
    displayName,
    relationLabel,
    permissionLevel,
  };
}

export async function updateFamilyMember(
  db: D1Database,
  familyId: string,
  actorTelegramId: number,
  input: {
    telegramUserId: string | number;
    permissionLevel?: string;
    relationLabel?: string;
  }
): Promise<FamilyMemberSummary> {
  await ensureFamilyGovernanceSchema(db);
  const actor = await getCurrentFamilyMember(db, familyId, actorTelegramId);
  if (!actor.isFamilyOwner) {
    throw new FamilyServiceError(
      "FORBIDDEN_PERMISSION",
      "هذه الصلاحية مخصصة لمدير العائلة فقط.",
      403
    );
  }

  const target = parseTelegramUserIdParam(input.telegramUserId);
  const existingRow = await db
    .prepare(
      `SELECT fp.telegram_user_id, fp.display_name, fp.role, f.owner_telegram_id,
              fmp.display_name AS profile_display_name, fmp.relation_label,
              fmp.permission_level, fmp.last_active_at
       FROM family_parents fp
       INNER JOIN families f ON f.id = fp.family_id
       LEFT JOIN family_member_profiles fmp
         ON fmp.family_id = fp.family_id
        AND fmp.telegram_user_id = CAST(fp.telegram_user_id AS TEXT)
       WHERE fp.family_id = ?1 AND fp.telegram_user_id = ?2
       LIMIT 1`
    )
    .bind(familyId, target.idNum)
    .first<{
      telegram_user_id: number;
      display_name: string;
      role: FamilyMemberRole;
      owner_telegram_id: number;
      profile_display_name: string | null;
      relation_label: string | null;
      permission_level: string | null;
      last_active_at: string | null;
    }>();

  if (!existingRow) {
    throw new FamilyServiceError(
      "not_found",
      "العضو غير موجود في هذه العائلة.",
      404
    );
  }

  if (
    existingRow.role === "OWNER" ||
    Number(existingRow.owner_telegram_id) === target.idNum
  ) {
    throw new FamilyServiceError(
      "FORBIDDEN_PERMISSION",
      "لا يمكن تعديل صلاحيات مدير العائلة.",
      403
    );
  }

  const nextPermission =
    input.permissionLevel !== undefined &&
    String(input.permissionLevel).trim() !== ""
      ? normalizeInvitablePermission(input.permissionLevel)
      : normalizeInvitablePermission(
          normalizeStoredPermission(existingRow.permission_level, "MONITOR") ===
            "OWNER"
            ? "MONITOR"
            : normalizeStoredPermission(existingRow.permission_level, "MONITOR")
        );

  const nextRelation =
    input.relationLabel !== undefined &&
    String(input.relationLabel).trim() !== ""
      ? sanitizeRelationLabel(input.relationLabel)
      : sanitizeRelationLabel(existingRow.relation_label);

  const displayName =
    (existingRow.profile_display_name || "").trim() ||
    (existingRow.display_name || "").trim() ||
    "ولي أمر";
  const ts = nowIso();

  await db
    .prepare(
      `INSERT INTO family_member_profiles (
        family_id, telegram_user_id, display_name, relation_label,
        permission_level, invited_by_telegram_id, last_active_at, created_at
      ) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?7)
      ON CONFLICT(family_id, telegram_user_id) DO UPDATE SET
        relation_label = excluded.relation_label,
        permission_level = excluded.permission_level`
    )
    .bind(
      familyId,
      target.idStr,
      displayName,
      nextRelation,
      nextPermission,
      String(actorTelegramId),
      ts
    )
    .run();

  return {
    telegramUserId: target.idStr,
    displayName,
    relationLabel: nextRelation,
    role: "CO_PARENT",
    permissionLevel: nextPermission,
    lastActiveAt: existingRow.last_active_at ?? null,
  };
}

export async function removeFamilyMember(
  db: D1Database,
  familyId: string,
  actorTelegramId: number,
  targetTelegramUserId: string | number
): Promise<{ ok: true; removedTelegramUserId: string }> {
  await ensureFamilyGovernanceSchema(db);
  const actor = await getCurrentFamilyMember(db, familyId, actorTelegramId);
  if (!actor.isFamilyOwner) {
    throw new FamilyServiceError(
      "FORBIDDEN_PERMISSION",
      "هذه الصلاحية مخصصة لمدير العائلة فقط.",
      403
    );
  }

  const target = parseTelegramUserIdParam(targetTelegramUserId);
  const existingRow = await db
    .prepare(
      `SELECT fp.role, f.owner_telegram_id
       FROM family_parents fp
       INNER JOIN families f ON f.id = fp.family_id
       WHERE fp.family_id = ?1 AND fp.telegram_user_id = ?2
       LIMIT 1`
    )
    .bind(familyId, target.idNum)
    .first<{ role: FamilyMemberRole; owner_telegram_id: number }>();

  if (!existingRow) {
    throw new FamilyServiceError(
      "not_found",
      "العضو غير موجود في هذه العائلة.",
      404
    );
  }

  if (
    existingRow.role === "OWNER" ||
    Number(existingRow.owner_telegram_id) === target.idNum
  ) {
    throw new FamilyServiceError(
      "FORBIDDEN_PERMISSION",
      "لا يمكن إزالة مدير العائلة.",
      403
    );
  }

  await db.batch([
    db
      .prepare(
        "DELETE FROM family_parents WHERE family_id = ?1 AND telegram_user_id = ?2"
      )
      .bind(familyId, target.idNum),
    db
      .prepare(
        "DELETE FROM family_member_profiles WHERE family_id = ?1 AND telegram_user_id = ?2"
      )
      .bind(familyId, target.idStr),
  ]);

  return { ok: true, removedTelegramUserId: target.idStr };
}

export async function updateOwnMemberProfile(
  db: D1Database,
  familyId: string,
  telegramUserId: number,
  input: { displayName?: string; relationLabel?: string }
): Promise<FamilyMemberProfile> {
  await ensureFamilyGovernanceSchema(db);
  const current = await getCurrentFamilyMember(db, familyId, telegramUserId);

  const nextDisplayName =
    input.displayName !== undefined && String(input.displayName).trim() !== ""
      ? String(input.displayName).trim().slice(0, 60)
      : current.displayName;
  const nextRelationLabel =
    input.relationLabel !== undefined &&
    String(input.relationLabel).trim() !== ""
      ? sanitizeRelationLabel(input.relationLabel)
      : current.relationLabel;
  const ts = nowIso();

  const statements: D1PreparedStatement[] = [
    db
      .prepare(
        `INSERT INTO family_member_profiles (
          family_id, telegram_user_id, display_name, relation_label,
          permission_level, invited_by_telegram_id, last_active_at, created_at
        ) VALUES (?1, ?2, ?3, ?4, ?5, NULL, ?6, ?6)
        ON CONFLICT(family_id, telegram_user_id) DO UPDATE SET
          display_name = excluded.display_name,
          relation_label = excluded.relation_label,
          last_active_at = excluded.last_active_at`
      )
      .bind(
        familyId,
        String(telegramUserId),
        nextDisplayName,
        nextRelationLabel,
        current.permissionLevel,
        ts
      ),
  ];

  if (input.displayName !== undefined && String(input.displayName).trim() !== "") {
    statements.push(
      db
        .prepare(
          "UPDATE family_parents SET display_name = ?1 WHERE family_id = ?2 AND telegram_user_id = ?3"
        )
        .bind(nextDisplayName, familyId, telegramUserId)
    );
  }

  await db.batch(statements);

  return {
    ...current,
    displayName: nextDisplayName,
    relationLabel: nextRelationLabel,
    lastActiveAt: ts,
  };
}
