import { Database } from "bun:sqlite";
import { createHmac } from "node:crypto";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, test } from "bun:test";
import worker from "../src/index";
import type { Env } from "../src/types";
import {
  checkAndRecordRateLimit,
  extractPairingCode6,
  generateChildId,
  generateDeviceToken43,
  generatePairingCode6,
  generateSettingsFileId,
  normalizeDigits,
  riyadhNow,
  sha256Hex,
  verifyTelegramInitData,
} from "../src/core/crypto";
import {
  FamilyServiceError,
  acceptFamilyInvite,
  addFamilyMediaItem,
  addCoParentToFamily,
  buildChildConfigPayload,
  confirmChildTaskToday,
  createChildProfile,
  createFamilyInvite,
  createFamilySharePack,
  deleteChildProfile,
  ensureFamilyForParent,
  ensureFamilyGovernanceSchema,
  getCurrentFamilyMember,
  getFamilyChild,
  getFamilySharePackByCode,
  handleKidRpcAction,
  importFamilySharePack,
  installStoreItem,
  linkKidDeviceByCode,
  listActiveFamilyInvites,
  listAllOfficialStoreItemsForOwner,
  listFamilyChildren,
  listFamilyMembers,
  listFamilySharePacks,
  listPendingShareSubmissions,
  listStoreAndFamilyLibraryForChild,
  reviewOfficialStoreSubmission,
  removeFamilyMember,
  sanitizeSafeUrl,
  sanitizeSharePayload,
  setChildItemPermission,
  submitSharePackForOfficialReview,
  toggleOfficialStorePublishForOwner,
  uninstallStoreItem,
  unlinkKidDevice,
  updateChildProfile,
  updateFamilyMember,
  updateOwnMemberProfile,
  upsertOfficialStoreItemForOwner,
} from "../src/core/family-service";
import { ensureOfficialStoreSeeded } from "../src/core/store-seed";
import {
  buildDirectDriveMediaUrl,
  parseGoogleDriveIdFromInput,
  syncFamilyDriveFolder,
} from "../src/drive/connector";
import {
  HADAIQ_DRIVE_FOLDER_NAMES,
  buildGoogleOAuthStartUrl,
  exchangeGoogleOAuthCode,
  getValidFamilyDriveAccessToken,
  isGoogleOAuthConfigured,
  provisionHadaiqDriveFolders,
  refreshGoogleAccessToken,
} from "../src/drive/oauth";

const SCHEMA_SQL = readFileSync(
  join(import.meta.dir, "..", "db", "schema.sql"),
  "utf8"
);
const MIGRATION_0002_SQL = readFileSync(
  join(import.meta.dir, "..", "db", "0002_store_packs_and_sharing.sql"),
  "utf8"
);
const MIGRATION_0003_SQL = readFileSync(
  join(import.meta.dir, "..", "db", "0003_oauth_and_owner_studio.sql"),
  "utf8"
);
const MIGRATION_0004_SQL = readFileSync(
  join(import.meta.dir, "..", "db", "0004_family_governance.sql"),
  "utf8"
);

const TEST_ENV = {
  OFFICIAL_STORE_VIDEOS_FOLDER_ID: "1OfficialHadaiqVideosFolderId0001",
};

/**
 * Lightweight Cloudflare D1Database adapter backed by in-memory `bun:sqlite`.
 */
function createInMemoryD1(initialSql = SCHEMA_SQL): { db: D1Database; raw: Database } {
  const sqlite = new Database(":memory:");
  sqlite.exec("PRAGMA foreign_keys = ON;");
  sqlite.exec(initialSql);

  function createPrepared(sql: string, boundValues: unknown[] = []): D1PreparedStatement {
    const normalizedBound = boundValues.map((v) =>
      v === undefined ? null : typeof v === "boolean" ? (v ? 1 : 0) : v
    ) as Array<string | number | bigint | Uint8Array | null>;

    const stmtObj: D1PreparedStatement = {
      bind(...values: unknown[]) {
        return createPrepared(sql, values);
      },
      async first<T = Record<string, unknown>>(colName?: string): Promise<T | null> {
        const stmt = sqlite.query(sql);
        const row = (stmt.get(...normalizedBound) as Record<string, unknown> | null) ?? null;
        if (!row) return null;
        if (colName !== undefined) {
          return ((row[colName] as unknown) ?? null) as T | null;
        }
        return row as T;
      },
      async run<T = Record<string, unknown>>(): Promise<D1Result<T>> {
        const stmt = sqlite.query(sql);
        const info = stmt.run(...normalizedBound);
        return {
          success: true,
          results: [],
          meta: {
            duration: 0,
            size_after: 0,
            rows_read: 0,
            rows_written: info.changes,
            last_row_id: Number(info.lastInsertRowid),
            changed_db: info.changes > 0,
            changes: info.changes,
          },
        };
      },
      async all<T = Record<string, unknown>>(): Promise<D1Result<T>> {
        const stmt = sqlite.query(sql);
        const rows = stmt.all(...normalizedBound) as T[];
        return {
          success: true,
          results: rows,
          meta: {
            duration: 0,
            size_after: 0,
            rows_read: rows.length,
            rows_written: 0,
            last_row_id: 0,
            changed_db: false,
            changes: 0,
          },
        };
      },
      async raw<T = unknown[]>(options?: { columnNames?: boolean }): Promise<T[]> {
        const stmt = sqlite.query(sql);
        const values = stmt.values(...normalizedBound) as unknown as T[];
        if (options?.columnNames) {
          return [stmt.columnNames as unknown as T, ...values];
        }
        return values;
      },
    } as D1PreparedStatement;

    return stmtObj;
  }

  const d1 = {
    prepare(query: string) {
      return createPrepared(query);
    },
    async batch<T = unknown>(statements: D1PreparedStatement[]): Promise<D1Result<T>[]> {
      const out: D1Result<T>[] = [];
      sqlite.exec("SAVEPOINT d1_batch;");
      try {
        for (const st of statements) {
          out.push(await st.run<T>());
        }
        sqlite.exec("RELEASE SAVEPOINT d1_batch;");
      } catch (err) {
        sqlite.exec("ROLLBACK TO SAVEPOINT d1_batch;");
        sqlite.exec("RELEASE SAVEPOINT d1_batch;");
        throw err;
      }
      return out;
    },
    async exec(query: string): Promise<D1ExecResult> {
      sqlite.exec(query);
      return { count: 1, duration: 0 };
    },
    async dump(): Promise<ArrayBuffer> {
      return new ArrayBuffer(0);
    },
  } as unknown as D1Database;

  return { db: d1, raw: sqlite };
}

function toEasternArabicDigits(asciiDigits: string): string {
  return asciiDigits.replace(/[0-9]/g, (d) =>
    String.fromCharCode(0x0660 + Number(d))
  );
}

describe("Hadaiq Backend Core, Multi-Family ACL & Android-Compatible Kid RPC", () => {
  test("1. Android Identity.java & Code.gs regex compliance + crypto & per-bucket rate limits", async () => {
    for (let i = 0; i < 25; i++) {
      const childId = generateChildId();
      expect(childId).toMatch(/^c[a-z0-9]{6}$/);
      expect(childId).toMatch(/^[A-Za-z0-9_-]{1,64}$/);

      const settingsFileId = generateSettingsFileId(childId);
      expect(settingsFileId.length).toBe(19);
      expect(settingsFileId).toMatch(/^cfg_[a-z0-9]{6}_[a-z0-9]{8}$/);
      expect(settingsFileId).toMatch(/^[A-Za-z0-9_-]{10,100}$/);
      expect(settingsFileId.includes(".")).toBe(false);
      expect(settingsFileId.includes("/")).toBe(false);

      const token = generateDeviceToken43();
      expect(token.length).toBe(43);
      expect(token).toMatch(/^[A-Za-z0-9_-]{43}$/);

      const code = generatePairingCode6();
      expect(code).toMatch(/^[1-9][0-9]{5}$/);
    }

    expect(normalizeDigits("٤٨٢٩١٦")).toBe("482916");
    expect(normalizeDigits("۴۸۲۹۱۶")).toBe("482916");

    // 22:30 UTC on Monday 2026-12-07 is 01:30 Tuesday 2026-12-08 in Asia/Riyadh (UTC+3)
    const riyadh = riyadhNow(new Date("2026-12-07T22:30:00.000Z"));
    expect(riyadh).toEqual({
      dateStr: "2026-12-08",
      weekday: "tue",
      hhmm: "01:30",
    });

    // Telegram WebApp initData HMAC verification
    const testBotToken = "123456789:TEST_ONLY_EPHEMERAL_KEY_FOR_HMAC_CHECK";
    const authDate = Math.floor(Date.now() / 1000);
    const userPayload = JSON.stringify({
      id: 778899,
      first_name: "عبدالرحمن",
      username: "parent_user",
    });
    const checkLines = `auth_date=${authDate}\nstart_param=garden\nuser=${userPayload}`;
    const enc = new TextEncoder();
    const secretKey = await crypto.subtle.importKey(
      "raw",
      await crypto.subtle.sign(
        "HMAC",
        await crypto.subtle.importKey(
          "raw",
          enc.encode("WebAppData"),
          { name: "HMAC", hash: "SHA-256" },
          false,
          ["sign"]
        ),
        enc.encode(testBotToken)
      ),
      { name: "HMAC", hash: "SHA-256" },
      false,
      ["sign"]
    );
    const sigBuf = await crypto.subtle.sign(
      "HMAC",
      secretKey,
      enc.encode(checkLines)
    );
    const sigHex = Array.from(new Uint8Array(sigBuf))
      .map((b) => b.toString(16).padStart(2, "0"))
      .join("");

    const qs = new URLSearchParams({
      auth_date: String(authDate),
      start_param: "garden",
      user: userPayload,
      hash: sigHex,
    }).toString();

    const verified = await verifyTelegramInitData(qs, testBotToken);
    expect(verified.ok).toBe(true);
    expect(verified.user?.id).toBe(778899);
    expect(verified.startParam).toBe("garden");

    const tampered = await verifyTelegramInitData(
      qs.replace("778899", "111111"),
      testBotToken
    );
    expect(tampered.ok).toBe(false);

    // Per-IP / Per-device rate limit bucket isolation (G11 global lockout fix)
    const { db } = createInMemoryD1();
    expect((await checkAndRecordRateLimit(db, "pin:ip1", 2, 300)).allowed).toBe(true);
    expect((await checkAndRecordRateLimit(db, "pin:ip1", 2, 300)).allowed).toBe(true);
    expect((await checkAndRecordRateLimit(db, "pin:ip1", 2, 300)).allowed).toBe(false);
    // Innocent second user on ip2 is completely unaffected!
    expect((await checkAndRecordRateLimit(db, "pin:ip2", 2, 300)).allowed).toBe(true);
  });

  test("2. Official Arabic store seeder is idempotent and populates 3 stories, 4 games, 3 video channels, and 3 task packs", async () => {
    const { db, raw } = createInMemoryD1();
    await ensureOfficialStoreSeeded(db, TEST_ENV);
    await ensureOfficialStoreSeeded(db, TEST_ENV);

    const rows = raw
      .query("SELECT id, item_kind, title, category, age_range, cover_url, builtin_slug, drive_folder_id, payload_json, is_official FROM store_catalog ORDER BY id ASC")
      .all() as Array<{
      id: string;
      item_kind: string;
      title: string;
      category: string;
      age_range: string;
      cover_url: string;
      builtin_slug: string | null;
      drive_folder_id: string | null;
      payload_json: string;
      is_official: number;
    }>;

    expect(rows.length).toBe(13);
    expect(rows.filter((r) => r.item_kind === "STORY").length).toBe(3);
    expect(rows.filter((r) => r.item_kind === "GAME").length).toBe(4);
    expect(rows.filter((r) => r.item_kind === "VIDEO_CHANNEL").length).toBe(3);
    expect(rows.filter((r) => r.item_kind === "TASK_PACK").length).toBe(3);
    expect(rows.every((r) => r.is_official === 1)).toBe(true);

    const azkarPack = rows.find((r) => r.id === "pack_tasks_azkar")!;
    expect(azkarPack.title).toBe("مجموعة الأذكار والعبادات اليومية");
    expect(azkarPack.category).toBe("قيم وعبادات");
    expect(azkarPack.age_range).toBe("4–16 سنة");
    const azkarTasks = JSON.parse(azkarPack.payload_json).tasks;
    expect(Array.isArray(azkarTasks)).toBe(true);
    expect(azkarTasks.length).toBeGreaterThanOrEqual(4);
    expect(azkarTasks[0]).toHaveProperty("id");
    expect(azkarTasks[0]).toHaveProperty("title");
    expect(azkarTasks[0]).toHaveProperty("icon");
    expect(azkarTasks[0]).toHaveProperty("days");

    const routinePack = rows.find((r) => r.id === "pack_tasks_routine")!;
    expect(routinePack.title).toBe("مجموعة التنظيم والاعتماد على النفس");
    expect(routinePack.category).toBe("مهارات حياتية");
    expect(routinePack.age_range).toBe("6–14 سنة");

    const knowledgePack = rows.find((r) => r.id === "pack_tasks_knowledge")!;
    expect(knowledgePack.title).toBe("مجموعة القراءة والتعلم الذاتي");
    expect(knowledgePack.category).toBe("علم ومعرفة");
    expect(knowledgePack.age_range).toBe("8–16 سنة");

    // Zero emojis across all TASK_PACK texts
    for (const pack of [azkarPack, routinePack, knowledgePack]) {
      expect(/[\u{1F300}-\u{1FAFF}]/u.test(pack.title + pack.payload_json)).toBe(false);
    }

    const seedStory = rows.find((r) => r.id === "story_seed_journey")!;
    expect(seedStory.title).toBe("رحلة البذرة");
    expect(seedStory.cover_url).toBe("/assets/stories/seed-journey/p6.png");
    const seedPages = JSON.parse(seedStory.payload_json).pages;
    expect(seedPages.length).toBe(6);
    expect(seedPages[0]).toEqual({
      img: "/assets/stories/seed-journey/p1.png",
      text: "بذرةٌ صغيرةٌ نامتْ في التراب.",
    });
    expect(seedPages[5].img).toBe("/assets/stories/seed-journey/p6.png");

    const natureChan = rows.find((r) => r.id === "chan_nature_wonders")!;
    expect(natureChan.drive_folder_id).toBe(TEST_ENV.OFFICIAL_STORE_VIDEOS_FOLDER_ID);
  });

  test("3. Multi-family isolation: Parent 1 cannot view, update, confirm, permission-edit, link, unlink, or delete Parent 2's child", async () => {
    const { db } = createInMemoryD1();

    const fam1 = await ensureFamilyForParent(db, TEST_ENV, {
      id: 10001,
      first_name: "أحمد",
    });
    const fam2 = await ensureFamilyForParent(db, TEST_ENV, {
      id: 20002,
      first_name: "خالد",
    });

    expect(fam1.isNew).toBe(true);
    expect(fam2.isNew).toBe(true);
    expect(fam1.familyId).not.toBe(fam2.familyId);

    const fam1Again = await ensureFamilyForParent(db, TEST_ENV, {
      id: 10001,
      first_name: "أحمد",
    });
    expect(fam1Again.isNew).toBe(false);
    expect(fam1Again.familyId).toBe(fam1.familyId);

    const fam1Children = await listFamilyChildren(db, fam1.familyId);
    const fam2Children = await listFamilyChildren(db, fam2.familyId);
    expect(fam1Children.length).toBe(1);
    expect(fam2Children.length).toBe(1);

    const child2 = fam2Children[0];
    expect(child2.name).toBe("الطفل 1");
    expect(child2.tasks.map((t) => t.id)).toEqual(["bed", "pray", "book", "tidy"]);

    // Cross-family read/update/confirm/permission/delete must all reject!
    await expect(
      getFamilyChild(db, fam1.familyId, child2.id)
    ).rejects.toBeInstanceOf(FamilyServiceError);

    await expect(
      updateChildProfile(db, fam1.familyId, child2.id, { name: "اختراق" })
    ).rejects.toBeInstanceOf(FamilyServiceError);

    await expect(
      confirmChildTaskToday(db, fam1.familyId, child2.id, "bed", true)
    ).rejects.toBeInstanceOf(FamilyServiceError);

    await expect(
      setChildItemPermission(
        db,
        fam1.familyId,
        child2.id,
        "STORE",
        "game_memory_orchard",
        false
      )
    ).rejects.toBeInstanceOf(FamilyServiceError);

    await expect(
      listStoreAndFamilyLibraryForChild(db, fam1.familyId, child2.id)
    ).rejects.toBeInstanceOf(FamilyServiceError);

    await expect(
      deleteChildProfile(db, fam1.familyId, child2.id)
    ).rejects.toBeInstanceOf(FamilyServiceError);

    // Pair a device to Parent 2's child, then ensure Parent 1 cannot hijack or unlink it!
    const pairStart = await handleKidRpcAction(db, {
      action: "pair_start",
      device: "ab12cd34ef56ab12cd34ef56ab12cd34",
    });
    expect(pairStart.ok).toBe(true);
    if (!pairStart.ok || !("code" in pairStart)) throw new Error("pair_start failed");

    await expect(
      linkKidDeviceByCode(db, fam1.familyId, child2.id, pairStart.code)
    ).rejects.toBeInstanceOf(FamilyServiceError);

    await linkKidDeviceByCode(db, fam2.familyId, child2.id, pairStart.code);

    await expect(
      unlinkKidDevice(
        db,
        fam1.familyId,
        child2.id,
        "ab12cd34ef56ab12cd34ef56ab12cd34"
      )
    ).rejects.toBeInstanceOf(FamilyServiceError);

    // Verify Parent 2's child remained 100% intact
    const intactChild2 = await getFamilyChild(db, fam2.familyId, child2.id);
    expect(intactChild2.name).toBe("الطفل 1");
    expect(intactChild2.paired).toBe(true);
  });

  test("4. Full pair_start -> linkKidDeviceByCode (Eastern Arabic digits ٤٨٢٩١٦) -> one-time pair_poll -> 2nd pair_poll refused as 'used'", async () => {
    const { db, raw } = createInMemoryD1();
    const fam = await ensureFamilyForParent(db, TEST_ENV, {
      id: 30003,
      first_name: "سعد",
    });
    const [child] = await listFamilyChildren(db, fam.familyId);
    const deviceId = "f0e1d2c3b4a5968778695a4b3c2d1e0f";

    const startRes = await handleKidRpcAction(db, {
      action: "pair_start",
      device: deviceId,
    });
    expect(startRes.ok).toBe(true);
    if (!startRes.ok || !("code" in startRes)) throw new Error("expected code");
    expect(startRes.expires_in).toBe(600);

    // Also force code to exact 482916 so we explicitly test linking via Eastern Arabic "٤٨٢٩١٦"
    raw
      .query("UPDATE pairing_codes SET code = '482916' WHERE code = ?1")
      .run(startRes.code);

    // Poll while still WAITING
    const waitingPoll = await handleKidRpcAction(db, {
      action: "pair_poll",
      device: deviceId,
      code: "482916",
    });
    expect(waitingPoll).toMatchObject({
      ok: true,
      status: "waiting",
      pending: true,
    });

    // Parent links using Eastern Arabic digits "٤٨٢٩١٦"
    const linkRes = await linkKidDeviceByCode(
      db,
      fam.familyId,
      child.id,
      toEasternArabicDigits("482916") // "٤٨٢٩١٦"
    );
    expect(toEasternArabicDigits("482916")).toBe("٤٨٢٩١٦");
    expect(linkRes.ok).toBe(true);
    expect(linkRes.deviceId).toBe(deviceId);

    // 1st pair_poll delivers credentials and wipes one_time_token
    const firstPoll = await handleKidRpcAction(db, {
      action: "pair_poll",
      device: deviceId,
      code: "482916",
    });
    expect(firstPoll.ok).toBe(true);
    if (!firstPoll.ok || !("status" in firstPoll) || firstPoll.status !== "linked") {
      throw new Error("expected linked response");
    }

    expect(firstPoll.child_id).toBe(child.id);
    expect(firstPoll.child_id).toMatch(/^c[a-z0-9]{6}$/);
    expect(firstPoll.token).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(firstPoll.settings_file_id).toMatch(/^cfg_[a-z0-9]{6}_[a-z0-9]{8}$/);

    // Verify ZERO plaintext token stored at rest in kid_devices OR pairing_codes!
    const storedCode = raw
      .query("SELECT status, one_time_token FROM pairing_codes WHERE code = '482916'")
      .get() as { status: string; one_time_token: string | null };
    expect(storedCode.status).toBe("DELIVERED");
    expect(storedCode.one_time_token).toBeNull();

    const storedDevice = raw
      .query("SELECT token_sha256 FROM kid_devices WHERE device_id = ?1")
      .get(deviceId) as { token_sha256: string };
    expect(storedDevice.token_sha256).toBe(await sha256Hex(firstPoll.token));
    expect(storedDevice.token_sha256).not.toBe(firstPoll.token);

    // 2nd pair_poll MUST be refused as 'used'!
    const secondPoll = await handleKidRpcAction(db, {
      action: "pair_poll",
      device: deviceId,
      code: "482916",
    });
    expect(secondPoll).toEqual({
      ok: false,
      error: "used",
      message: "تم استخدام الرمز مسبقاً",
    });
  });

  test("5. Two-layer tab & item locking: disabling game_memory_orchard or places.games for Sister 1 does not affect Sister 2", async () => {
    const { db } = createInMemoryD1();
    const fam = await ensureFamilyForParent(db, TEST_ENV, {
      id: 40004,
      first_name: "أم سارة",
    });

    const [sister1] = await listFamilyChildren(db, fam.familyId);
    await updateChildProfile(db, fam.familyId, sister1.id, { name: "سارة" });
    const sister2 = await createChildProfile(db, fam.familyId, {
      name: "مريم",
      color: "#46D3B4",
    });

    // Add a family video so watch tab filtering is also verified
    const famVideo = await addFamilyMediaItem(db, fam.familyId, {
      newChannelTitle: "تلاوات وطبيعة",
      itemKind: "VIDEO",
      title: "أمواج البحر الهادئة",
      sourceMode: "GOOGLE_DRIVE",
      driveFileId: "1DriveVideoFileIdForTest00001",
      durationSec: 240,
      enableForAllChildren: true,
    });

    // Initially both sisters see all 4 starter games, 3 starter stories, and 1 family video
    const s1Initial = await buildChildConfigPayload(
      db,
      sister1.id,
      "https://hadaiq.example.com"
    );
    const s2Initial = await buildChildConfigPayload(
      db,
      sister2.id,
      "https://hadaiq.example.com"
    );
    expect(s1Initial.catalog?.games.map((g) => g.id)).toContain("game_memory_orchard");
    expect(s2Initial.catalog?.games.map((g) => g.id)).toContain("game_memory_orchard");
    expect(s1Initial.catalog?.videos.map((v) => v.id)).toEqual([famVideo.itemId]);

    // Layer 2: Disable ONLY `game_memory_orchard` for Sister 1
    await setChildItemPermission(
      db,
      fam.familyId,
      sister1.id,
      "STORE",
      "game_memory_orchard",
      false
    );

    const s1AfterItemLock = await buildChildConfigPayload(
      db,
      sister1.id,
      "https://hadaiq.example.com"
    );
    const s2AfterItemLock = await buildChildConfigPayload(
      db,
      sister2.id,
      "https://hadaiq.example.com"
    );
    expect(s1AfterItemLock.catalog?.games.map((g) => g.id)).not.toContain(
      "game_memory_orchard"
    );
    expect(s1AfterItemLock.catalog?.games.length).toBe(3);
    expect(s2AfterItemLock.catalog?.games.map((g) => g.id)).toContain(
      "game_memory_orchard"
    );
    expect(s2AfterItemLock.catalog?.games.length).toBe(4);

    // Layer 1: Disable `places.games = false` (and `places.watch = false`) for Sister 1
    await updateChildProfile(db, fam.familyId, sister1.id, {
      places: { games: false, watch: false },
    });

    const s1AfterTabLock = await buildChildConfigPayload(
      db,
      sister1.id,
      "https://hadaiq.example.com"
    );
    const s2AfterTabLock = await buildChildConfigPayload(
      db,
      sister2.id,
      "https://hadaiq.example.com"
    );

    expect(s1AfterTabLock.catalog?.games).toEqual([]);
    expect(s1AfterTabLock.catalog?.videos).toEqual([]);
    expect(s1AfterTabLock.catalog?.stories.length).toBe(3);

    // Sister 2 still enjoys all 4 games, 3 stories, and 1 video!
    expect(s2AfterTabLock.catalog?.games.length).toBe(4);
    expect(s2AfterTabLock.catalog?.videos.length).toBe(1);
    expect(s2AfterTabLock.catalog?.stories.length).toBe(3);
  });

  test("6. Offline events batch idempotency, parent Telegram notification trigger, child_config sync, and device unlink revocation", async () => {
    const { db } = createInMemoryD1();
    const fam = await ensureFamilyForParent(db, TEST_ENV, {
      id: 50005,
      first_name: "أبو عمر",
    });
    const [child] = await listFamilyChildren(db, fam.familyId);
    const deviceId = "11223344556677889900aabbccddeeff";

    const start = await handleKidRpcAction(db, {
      action: "pair_start",
      device: deviceId,
    });
    if (!start.ok || !("code" in start)) throw new Error("pair_start failed");
    await linkKidDeviceByCode(db, fam.familyId, child.id, start.code);
    const poll = await handleKidRpcAction(db, {
      action: "pair_poll",
      device: deviceId,
      code: start.code,
    });
    if (!poll.ok || !("status" in poll) || poll.status !== "linked") {
      throw new Error("pair_poll failed");
    }
    const token = poll.token;

    const nowMs = Date.now();
    const batchPayload = {
      action: "events",
      token,
      events: [
        { id: "ev_done_bed_01", type: "done", task: "bed", t: nowMs },
        { id: "ev_watch_sea_01", type: "watched", item: "vid_sea", sec: 300, t: nowMs },
      ],
    };

    // 1st submission: accepted = 2, notifyParents triggered once for `bed`
    const firstSync = await handleKidRpcAction(db, batchPayload);
    expect(firstSync.ok).toBe(true);
    if (!firstSync.ok || !("accepted" in firstSync)) throw new Error("events failed");
    expect(firstSync.accepted).toBe(2);
    expect(firstSync.duplicate).toBe(0);
    expect(firstSync.rejected).toEqual([]);
    expect(firstSync.notifyParents).toEqual([
      {
        familyId: fam.familyId,
        parentTelegramIds: [50005],
        childId: child.id,
        childName: child.name,
        taskId: "bed",
        taskTitle: "ترتيب السرير",
      },
    ]);

    // 2nd duplicate offline retry: duplicate = 2, notifyParents = [] (zero duplicate notifications!)
    const retrySync = await handleKidRpcAction(db, batchPayload);
    expect(retrySync.ok).toBe(true);
    if (!retrySync.ok || !("accepted" in retrySync)) throw new Error("retry failed");
    expect(retrySync.accepted).toBe(0);
    expect(retrySync.duplicate).toBe(2);
    expect(retrySync.notifyParents).toEqual([]);

    // Parent confirms `bed` task today
    const confirmRes = await confirmChildTaskToday(
      db,
      fam.familyId,
      child.id,
      "bed",
      true
    );
    expect(confirmRes.confirmed).toEqual(["bed"]);

    // Kid fetches child_config
    const cfgRes = await handleKidRpcAction(
      db,
      { action: "child_config", token },
      "https://hadaiq.workers.dev"
    );
    expect(cfgRes.ok).toBe(true);
    if (!cfgRes.ok || !("config" in cfgRes)) throw new Error("child_config failed");
    expect(cfgRes.config.paired).toBe(true);
    expect(cfgRes.config.devices).toEqual([deviceId]);
    expect(cfgRes.today_completed_tasks).toEqual(["bed"]);
    expect(cfgRes.today_watched_sec).toBe(300);

    // Parent unlinks device -> token immediately revoked ('unpaired') and paired becomes false
    const unlinkRes = await unlinkKidDevice(
      db,
      fam.familyId,
      child.id,
      deviceId
    );
    expect(unlinkRes.paired).toBe(false);
    expect(unlinkRes.remainingDevices).toBe(0);

    const afterUnlinkCfg = await handleKidRpcAction(db, {
      action: "child_config",
      token,
    });
    expect(afterUnlinkCfg.ok).toBe(false);
    if (!afterUnlinkCfg.ok) {
      expect(afterUnlinkCfg.error).toBe("unpaired");
    }

    const afterUnlinkEvents = await handleKidRpcAction(db, batchPayload);
    expect(afterUnlinkEvents.ok).toBe(false);
    if (!afterUnlinkEvents.ok) {
      expect(afterUnlinkEvents.error).toBe("unpaired");
    }
  });

  test("7. Google Drive URL parser, direct media URL builder, and graceful Drive folder sync", async () => {
    expect(
      parseGoogleDriveIdFromInput(
        "https://drive.google.com/drive/folders/1AbCdEfGhIjKlMnOpQrStUvWxYz12345?usp=sharing"
      )
    ).toEqual({
      id: "1AbCdEfGhIjKlMnOpQrStUvWxYz12345",
      kindHint: "FOLDER",
    });

    expect(
      parseGoogleDriveIdFromInput(
        "https://drive.google.com/file/d/1FileIdAbCdEfGhIjKlMnOpQrStUv00/view"
      )
    ).toEqual({
      id: "1FileIdAbCdEfGhIjKlMnOpQrStUv00",
      kindHint: "FILE",
    });

    expect(
      parseGoogleDriveIdFromInput("1BareDriveFolderIdAbCdEfGhIjKlMn")
    ).toEqual({
      id: "1BareDriveFolderIdAbCdEfGhIjKlMn",
      kindHint: "UNKNOWN",
    });

    expect(parseGoogleDriveIdFromInput("https://example.com/not-drive")).toBeNull();

    expect(
      buildDirectDriveMediaUrl("1FileIdAbCdEfGhIjKlMnOpQrStUv00", "https://hadaiq.app")
    ).toBe("https://hadaiq.app/drive/v3/files/1FileIdAbCdEfGhIjKlMnOpQrStUv00?alt=media");

    expect(
      buildDirectDriveMediaUrl("1FileIdAbCdEfGhIjKlMnOpQrStUv00", "")
    ).toBe("https://drive.google.com/uc?export=download&id=1FileIdAbCdEfGhIjKlMnOpQrStUv00");

    const { db } = createInMemoryD1();
    const fam = await ensureFamilyForParent(db, TEST_ENV, {
      id: 60006,
      first_name: "وليد",
    });

    // Graceful fallback without API key still saves folder ID on family record
    const syncNoKey = await syncFamilyDriveFolder(
      db,
      fam.familyId,
      "1BareDriveFolderIdAbCdEfGhIjKlMn",
      "VIDEOS"
    );
    expect(syncNoKey).toEqual({
      syncedChannels: 0,
      syncedItems: 0,
      folderSaved: true,
    });

    // Mock Google Drive v3 API response to verify automatic channel + item creation
    const origFetch = globalThis.fetch;
    globalThis.fetch = (async (input: RequestInfo | URL) => {
      const urlStr = String(input);
      if (urlStr.includes("1BareDriveFolderIdAbCdEfGhIjKlMn")) {
        return new Response(
          JSON.stringify({
            files: [
              {
                id: "1SubFolderSeaWonders0000001",
                name: "عالم البحار",
                mimeType: "application/vnd.google-apps.folder",
              },
            ],
          }),
          { status: 200, headers: { "Content-Type": "application/json" } }
        );
      }
      return new Response(
        JSON.stringify({
          files: [
            {
              id: "1DriveMp4CoralReef000000001",
              name: "الشعاب_المرجانية.mp4",
              mimeType: "video/mp4",
              size: "10485760",
            },
          ],
        }),
        { status: 200, headers: { "Content-Type": "application/json" } }
      );
    }) as typeof fetch;

    try {
      const syncWithMockKey = await syncFamilyDriveFolder(
        db,
        fam.familyId,
        "1BareDriveFolderIdAbCdEfGhIjKlMn",
        "VIDEOS",
        "mock_public_drive_api_key_for_unit_test"
      );
      expect(syncWithMockKey).toEqual({
        syncedChannels: 1,
        syncedItems: 1,
        folderSaved: true,
      });

      const [child] = await listFamilyChildren(db, fam.familyId);
      const cfg = await buildChildConfigPayload(db, child.id, "https://hadaiq.app");
      expect(cfg.catalog?.videos.length).toBe(1);
      expect(cfg.catalog?.videos[0]).toMatchObject({
        title: "الشعاب المرجانية",
        channelTitle: "عالم البحار",
        streamUrl:
          "https://hadaiq.app/drive/v3/files/1DriveMp4CoralReef000000001?alt=media",
      });
    } finally {
      globalThis.fetch = origFetch;
    }
  });

  test("8. Idempotent SQL migration 0002 & runtime migration preserve existing store_catalog rows and unlock TASK_PACK", async () => {
    const LEGACY_SCHEMA = SCHEMA_SQL.replace(
      "CHECK (item_kind IN ('GAME', 'STORY', 'VIDEO_CHANNEL', 'VIDEO', 'TASK_PACK'))",
      "CHECK (item_kind IN ('GAME', 'STORY', 'VIDEO_CHANNEL', 'VIDEO'))"
    ).replace(/-- 14\. FAMILY_SHARE_PACKS[\s\S]*$/m, "");

    const { db, raw } = createInMemoryD1(LEGACY_SCHEMA);
    raw
      .query(
        `INSERT INTO store_catalog (
          id, item_kind, title, subtitle, description, category, age_range,
          cover_url, payload_json, size_kb, is_official, is_published, created_at
        ) VALUES ('legacy_custom_story', 'STORY', 'قصة محفوظة', '', '', 'قصص', '٤–٩ سنوات', '/assets/art/stories.jpg', '{}', 20, 1, 1, '2026-12-01T00:00:00.000Z')`
      )
      .run();

    // Legacy CHECK constraint rejects TASK_PACK before migration
    expect(() =>
      raw
        .query(
          `INSERT INTO store_catalog (
            id, item_kind, title, cover_url, created_at
          ) VALUES ('bad_before_mig', 'TASK_PACK', 'تست', '/assets/art/garden.jpg', '2026-12-01T00:00:00.000Z')`
        )
        .run()
    ).toThrow();

    // Run 0002 migration SQL twice for idempotency
    raw.exec(MIGRATION_0002_SQL);
    raw.exec(MIGRATION_0002_SQL);

    await ensureOfficialStoreSeeded(db, TEST_ENV);

    const preserved = raw
      .query("SELECT id, title FROM store_catalog WHERE id = 'legacy_custom_story'")
      .get() as { id: string; title: string } | null;
    expect(preserved).toEqual({ id: "legacy_custom_story", title: "قصة محفوظة" });

    const total = raw.query("SELECT COUNT(*) AS cnt FROM store_catalog").get() as { cnt: number };
    expect(total.cnt).toBe(14);

    // Also verify runtime auto-migration helper handles unmigrated legacy D1 directly
    const legacyRuntime = createInMemoryD1(LEGACY_SCHEMA);
    legacyRuntime.raw
      .query(
        `INSERT INTO store_catalog (
          id, item_kind, title, cover_url, created_at
        ) VALUES ('legacy_runtime_row', 'GAME', 'لعبة سابقة', '/assets/art/drawing.jpg', '2026-12-01T00:00:00.000Z')`
      )
      .run();
    await ensureOfficialStoreSeeded(legacyRuntime.db, TEST_ENV);
    const runtimePreserved = legacyRuntime.raw
      .query("SELECT id FROM store_catalog WHERE id = 'legacy_runtime_row'")
      .get() as { id: string } | null;
    expect(runtimePreserved?.id).toBe("legacy_runtime_row");
    const shareTable = legacyRuntime.raw
      .query("SELECT name FROM sqlite_master WHERE type='table' AND name='family_share_packs'")
      .get() as { name: string } | null;
    expect(shareTable?.name).toBe("family_share_packs");
  });

  test("9. Store TASK_PACK install/uninstall to ALL children or single child is idempotent and preserves confirmed history", async () => {
    const { db } = createInMemoryD1();
    const fam = await ensureFamilyForParent(db, TEST_ENV, {
      id: 71001,
      first_name: "أبو زيد",
    });
    const [child1] = await listFamilyChildren(db, fam.familyId);
    const child2 = await createChildProfile(db, fam.familyId, { name: "زيد" });

    // Confirm starter task on child1 before installing TASK_PACK
    await confirmChildTaskToday(db, fam.familyId, child1.id, "bed", true);

    // Install official TASK_PACK to ALL children
    const installAll = await installStoreItem(db, fam.familyId, "pack_tasks_azkar", "ALL");
    expect(installAll.ok).toBe(true);
    expect(installAll.itemKind).toBe("TASK_PACK");
    expect(installAll.target).toBe("ALL");
    expect(installAll.affectedChildIds).toEqual([child1.id, child2.id]);
    expect(installAll.addedTaskCount).toBe(10); // 5 tasks * 2 children

    const c1After = await getFamilyChild(db, fam.familyId, child1.id);
    const c2After = await getFamilyChild(db, fam.familyId, child2.id);
    expect(c1After.tasks.length).toBe(9); // 4 starter + 5 azkar
    expect(c2After.tasks.length).toBe(9);
    expect(c1After.todayConfirmedTasks).toContain("bed");

    // Re-install same pack on child1 -> idempotent (0 duplicates)
    const reinstallOne = await installStoreItem(db, fam.familyId, "pack_tasks_azkar", child1.id);
    expect(reinstallOne.addedTaskCount).toBe(0);
    expect((await getFamilyChild(db, fam.familyId, child1.id)).tasks.length).toBe(9);

    // Confirm a task from the pack, then uninstall ONLY for child1 -> permission disabled, confirmed history kept
    await confirmChildTaskToday(db, fam.familyId, child1.id, "azkar_salah", true);
    await uninstallStoreItem(db, fam.familyId, "pack_tasks_azkar", child1.id);

    const libC1 = await listStoreAndFamilyLibraryForChild(db, fam.familyId, child1.id);
    const libC2 = await listStoreAndFamilyLibraryForChild(db, fam.familyId, child2.id);
    expect(libC1.storeItems.find((i) => i.id === "pack_tasks_azkar")?.enabled).toBe(false);
    expect(libC2.storeItems.find((i) => i.id === "pack_tasks_azkar")?.enabled).toBe(true);

    const c1Final = await getFamilyChild(db, fam.familyId, child1.id);
    expect(c1Final.todayConfirmedTasks).toEqual(["bed", "azkar_salah"]);
  });

  test("10. Decentralized family_share_packs cross-family import (isOfficial: false) & strict PLATFORM_OWNER_TELEGRAM_ID review", async () => {
    const { db } = createInMemoryD1();
    const famA = await ensureFamilyForParent(db, TEST_ENV, {
      id: 72001,
      first_name: "أم سارة",
    });
    const famB = await ensureFamilyForParent(db, TEST_ENV, {
      id: 72002,
      first_name: "أبو خالد",
    });
    const [bChild1] = await listFamilyChildren(db, famB.familyId);
    const bChild2 = await createChildProfile(db, famB.familyId, { name: "خالد" });

    // Parent A creates TASK_PACK and VIDEO_CHANNEL share packs
    const taskShare = await createFamilySharePack(db, famA.familyId, "أم سارة", {
      packKind: "TASK_PACK",
      title: "باقة آداب الاستئذان",
      category: "آداب وسلوك",
      payload: {
        tasks: [
          {
            id: "adab_knock",
            title: "الاستئذان قبل دخول الغرف",
            icon: "help",
            days: ["sat", "sun", "mon", "tue", "wed", "thu", "fri"],
          },
        ],
      },
    });
    expect(taskShare.shareCode).toMatch(/^HDQ-[A-Z0-9]{8}$/);
    expect(taskShare.isOfficial).toBe(false);
    expect(taskShare.sharedBy).toBe("أم سارة");
    expect(taskShare.reviewStatus).toBe("PRIVATE");

    const chanShare = await createFamilySharePack(db, famA.familyId, "أم سارة", {
      packKind: "VIDEO_CHANNEL",
      title: "قناة الحرف اليدوية الهادئة",
      category: "فنون ومهارات",
      payload: {
        coverUrl: "/assets/art/drawing.jpg",
        videos: [
          {
            id: "craft_v1",
            title: "صنع فانوس ورقي",
            driveFileId: "1ShareChannelDriveVideo0001",
            durationSec: 180,
          },
        ],
      },
    });

    // Preview by code always marks isOfficial: false, sharedBy, and omits creatorFamilyId
    const preview = await getFamilySharePackByCode(db, taskShare.shareCode.toLowerCase());
    expect(preview.id).toBe(taskShare.id);
    expect(preview.isOfficial).toBe(false);
    expect(preview.sharedBy).toBe("أم سارة");
    expect("creatorFamilyId" in preview).toBe(false);

    // Parent B imports TASK_PACK ONLY for bChild1
    const importedTaskRes = await importFamilySharePack(
      db,
      famB.familyId,
      taskShare.shareCode,
      bChild1.id
    );
    expect(importedTaskRes.isOfficial).toBe(false);
    expect(importedTaskRes.sharedBy).toBe("أم سارة");
    expect(importedTaskRes.addedTaskCount).toBe(1);
    expect((await getFamilyChild(db, famB.familyId, bChild1.id)).tasks.some((t) => t.id === "adab_knock")).toBe(true);
    expect((await getFamilyChild(db, famB.familyId, bChild2.id)).tasks.some((t) => t.id === "adab_knock")).toBe(false);

    // Parent B imports VIDEO_CHANNEL for bChild1 ONLY -> bChild2 must NOT see it!
    const importedChanRes = await importFamilySharePack(
      db,
      famB.familyId,
      chanShare.shareCode,
      bChild1.id
    );
    expect(importedChanRes.isOfficial).toBe(false);
    expect(importedChanRes.sharedBy).toBe("أم سارة");
    expect(importedChanRes.createdChannelId).toBeTruthy();
    expect(importedChanRes.createdItemIds.length).toBe(1);

    const b1Lib = await listStoreAndFamilyLibraryForChild(db, famB.familyId, bChild1.id);
    const b2Lib = await listStoreAndFamilyLibraryForChild(db, famB.familyId, bChild2.id);
    const b1Imported = b1Lib.familyItems.find((i) => i.id === importedChanRes.createdItemIds[0]);
    const b2Imported = b2Lib.familyItems.find((i) => i.id === importedChanRes.createdItemIds[0]);
    expect(b1Imported?.enabled).toBe(true);
    expect(b1Imported?.isOfficial).toBe(false);
    expect(b1Imported?.sharedBy).toBe("أم سارة");
    expect(b2Imported?.enabled).toBe(false);

    // Cross-family review submission rejected
    await expect(
      submitSharePackForOfficialReview(db, famB.familyId, taskShare.id)
    ).rejects.toBeInstanceOf(FamilyServiceError);

    // Creator submits for official store review
    const submitted = await submitSharePackForOfficialReview(db, famA.familyId, taskShare.id);
    expect(submitted.reviewStatus).toBe("PENDING_STORE");

    const ownerEnv = {
      DB: db,
      PLATFORM_OWNER_TELEGRAM_ID: "5538711083",
    };

    // Non-owner (Parent A, Parent B, or blank) strictly blocked from reviewing
    await expect(
      reviewOfficialStoreSubmission(72001, ownerEnv, taskShare.id, true)
    ).rejects.toMatchObject({ code: "OWNER_ONLY", status: 403 });
    await expect(
      reviewOfficialStoreSubmission(72002, ownerEnv, taskShare.id, true)
    ).rejects.toMatchObject({ code: "OWNER_ONLY", status: 403 });
    await expect(
      reviewOfficialStoreSubmission("", ownerEnv, taskShare.id, true)
    ).rejects.toMatchObject({ code: "OWNER_ONLY", status: 403 });

    const pendingForOwner = await listPendingShareSubmissions("5538711083", ownerEnv);
    expect(pendingForOwner.map((p) => p.id)).toEqual([taskShare.id]);

    // Platform owner approves taskShare -> promoted to official store_catalog
    const approved = await reviewOfficialStoreSubmission(5538711083, ownerEnv, taskShare.id, true);
    expect(approved).toMatchObject({
      ok: true,
      shareId: taskShare.id,
      reviewStatus: "APPROVED",
      approved: true,
    });
    expect(approved.storeItemId).toBeTruthy();

    const famAShares = await listFamilySharePacks(db, famA.familyId);
    expect(famAShares.find((s) => s.id === taskShare.id)?.reviewStatus).toBe("APPROVED");

    // Any family can now install the approved community TASK_PACK from official store
    const installPromoted = await installStoreItem(db, famB.familyId, approved.storeItemId!, bChild2.id);
    expect(installPromoted.addedTaskCount).toBe(1);
    expect((await getFamilyChild(db, famB.familyId, bChild2.id)).tasks.some((t) => t.id === "adab_knock")).toBe(true);

    // Platform owner rejects chanShare
    await submitSharePackForOfficialReview(db, famA.familyId, chanShare.id);
    const rejected = await reviewOfficialStoreSubmission("5538711083", ownerEnv, chanShare.id, false);
    expect(rejected).toEqual({
      ok: true,
      shareId: chanShare.id,
      reviewStatus: "REJECTED",
      approved: false,
      storeItemId: null,
    });
  });

  test("11. Worker HTTP routes: /api/public/app-info, /api/parent/store/install, /api/parent/shares, and /api/admin/shares/review", async () => {
    const { db } = createInMemoryD1();
    const botToken = "999111222:SYNTHETIC_HADAIQ_BACKEND_HTTP_TEST";
    const signInit = (userId: number, firstName: string) => {
      const authDate = Math.floor(Date.now() / 1000);
      const user = JSON.stringify({ id: userId, first_name: firstName });
      const secret = createHmac("sha256", "WebAppData").update(botToken).digest();
      const hash = createHmac("sha256", secret)
        .update(`auth_date=${authDate}\nuser=${user}`)
        .digest("hex");
      return `auth_date=${authDate}&user=${encodeURIComponent(user)}&hash=${hash}`;
    };

    const makeWorkerEnv = (githubRepo = ""): Env => ({
      DB: db,
      AI: { async run() { return { response: "{}" }; } } as any,
      ASSETS: { async fetch() { return new Response("Not Found", { status: 404 }); } } as any,
      BOT_USERNAME: "hadaiq_home_bot",
      PLATFORM_OWNER_TELEGRAM_ID: "5538711083",
      OFFICIAL_STORE_VIDEOS_FOLDER_ID: TEST_ENV.OFFICIAL_STORE_VIDEOS_FOLDER_ID,
      OFFICIAL_STORE_INDEX_FOLDER_ID: "1IdxFolder0001",
      TELEGRAM_BOT_TOKEN: botToken,
      TELEGRAM_WEBHOOK_SECRET: "wh_secret_123",
      GITHUB_REPO: githubRepo,
    });

    const callApi = async (
      path: string,
      method = "GET",
      body?: unknown,
      initData?: string,
      envOverride?: Env
    ) => {
      const res = await worker.fetch(
        new Request(`https://hadaiq.example${path}`, {
          method,
          headers: {
            ...(body !== undefined ? { "Content-Type": "application/json" } : {}),
            ...(initData ? { "X-Telegram-Init-Data": initData } : {}),
          },
          ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
        }),
        envOverride ?? makeWorkerEnv("abdulrahman/hadaiq"),
        { waitUntil() {}, passThroughOnException() {} } as any
      );
      return { status: res.status, data: (await res.json()) as any };
    };

    // Public app-info (empty vs configured GITHUB_REPO)
    const emptyInfo = await callApi("/api/public/app-info", "GET", undefined, undefined, makeWorkerEnv(""));
    expect(emptyInfo.status).toBe(200);
    expect(emptyInfo.data).toMatchObject({
      ok: true,
      apkUrl: "",
      githubRepo: "",
      botUsername: "hadaiq_home_bot",
    });

    const configuredInfo = await callApi("/api/public/app-info");
    expect(configuredInfo.status).toBe(200);
    expect(configuredInfo.data).toMatchObject({
      ok: true,
      apkUrl: "https://github.com/abdulrahman/hadaiq/releases/latest/download/hadaiq-kid.apk",
      githubRepo: "abdulrahman/hadaiq",
      botUsername: "hadaiq_home_bot",
    });

    const ownerInit = signInit(5538711083, "عبدالرحمن");
    const otherInit = signInit(888111222, "سالم");

    // Bootstrap other parent + create a 2nd child + install pack via /api/parent/store/install
    const bootOther = await callApi("/api/parent/bootstrap", "GET", undefined, otherInit);
    expect(bootOther.status).toBe(200);
    expect(bootOther.data.storeCatalog.length).toBe(13);

    await callApi("/api/parent/children", "POST", { name: "يوسف" }, otherInit);
    const installRes = await callApi(
      "/api/parent/store/install",
      "POST",
      { itemId: "pack_tasks_routine", target: "ALL", enabled: true },
      otherInit
    );
    expect(installRes.status).toBe(200);
    expect(installRes.data.affectedChildIds.length).toBe(2);
    expect(installRes.data.addedTaskCount).toBe(10);

    // Other parent creates a share pack & submits for official review
    const createdShare = await callApi(
      "/api/parent/shares",
      "POST",
      {
        packKind: "STORY",
        title: "حكاية النحلة العاملة",
        category: "طبيعة",
        payload: {
          coverUrl: "/assets/art/nature.jpg",
          pages: [{ img: "/assets/art/nature.jpg", text: "نحلةٌ نشيطةٌ تجمعُ الرحيق." }],
        },
      },
      otherInit
    );
    expect(createdShare.status).toBe(200);
    const shareId = createdShare.data.pack.id as string;
    const shareCode = createdShare.data.pack.shareCode as string;

    const submitRes = await callApi(
      "/api/parent/shares",
      "POST",
      { action: "submit_review", shareId },
      otherInit
    );
    expect(submitRes.status).toBe(200);
    expect(submitRes.data.pack.reviewStatus).toBe("PENDING_STORE");

    // Owner previews by ?code= and imports into own family
    const previewRes = await callApi(
      `/api/parent/shares?code=${encodeURIComponent(shareCode)}`,
      "GET",
      undefined,
      ownerInit
    );
    expect(previewRes.status).toBe(200);
    expect(previewRes.data.pack.isOfficial).toBe(false);
    expect(previewRes.data.pack.sharedBy).toBe("سالم");

    const importRes = await callApi(
      "/api/parent/shares/import",
      "POST",
      { shareCode, target: "ALL" },
      ownerInit
    );
    expect(importRes.status).toBe(200);
    expect(importRes.data.isOfficial).toBe(false);
    expect(importRes.data.sharedBy).toBe("سالم");

    // Non-owner cannot approve via /api/admin/shares/review
    const forbiddenReview = await callApi(
      "/api/admin/shares/review",
      "POST",
      { shareId, approve: true },
      otherInit
    );
    expect(forbiddenReview.status).toBe(403);
    expect(forbiddenReview.data.error).toBe("OWNER_ONLY");

    // Platform owner approves via /api/admin/shares/review
    const approvedReview = await callApi(
      "/api/admin/shares/review",
      "POST",
      { shareId, approve: true },
      ownerInit
    );
    expect(approvedReview.status).toBe(200);
    expect(approvedReview.data.reviewStatus).toBe("APPROVED");

    const bootAfter = await callApi("/api/parent/bootstrap", "GET", undefined, otherInit);
    expect(bootAfter.data.storeCatalog.some((s: any) => s.id === approvedReview.data.storeItemId && s.isOfficial === true)).toBe(true);
  });

  test("12. Security hardening: share URL XSS stripping, legacy DB payload sanitization, public preview omission, and 429 share enumeration rate limit", async () => {
    const { db, raw } = createInMemoryD1();
    const botToken = "999111222:SYNTHETIC_HADAIQ_SECURITY_TEST";
    const signInit = (userId: number, firstName: string) => {
      const authDate = Math.floor(Date.now() / 1000);
      const user = JSON.stringify({ id: userId, first_name: firstName });
      const secret = createHmac("sha256", "WebAppData").update(botToken).digest();
      const hash = createHmac("sha256", secret)
        .update(`auth_date=${authDate}\nuser=${user}`)
        .digest("hex");
      return `auth_date=${authDate}&user=${encodeURIComponent(user)}&hash=${hash}`;
    };

    // 1. Strict sanitizeSafeUrl checks
    expect(sanitizeSafeUrl("/assets/art/nature.jpg")).toBe("/assets/art/nature.jpg");
    expect(sanitizeSafeUrl("/assets/art/sea.jpg#visual-clip-sea")).toBe("/assets/art/sea.jpg#visual-clip-sea");
    expect(sanitizeSafeUrl("/drive/v3/files/1AbCdEfGhIjK?alt=media")).toBe("/drive/v3/files/1AbCdEfGhIjK?alt=media");
    expect(sanitizeSafeUrl("/api/media/family/fit_123?sig=abc")).toBe("/api/media/family/fit_123?sig=abc");
    expect(sanitizeSafeUrl("https://drive.google.com/file/d/1FileIdAbCdEfGhIjKlMnOpQr/preview")).toBe(
      "https://drive.google.com/file/d/1FileIdAbCdEfGhIjKlMnOpQr/preview"
    );

    const maliciousUrls = [
      "javascript:alert(1)",
      "  JavaScript:alert(document.cookie)",
      "java\tscript:alert(1)",
      "data:text/html,<script>alert(1)</script>",
      "vbscript:msgbox(1)",
      "file:///etc/passwd",
      "http://evil.example/video.mp4",
      "//evil.example/xss.js",
      "/\\evil.example",
      "/assets\\..\\secret",
      "/assets/art/nature.jpg\n",
      "https://user:pass@evil.example/game.html",
      "https://evil.example\\@good.example/game.html",
    ];
    for (const bad of maliciousUrls) {
      expect(sanitizeSafeUrl(bad)).toBeNull();
    }

    const famA = await ensureFamilyForParent(db, TEST_ENV, { id: 81001, first_name: "أم فيصل" });
    const famB = await ensureFamilyForParent(db, TEST_ENV, { id: 81002, first_name: "أبو زيد" });
    const [bChild] = await listFamilyChildren(db, famB.familyId);

    // 2. createFamilySharePack strips javascript:/data: URLs across GAME, STORY, VIDEO_CHANNEL
    const xssGame = await createFamilySharePack(db, famA.familyId, "أم فيصل", {
      packKind: "GAME",
      title: "لعبة ملوثة",
      payload: {
        coverUrl: "javascript:alert('cover')",
        htmlUrl: "javascript:alert('html')",
        gameUrl: "data:text/html,<script>alert('game')</script>",
      },
    });
    expect(xssGame.payload.coverUrl).toBe("/assets/art/nature.jpg");
    expect(xssGame.payload.htmlUrl).toBeUndefined();
    expect(xssGame.payload.gameUrl).toBeUndefined();

    const xssStory = await createFamilySharePack(db, famA.familyId, "أم فيصل", {
      packKind: "STORY",
      title: "قصة ملوثة",
      payload: {
        coverUrl: "data:image/svg+xml,<svg onload=alert(1)>",
        pdfUrl: "javascript:alert('pdf')",
        pages: [
          { img: "javascript:alert('p1')", text: "نص آمن" },
          { img: "/assets/art/stories.jpg", text: "صفحة ثانية" },
        ],
      },
    });
    expect(xssStory.payload.coverUrl).toBe("/assets/art/nature.jpg");
    expect(xssStory.payload.pdfUrl).toBeUndefined();
    expect(xssStory.payload.pages).toEqual([
      { img: "/assets/art/nature.jpg", text: "نص آمن" },
      { img: "/assets/art/stories.jpg", text: "صفحة ثانية" },
    ]);

    const xssChan = await createFamilySharePack(db, famA.familyId, "أم فيصل", {
      packKind: "VIDEO_CHANNEL",
      title: "قناة مختلطة",
      payload: {
        coverUrl: "http://insecure.example/c.jpg",
        streamUrl: "javascript:alert('top_stream')",
        videos: [
          {
            title: "مقطع ضار",
            coverUrl: "data:text/html,xss",
            streamUrl: "javascript:alert('vid')",
          },
          {
            title: "مقطع آمن",
            coverUrl: "/assets/art/sea.jpg",
            streamUrl: "https://drive.google.com/file/d/1ValidDriveVid00001/preview",
          },
        ],
      },
    });
    expect(xssChan.payload.coverUrl).toBe("/assets/art/nature.jpg");
    expect(xssChan.payload.streamUrl).toBeUndefined();
    expect((xssChan.payload.videos as any[])[0].coverUrl).toBe("/assets/art/nature.jpg");
    expect((xssChan.payload.videos as any[])[0].streamUrl).toBeUndefined();
    expect((xssChan.payload.videos as any[])[1].streamUrl).toBe(
      "https://drive.google.com/file/d/1ValidDriveVid00001/preview"
    );

    // 3. Legacy/poisoned raw row in family_share_packs is STILL sanitized by getFamilySharePackByCode, importFamilySharePack, reviewOfficialStoreSubmission, and buildChildConfigPayload
    raw
      .query(
        `INSERT INTO family_share_packs (
          id, share_code, creator_family_id, creator_name, pack_kind,
          title, category, payload_json, review_status, created_at
        ) VALUES (?1, ?2, ?3, ?4, 'GAME', ?5, 'ألعاب', ?6, 'PENDING_STORE', '2026-12-08T00:00:00.000Z')`
      )
      .run(
        "fsp_legacy_poison_1",
        "HDQ-9X4M",
        famA.familyId,
        "أم فيصل",
        "لعبة قديمة ملوثة",
        JSON.stringify({
          coverUrl: "javascript:alert(9)",
          htmlUrl: "javascript:alert(10)",
          gameUrl: "data:text/html,<script>1</script>",
          mode: "calm_matching",
        })
      );

    const legacyPreview = await getFamilySharePackByCode(db, "HDQ-9X4M");
    expect("creatorFamilyId" in legacyPreview).toBe(false);
    expect(legacyPreview.payload.coverUrl).toBe("/assets/art/nature.jpg");
    expect(legacyPreview.payload.htmlUrl).toBeUndefined();
    expect(legacyPreview.payload.gameUrl).toBeUndefined();

    const importedLegacy = await importFamilySharePack(db, famB.familyId, "HDQ-9X4M", bChild.id);
    expect(importedLegacy.createdItemIds.length).toBe(1);
    const bConfig = await buildChildConfigPayload(db, bChild.id, "https://hadaiq.example");
    const importedGame = bConfig.catalog?.games.find((g) => g.id === importedLegacy.createdItemIds[0]);
    expect(importedGame?.coverUrl).toBe("/assets/art/nature.jpg");
    expect(importedGame?.config?.htmlUrl).toBeUndefined();
    expect(importedGame?.config?.gameUrl).toBeUndefined();

    const approved = await reviewOfficialStoreSubmission(
      5538711083,
      { DB: db, PLATFORM_OWNER_TELEGRAM_ID: "5538711083" },
      "fsp_legacy_poison_1",
      true
    );
    const promotedRow = raw
      .query("SELECT cover_url, payload_json FROM store_catalog WHERE id = ?1")
      .get(approved.storeItemId!) as { cover_url: string; payload_json: string };
    expect(promotedRow.cover_url).toBe("/assets/art/nature.jpg");
    expect(promotedRow.payload_json).not.toContain("javascript:");
    expect(promotedRow.payload_json).not.toContain("data:text/html");

    // 4. Rate limiting (HTTP 429) on GET /api/parent/shares?code= & POST /api/parent/shares/import
    const workerEnv: Env = {
      DB: db,
      AI: { async run() { return { response: "{}" }; } } as any,
      ASSETS: { async fetch() { return new Response("Not Found", { status: 404 }); } } as any,
      BOT_USERNAME: "hadaiq_home_bot",
      PLATFORM_OWNER_TELEGRAM_ID: "5538711083",
      OFFICIAL_STORE_VIDEOS_FOLDER_ID: TEST_ENV.OFFICIAL_STORE_VIDEOS_FOLDER_ID,
      OFFICIAL_STORE_INDEX_FOLDER_ID: "1IdxFolder0001",
      TELEGRAM_BOT_TOKEN: botToken,
      TELEGRAM_WEBHOOK_SECRET: "wh_secret_123",
    };

    const callHttp = async (path: string, method = "GET", body?: unknown, initData?: string) => {
      const res = await worker.fetch(
        new Request(`https://hadaiq.example${path}`, {
          method,
          headers: {
            ...(body !== undefined ? { "Content-Type": "application/json" } : {}),
            ...(initData ? { "X-Telegram-Init-Data": initData } : {}),
          },
          ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
        }),
        workerEnv,
        { waitUntil() {}, passThroughOnException() {} } as any
      );
      return { status: res.status, data: (await res.json()) as any };
    };

    const attackerInit = signInit(91001, "مهاجم");
    const otherUserInit = signInit(91002, "مستخدم آخر");

    // 20 lookup attempts allowed (even if 404), 21st returns 429
    for (let i = 0; i < 20; i++) {
      const res = await callHttp(`/api/parent/shares?code=HDQ-0000000${i}`, "GET", undefined, attackerInit);
      expect(res.status).toBe(404);
    }
    const throttledLookup = await callHttp(`/api/parent/shares?code=${xssGame.shareCode}`, "GET", undefined, attackerInit);
    expect(throttledLookup.status).toBe(429);
    expect(throttledLookup.data.error).toBe("RATE_LIMITED");

    const throttledImport = await callHttp(
      "/api/parent/shares/import",
      "POST",
      { shareCode: xssGame.shareCode, target: "ALL" },
      attackerInit
    );
    expect(throttledImport.status).toBe(429);
    expect(throttledImport.data.error).toBe("RATE_LIMITED");

    // Other family bucket remains independent and succeeds without leaking creatorFamilyId
    const otherPreview = await callHttp(
      `/api/parent/shares?code=${encodeURIComponent(xssGame.shareCode)}`,
      "GET",
      undefined,
      otherUserInit
    );
    expect(otherPreview.status).toBe(200);
    expect(otherPreview.data.pack.creatorFamilyId).toBeUndefined();
    expect("creatorFamilyId" in otherPreview.data.pack).toBe(false);
  });

  test("13. Google Drive OAuth 2.0 status, unconfigured fallback, single-use oauth_states, auto-folder provisioning, refresh & disconnect", async () => {
    // Verify idempotent migration 0003 on legacy schema without OAuth tables
    const LEGACY_PRE_0003 = SCHEMA_SQL.replace(/-- 15\. FAMILY_DRIVE_AUTH[\s\S]*$/m, "");
    const migDb = createInMemoryD1(LEGACY_PRE_0003);
    migDb.raw.exec(MIGRATION_0003_SQL);
    migDb.raw.exec(MIGRATION_0003_SQL);
    const oauthTables = migDb.raw
      .query(
        "SELECT name FROM sqlite_master WHERE type='table' AND name IN ('family_drive_auth', 'oauth_states') ORDER BY name ASC"
      )
      .all() as Array<{ name: string }>;
    expect(oauthTables.map((t) => t.name)).toEqual(["family_drive_auth", "oauth_states"]);

    expect(isGoogleOAuthConfigured({})).toBe(false);
    expect(isGoogleOAuthConfigured({ GOOGLE_OAUTH_CLIENT_ID: "id-only" })).toBe(false);
    expect(
      isGoogleOAuthConfigured({
        GOOGLE_OAUTH_CLIENT_ID: "  ",
        GOOGLE_OAUTH_CLIENT_SECRET: "sec",
      })
    ).toBe(false);
    expect(
      isGoogleOAuthConfigured({
        GOOGLE_OAUTH_CLIENT_ID: "cid_123",
        GOOGLE_OAUTH_CLIENT_SECRET: "csec_456",
      })
    ).toBe(true);

    const startUrlDirect = new URL(
      buildGoogleOAuthStartUrl(
        { GOOGLE_OAUTH_CLIENT_ID: "cid_123", GOOGLE_OAUTH_CLIENT_SECRET: "csec_456" },
        "https://hadaiq.example/api/drive/oauth/callback",
        "state_abc"
      )
    );
    expect(startUrlDirect.origin + startUrlDirect.pathname).toBe(
      "https://accounts.google.com/o/oauth2/v2/auth"
    );
    expect(startUrlDirect.searchParams.get("scope")).toBe(
      "https://www.googleapis.com/auth/drive.file"
    );
    expect(startUrlDirect.searchParams.get("access_type")).toBe("offline");
    expect(startUrlDirect.searchParams.get("prompt")).toBe("consent");
    expect(startUrlDirect.searchParams.get("state")).toBe("state_abc");

    const { db, raw } = createInMemoryD1();
    const botToken = "999111222:SYNTHETIC_HADAIQ_OAUTH_TEST";
    const signInit = (userId: number, firstName: string) => {
      const authDate = Math.floor(Date.now() / 1000);
      const user = JSON.stringify({ id: userId, first_name: firstName });
      const secret = createHmac("sha256", "WebAppData").update(botToken).digest();
      const hash = createHmac("sha256", secret)
        .update(`auth_date=${authDate}\nuser=${user}`)
        .digest("hex");
      return `auth_date=${authDate}&user=${encodeURIComponent(user)}&hash=${hash}`;
    };

    const makeEnv = (configured: boolean): Env => ({
      DB: db,
      AI: { async run() { return { response: "{}" }; } } as any,
      ASSETS: { async fetch() { return new Response("Not Found", { status: 404 }); } } as any,
      BOT_USERNAME: "hadaiq_home_bot",
      PLATFORM_OWNER_TELEGRAM_ID: "5538711083",
      OFFICIAL_STORE_VIDEOS_FOLDER_ID: TEST_ENV.OFFICIAL_STORE_VIDEOS_FOLDER_ID,
      OFFICIAL_STORE_INDEX_FOLDER_ID: "1IdxFolder0001",
      TELEGRAM_BOT_TOKEN: botToken,
      TELEGRAM_WEBHOOK_SECRET: "wh_secret_123",
      ...(configured
        ? {
            GOOGLE_OAUTH_CLIENT_ID: "google_client_id_test",
            GOOGLE_OAUTH_CLIENT_SECRET: "google_client_secret_test",
          }
        : {}),
    });

    const parentInit = signInit(31001, "أبو معاذ");

    const callHttp = async (
      path: string,
      method = "GET",
      configured = true,
      initData?: string
    ): Promise<{ status: number; contentType: string; body: any }> => {
      const res = await worker.fetch(
        new Request(`https://hadaiq.example${path}`, {
          method,
          headers: {
            ...(initData ? { "X-Telegram-Init-Data": initData } : {}),
          },
        }),
        makeEnv(configured),
        { waitUntil() {}, passThroughOnException() {} } as any
      );
      const contentType = res.headers.get("content-type") || "";
      const body: any = contentType.includes("application/json")
        ? await res.json()
        : await res.text();
      return { status: res.status, contentType, body };
    };

    // 1. Unconfigured OAuth graceful handling & bootstrap driveOAuth exposure
    const bootUnconf = await callHttp("/api/parent/bootstrap", "GET", false, parentInit);
    expect(bootUnconf.status).toBe(200);
    expect(bootUnconf.body.driveOAuth).toEqual({
      configured: false,
      connected: false,
      googleEmail: null,
      folders: { root: null, videos: null, stories: null, games: null },
    });

    const statusUnconf = await callHttp("/api/parent/drive/oauth/status", "GET", false, parentInit);
    expect(statusUnconf.status).toBe(200);
    expect(statusUnconf.body).toEqual({
      ok: true,
      configured: false,
      connected: false,
      googleEmail: null,
      folders: { root: null, videos: null, stories: null, games: null },
    });

    const startUnconf = await callHttp("/api/parent/drive/oauth/start", "GET", false, parentInit);
    expect(startUnconf.status).toBe(200);
    expect(startUnconf.body.ok).toBe(false);
    expect(startUnconf.body.configured).toBe(false);
    expect(typeof startUnconf.body.message).toBe("string");

    // 2. Configured OAuth start mints 10-min single-use state in oauth_states
    const startConf = await callHttp("/api/parent/drive/oauth/start", "GET", true, parentInit);
    expect(startConf.status).toBe(200);
    expect(startConf.body.ok).toBe(true);
    const authUrl = new URL(startConf.body.authUrl);
    const stateToken = authUrl.searchParams.get("state")!;
    expect(stateToken.length).toBeGreaterThan(20);
    expect(authUrl.searchParams.get("scope")).toBe(
      "https://www.googleapis.com/auth/drive.file"
    );

    const stateRow = raw
      .query("SELECT state_token, family_id, expires_at, created_at FROM oauth_states WHERE state_token = ?1")
      .get(stateToken) as {
      state_token: string;
      family_id: string;
      expires_at: string;
      created_at: string;
    };
    expect(stateRow).toBeTruthy();
    const ttlMs = Date.parse(stateRow.expires_at) - Date.parse(stateRow.created_at);
    expect(ttlMs).toBeGreaterThanOrEqual(590_000);
    expect(ttlMs).toBeLessThanOrEqual(610_000);

    // 3. Mock Google token & Drive APIs for callback + auto-folder provisioning + refresh
    const createdFolders: Array<{ name: string; mimeType?: string; parents?: string[] }> = [];
    const folderIdByName: Record<string, string> = {
      [HADAIQ_DRIVE_FOLDER_NAMES.root]: "drv_root_hadaiq_01",
      [HADAIQ_DRIVE_FOLDER_NAMES.videos]: "drv_vid_hadaiq_02",
      [HADAIQ_DRIVE_FOLDER_NAMES.stories]: "drv_sto_hadaiq_03",
      [HADAIQ_DRIVE_FOLDER_NAMES.games]: "drv_gam_hadaiq_04",
    };
    let folderAlreadyProvisioned = false;
    let tokenExchangeCount = 0;

    const origFetch = globalThis.fetch;
    globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
      const urlStr = typeof input === "string" ? input : input instanceof URL ? input.toString() : input.url;

      if (urlStr === "https://oauth2.googleapis.com/token") {
        const form = new URLSearchParams(String(init?.body || ""));
        const grantType = form.get("grant_type");
        if (grantType === "authorization_code") {
          tokenExchangeCount++;
          return new Response(
            JSON.stringify({
              access_token: "ya29.hadaiq_initial_access",
              refresh_token: "1//hadaiq_refresh_token",
              expires_in: 3600,
              token_type: "Bearer",
              scope: "https://www.googleapis.com/auth/drive.file",
            }),
            { status: 200, headers: { "Content-Type": "application/json" } }
          );
        }
        if (grantType === "refresh_token") {
          return new Response(
            JSON.stringify({
              access_token: "ya29.hadaiq_refreshed_access",
              expires_in: 3600,
              token_type: "Bearer",
            }),
            { status: 200, headers: { "Content-Type": "application/json" } }
          );
        }
      }

      if (urlStr.startsWith("https://www.googleapis.com/drive/v3/about")) {
        return new Response(
          JSON.stringify({ user: { emailAddress: "family.drive@example.com" } }),
          { status: 200, headers: { "Content-Type": "application/json" } }
        );
      }

      if (urlStr.startsWith("https://www.googleapis.com/drive/v3/files")) {
        const method = (init?.method || "GET").toUpperCase();
        if (method === "GET") {
          const parsedUrl = new URL(urlStr);
          const q = parsedUrl.searchParams.get("q") || "";
          if (folderAlreadyProvisioned) {
            for (const [name, id] of Object.entries(folderIdByName)) {
              if (q.includes(`'${name}'`)) {
                return new Response(JSON.stringify({ files: [{ id, name }] }), {
                  status: 200,
                  headers: { "Content-Type": "application/json" },
                });
              }
            }
          }
          return new Response(JSON.stringify({ files: [] }), {
            status: 200,
            headers: { "Content-Type": "application/json" },
          });
        }

        if (method === "POST") {
          const reqBody = JSON.parse(String(init?.body || "{}")) as {
            name: string;
            mimeType?: string;
            parents?: string[];
          };
          createdFolders.push(reqBody);
          const id = folderIdByName[reqBody.name] || "drv_unknown";
          return new Response(JSON.stringify({ id, name: reqBody.name }), {
            status: 200,
            headers: { "Content-Type": "application/json" },
          });
        }
      }

      throw new Error(`Unexpected outbound fetch in OAuth test: ${urlStr}`);
    }) as typeof fetch;

    try {
      const cbRes = await callHttp(
        `/api/drive/oauth/callback?code=google_auth_code_1&state=${encodeURIComponent(stateToken)}`,
        "GET",
        true
      );
      expect(cbRes.status).toBe(200);
      expect(cbRes.contentType).toContain("text/html");
      expect(cbRes.body).toContain('dir="rtl"');
      expect(cbRes.body).toContain(
        "تم ربط حساب جوجل درايف وإنشاء مجلدات حدائق تلقائياً!"
      );
      expect(cbRes.body).toContain("family.drive@example.com");
      expect(tokenExchangeCount).toBe(1);

      expect(createdFolders).toEqual([
        { name: HADAIQ_DRIVE_FOLDER_NAMES.root, mimeType: "application/vnd.google-apps.folder" },
        { name: HADAIQ_DRIVE_FOLDER_NAMES.videos, mimeType: "application/vnd.google-apps.folder", parents: ["drv_root_hadaiq_01"] },
        { name: HADAIQ_DRIVE_FOLDER_NAMES.stories, mimeType: "application/vnd.google-apps.folder", parents: ["drv_root_hadaiq_01"] },
        { name: HADAIQ_DRIVE_FOLDER_NAMES.games, mimeType: "application/vnd.google-apps.folder", parents: ["drv_root_hadaiq_01"] },
      ]);

      // Verify oauth_states consumed & family_drive_auth + families updated
      const remainingState = raw
        .query("SELECT state_token FROM oauth_states WHERE state_token = ?1")
        .get(stateToken);
      expect(remainingState).toBeNull();

      const authRow = raw
        .query("SELECT google_email, access_token, refresh_token FROM family_drive_auth WHERE family_id = ?1")
        .get(stateRow.family_id) as {
        google_email: string;
        access_token: string;
        refresh_token: string;
      };
      expect(authRow).toEqual({
        google_email: "family.drive@example.com",
        access_token: "ya29.hadaiq_initial_access",
        refresh_token: "1//hadaiq_refresh_token",
      });

      const famRow = raw
        .query(
          "SELECT drive_root_folder_id, drive_videos_folder_id, drive_stories_folder_id, drive_games_folder_id FROM families WHERE id = ?1"
        )
        .get(stateRow.family_id) as Record<string, string>;
      expect(famRow).toEqual({
        drive_root_folder_id: "drv_root_hadaiq_01",
        drive_videos_folder_id: "drv_vid_hadaiq_02",
        drive_stories_folder_id: "drv_sto_hadaiq_03",
        drive_games_folder_id: "drv_gam_hadaiq_04",
      });

      // Single-use state replay MUST fail with 400 without re-exchanging token
      const replayRes = await callHttp(
        `/api/drive/oauth/callback?code=google_auth_code_1&state=${encodeURIComponent(stateToken)}`,
        "GET",
        true
      );
      expect(replayRes.status).toBe(400);
      expect(tokenExchangeCount).toBe(1);

      // Expired oauth_state MUST fail with 400 and be purged
      raw
        .query(
          "INSERT INTO oauth_states (state_token, family_id, expires_at, created_at) VALUES (?1, ?2, ?3, ?4)"
        )
        .run(
          "expired_state_tok_1",
          stateRow.family_id,
          "2020-01-01T00:00:00.000Z",
          "2020-01-01T00:00:00.000Z"
        );
      const expiredRes = await callHttp(
        "/api/drive/oauth/callback?code=google_auth_code_1&state=expired_state_tok_1",
        "GET",
        true
      );
      expect(expiredRes.status).toBe(400);
      expect(
        raw.query("SELECT state_token FROM oauth_states WHERE state_token = 'expired_state_tok_1'").get()
      ).toBeNull();

      // Bootstrap also reports connected driveOAuth state
      const bootConnected = await callHttp("/api/parent/bootstrap", "GET", true, parentInit);
      expect(bootConnected.status).toBe(200);
      expect(bootConnected.body.driveOAuth).toEqual({
        configured: true,
        connected: true,
        googleEmail: "family.drive@example.com",
        folders: {
          root: "drv_root_hadaiq_01",
          videos: "drv_vid_hadaiq_02",
          stories: "drv_sto_hadaiq_03",
          games: "drv_gam_hadaiq_04",
        },
      });

      // Status reflects connected state and folder IDs
      const connectedStatus = await callHttp("/api/parent/drive/oauth/status", "GET", true, parentInit);
      expect(connectedStatus.status).toBe(200);
      expect(connectedStatus.body).toEqual({
        ok: true,
        configured: true,
        connected: true,
        googleEmail: "family.drive@example.com",
        folders: {
          root: "drv_root_hadaiq_01",
          videos: "drv_vid_hadaiq_02",
          stories: "drv_sto_hadaiq_03",
          games: "drv_gam_hadaiq_04",
        },
      });

      // Re-running provisionHadaiqDriveFolders finds existing folders without recreating
      folderAlreadyProvisioned = true;
      const beforeCount = createdFolders.length;
      const existingFolders = await provisionHadaiqDriveFolders("ya29.hadaiq_initial_access");
      expect(createdFolders.length).toBe(beforeCount);
      expect(existingFolders.rootFolderId).toBe("drv_root_hadaiq_01");
      expect(existingFolders.gamesFolderId).toBe("drv_gam_hadaiq_04");

      // Token exchange & refresh helpers + expired DB token auto-refresh
      const directTokens = await exchangeGoogleOAuthCode(
        makeEnv(true),
        "code_xyz",
        "https://hadaiq.example/api/drive/oauth/callback"
      );
      expect(directTokens.accessToken).toBe("ya29.hadaiq_initial_access");

      const refreshedTokens = await refreshGoogleAccessToken(
        makeEnv(true),
        "1//hadaiq_refresh_token"
      );
      expect(refreshedTokens.accessToken).toBe("ya29.hadaiq_refreshed_access");

      raw
        .query("UPDATE family_drive_auth SET expires_at = '2020-01-01T00:00:00.000Z' WHERE family_id = ?1")
        .run(stateRow.family_id);
      const validAccess = await getValidFamilyDriveAccessToken(
        db,
        makeEnv(true),
        stateRow.family_id
      );
      expect(validAccess).toBe("ya29.hadaiq_refreshed_access");

      // Disconnect clears family_drive_auth
      const disconnectRes = await callHttp(
        "/api/parent/drive/oauth/disconnect",
        "POST",
        true,
        parentInit
      );
      expect(disconnectRes.status).toBe(200);
      expect(disconnectRes.body).toEqual({ ok: true, connected: false });

      const afterDisconnectStatus = await callHttp(
        "/api/parent/drive/oauth/status",
        "GET",
        true,
        parentInit
      );
      expect(afterDisconnectStatus.body.connected).toBe(false);
      expect(afterDisconnectStatus.body.googleEmail).toBeNull();
    } finally {
      globalThis.fetch = origFetch;
    }
  });

  test("14. Owner Content Studio: bootstrap isPlatformOwner, strict 403 for non-owner, PDF STORY / TASK_PACK / VIDEO upsert, URL XSS stripping & publish toggle", async () => {
    const { db, raw } = createInMemoryD1();
    const botToken = "999111222:SYNTHETIC_HADAIQ_OWNER_STUDIO_TEST";
    const signInit = (userId: number, firstName: string) => {
      const authDate = Math.floor(Date.now() / 1000);
      const user = JSON.stringify({ id: userId, first_name: firstName });
      const secret = createHmac("sha256", "WebAppData").update(botToken).digest();
      const hash = createHmac("sha256", secret)
        .update(`auth_date=${authDate}\nuser=${user}`)
        .digest("hex");
      return `auth_date=${authDate}&user=${encodeURIComponent(user)}&hash=${hash}`;
    };

    const makeEnv = (ownerId = "5538711083"): Env => ({
      DB: db,
      AI: { async run() { return { response: "{}" }; } } as any,
      ASSETS: { async fetch() { return new Response("Not Found", { status: 404 }); } } as any,
      BOT_USERNAME: "hadaiq_home_bot",
      PLATFORM_OWNER_TELEGRAM_ID: ownerId,
      OFFICIAL_STORE_VIDEOS_FOLDER_ID: TEST_ENV.OFFICIAL_STORE_VIDEOS_FOLDER_ID,
      OFFICIAL_STORE_INDEX_FOLDER_ID: "1IdxFolder0001",
      TELEGRAM_BOT_TOKEN: botToken,
      TELEGRAM_WEBHOOK_SECRET: "wh_secret_123",
    });

    const callHttp = async (
      path: string,
      method = "GET",
      body?: unknown,
      initData?: string,
      ownerId = "5538711083"
    ) => {
      const res = await worker.fetch(
        new Request(`https://hadaiq.example${path}`, {
          method,
          headers: {
            ...(body !== undefined ? { "Content-Type": "application/json" } : {}),
            ...(initData ? { "X-Telegram-Init-Data": initData } : {}),
          },
          ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
        }),
        makeEnv(ownerId),
        { waitUntil() {}, passThroughOnException() {} } as any
      );
      return { status: res.status, data: (await res.json()) as any };
    };

    const ownerInit = signInit(5538711083, "عبدالرحمن");
    const nonOwnerInit = signInit(990044, "زائر");

    // 1. Bootstrap reports isPlatformOwner strictly
    const bootOwner = await callHttp("/api/parent/bootstrap", "GET", undefined, ownerInit);
    expect(bootOwner.status).toBe(200);
    expect(bootOwner.data.isPlatformOwner).toBe(true);

    const bootNonOwner = await callHttp("/api/parent/bootstrap", "GET", undefined, nonOwnerInit);
    expect(bootNonOwner.status).toBe(200);
    expect(bootNonOwner.data.isPlatformOwner).toBe(false);
    const nonOwnerChildId = bootNonOwner.data.children[0].id as string;

    const bootNoConfiguredOwner = await callHttp(
      "/api/parent/bootstrap",
      "GET",
      undefined,
      ownerInit,
      ""
    );
    expect(bootNoConfiguredOwner.status).toBe(200);
    expect(bootNoConfiguredOwner.data.isPlatformOwner).toBe(false);

    // 2. Non-owner strictly receives 403 OWNER_ONLY across all admin store endpoints & service functions
    const nonOwnerList = await callHttp("/api/admin/store/items", "GET", undefined, nonOwnerInit);
    expect(nonOwnerList.status).toBe(403);
    expect(nonOwnerList.data.error).toBe("OWNER_ONLY");

    const nonOwnerUpsert = await callHttp(
      "/api/admin/store/upsert",
      "POST",
      { itemKind: "STORY", title: "محاولة اختراق" },
      nonOwnerInit
    );
    expect(nonOwnerUpsert.status).toBe(403);
    expect(nonOwnerUpsert.data.error).toBe("OWNER_ONLY");

    const nonOwnerToggle = await callHttp(
      "/api/admin/store/toggle",
      "POST",
      { itemId: "story_seed_journey", isPublished: false },
      nonOwnerInit
    );
    expect(nonOwnerToggle.status).toBe(403);
    expect(nonOwnerToggle.data.error).toBe("OWNER_ONLY");

    await expect(
      listAllOfficialStoreItemsForOwner(990044, {
        DB: db,
        PLATFORM_OWNER_TELEGRAM_ID: "5538711083",
      })
    ).rejects.toMatchObject({ code: "OWNER_ONLY", status: 403 });

    await expect(
      upsertOfficialStoreItemForOwner(
        5538711083,
        { DB: db, PLATFORM_OWNER_TELEGRAM_ID: "" },
        { itemKind: "VIDEO", title: "بدون مالك" }
      )
    ).rejects.toMatchObject({ code: "OWNER_ONLY", status: 403 });

    await expect(
      toggleOfficialStorePublishForOwner(
        990044,
        { DB: db, PLATFORM_OWNER_TELEGRAM_ID: "5538711083" },
        "story_seed_journey",
        false
      )
    ).rejects.toMatchObject({ code: "OWNER_ONLY", status: 403 });

    // 3. Owner creates and updates a PDF STORY (pdfUrl + coverUrl)
    const createdPdfStory = await callHttp(
      "/api/admin/store/upsert",
      "POST",
      {
        id: "story_pdf_prophets",
        itemKind: "STORY",
        title: "قصص الأنبياء المصوّرة",
        subtitle: "كتاب PDF عربي ميسّر",
        category: "سير وقيم",
        ageRange: "٧–١٣ سنة",
        coverUrl: "/assets/art/stories.jpg",
        pdfUrl: "https://cdn.hadaiq.example/books/prophets-v1.pdf",
      },
      ownerInit
    );
    expect(createdPdfStory.status).toBe(200);
    expect(createdPdfStory.data.ok).toBe(true);
    expect(createdPdfStory.data.created).toBe(true);
    expect(createdPdfStory.data.item).toMatchObject({
      id: "story_pdf_prophets",
      itemKind: "STORY",
      title: "قصص الأنبياء المصوّرة",
      coverUrl: "/assets/art/stories.jpg",
      isPublished: true,
    });
    expect(createdPdfStory.data.item.payload.pdfUrl).toBe(
      "https://cdn.hadaiq.example/books/prophets-v1.pdf"
    );

    // Owner updates the same PDF STORY
    const updatedPdfStory = await callHttp(
      "/api/admin/store/upsert",
      "POST",
      {
        id: "story_pdf_prophets",
        itemKind: "STORY",
        title: "قصص الأنبياء المصوّرة (الطبعة الثانية)",
        coverUrl: "https://cdn.hadaiq.example/covers/prophets-v2.jpg",
        pdfUrl: "https://cdn.hadaiq.example/books/prophets-v2.pdf",
      },
      ownerInit
    );
    expect(updatedPdfStory.status).toBe(200);
    expect(updatedPdfStory.data.created).toBe(false);
    expect(updatedPdfStory.data.item.title).toBe(
      "قصص الأنبياء المصوّرة (الطبعة الثانية)"
    );
    expect(updatedPdfStory.data.item.coverUrl).toBe(
      "https://cdn.hadaiq.example/covers/prophets-v2.jpg"
    );
    expect(updatedPdfStory.data.item.payload.pdfUrl).toBe(
      "https://cdn.hadaiq.example/books/prophets-v2.pdf"
    );

    // 4. Owner creates a TASK_PACK and parent can install it
    const createdTaskPack = await callHttp(
      "/api/admin/store/upsert",
      "POST",
      {
        id: "pack_studio_ramadan",
        itemKind: "TASK_PACK",
        title: "باقة المبادرات اليومية",
        category: "قيم وسلوك",
        tasks: [
          {
            id: "studio_smile",
            title: "إفشاء السلام والابتسامة في البيت",
            icon: "help",
            days: ["sat", "sun", "mon", "tue", "wed", "thu", "fri"],
          },
          {
            id: "studio_read10",
            title: "قراءة عشر صفحات من قصة هادئة",
            icon: "book",
            days: ["sat", "mon", "wed", "fri"],
          },
        ],
      },
      ownerInit
    );
    expect(createdTaskPack.status).toBe(200);
    expect(createdTaskPack.data.item.payload.tasks.length).toBe(2);

    const installPackRes = await callHttp(
      "/api/parent/store/install",
      "POST",
      { itemId: "pack_studio_ramadan", target: nonOwnerChildId, enabled: true },
      nonOwnerInit
    );
    expect(installPackRes.status).toBe(200);
    expect(installPackRes.data.addedTaskCount).toBe(2);

    // 5. Owner creates a VIDEO + verifies URL sanitization blocks javascript: & data: across all fields
    const createdVideo = await callHttp(
      "/api/admin/store/upsert",
      "POST",
      {
        id: "video_studio_ocean",
        itemKind: "VIDEO",
        title: "رحلة هادئة في أعماق البحر",
        coverUrl: "/assets/art/sea.jpg",
        streamUrl: "https://cdn.hadaiq.example/videos/ocean-calm.mp4",
        durationSec: 320,
      },
      ownerInit
    );
    expect(createdVideo.status).toBe(200);
    expect(createdVideo.data.item.payload.streamUrl).toBe(
      "https://cdn.hadaiq.example/videos/ocean-calm.mp4"
    );

    const xssSanitizedStory = await callHttp(
      "/api/admin/store/upsert",
      "POST",
      {
        id: "story_xss_probe",
        itemKind: "STORY",
        title: "فحص تعقيم الروابط",
        coverUrl: "javascript:alert(1)",
        pdfUrl: "data:text/html,<script>alert(1)</script>",
        streamUrl: "javascript:alert(2)",
        htmlUrl: "javascript:alert(3)",
        gameUrl: "data:text/html,xss",
        pages: [
          { img: "javascript:alert(4)", text: "صفحة ١" },
          { img: "data:image/svg+xml,<svg onload=alert(5)>", text: "صفحة ٢" },
        ],
      },
      ownerInit
    );
    expect(xssSanitizedStory.status).toBe(200);
    expect(xssSanitizedStory.data.item.coverUrl).toBe("/assets/art/stories.jpg");
    expect(xssSanitizedStory.data.item.payload.pdfUrl).toBeUndefined();
    expect(xssSanitizedStory.data.item.payload.streamUrl).toBeUndefined();
    expect(xssSanitizedStory.data.item.payload.htmlUrl).toBeUndefined();
    expect(xssSanitizedStory.data.item.payload.gameUrl).toBeUndefined();
    expect(xssSanitizedStory.data.item.payload.pages).toEqual([
      { img: "/assets/art/nature.jpg", text: "صفحة ١" },
      { img: "/assets/art/nature.jpg", text: "صفحة ٢" },
    ]);

    const rawSanitizedRow = raw
      .query("SELECT cover_url, payload_json FROM store_catalog WHERE id = 'story_xss_probe'")
      .get() as { cover_url: string; payload_json: string };
    expect(rawSanitizedRow.cover_url).toBe("/assets/art/stories.jpg");
    expect(rawSanitizedRow.payload_json).not.toContain("javascript:");
    expect(rawSanitizedRow.payload_json).not.toContain("data:text/html");
    expect(rawSanitizedRow.payload_json).not.toContain("data:image/svg+xml");

    // 6. Install story_pdf_prophets onto child and verify child catalog serves pdfUrl, then toggle unpublished
    await callHttp(
      "/api/parent/store/install",
      "POST",
      { itemId: "story_pdf_prophets", target: nonOwnerChildId, enabled: true },
      nonOwnerInit
    );
    const childCfgBeforeToggle = await buildChildConfigPayload(
      db,
      nonOwnerChildId,
      "https://hadaiq.example"
    );
    expect(
      childCfgBeforeToggle.catalog?.stories.find((s) => s.id === "story_pdf_prophets")
    ).toMatchObject({
      title: "قصص الأنبياء المصوّرة (الطبعة الثانية)",
      coverUrl: "https://cdn.hadaiq.example/covers/prophets-v2.jpg",
      pdfUrl: "https://cdn.hadaiq.example/books/prophets-v2.pdf",
    });

    // Unpublish both custom story_pdf_prophets and starter story_seed_journey
    const unpubCustom = await callHttp(
      "/api/admin/store/toggle",
      "POST",
      { itemId: "story_pdf_prophets", isPublished: false },
      ownerInit
    );
    expect(unpubCustom.status).toBe(200);
    expect(unpubCustom.data.isPublished).toBe(false);

    const unpubStarter = await callHttp(
      "/api/admin/store/toggle",
      "POST",
      { itemId: "story_seed_journey", isPublished: false },
      ownerInit
    );
    expect(unpubStarter.status).toBe(200);
    expect(unpubStarter.data.isPublished).toBe(false);

    // Parent bootstrap excludes unpublished items; Owner studio list STILL includes them with isPublished: false
    const bootHidden = await callHttp("/api/parent/bootstrap", "GET", undefined, nonOwnerInit);
    expect(
      bootHidden.data.storeCatalog.some((s: any) => s.id === "story_pdf_prophets")
    ).toBe(false);
    expect(
      bootHidden.data.storeCatalog.some((s: any) => s.id === "story_seed_journey")
    ).toBe(false);

    const ownerItemsAll = await callHttp("/api/admin/store/items", "GET", undefined, ownerInit);
    expect(ownerItemsAll.status).toBe(200);
    expect(
      ownerItemsAll.data.items.find((i: any) => i.id === "story_pdf_prophets")?.isPublished
    ).toBe(false);
    expect(
      ownerItemsAll.data.items.find((i: any) => i.id === "story_seed_journey")?.isPublished
    ).toBe(false);

    // Child config hides unpublished store item
    const childCfgAfterToggle = await buildChildConfigPayload(
      db,
      nonOwnerChildId,
      "https://hadaiq.example"
    );
    expect(
      childCfgAfterToggle.catalog?.stories.some((s) => s.id === "story_pdf_prophets")
    ).toBe(false);

    // Re-publish story_pdf_prophets -> visible again
    const repubRes = await callHttp(
      "/api/admin/store/toggle",
      "POST",
      { itemId: "story_pdf_prophets", isPublished: true },
      ownerInit
    );
    expect(repubRes.status).toBe(200);
    expect(repubRes.data.isPublished).toBe(true);
    const bootRestored = await callHttp("/api/parent/bootstrap", "GET", undefined, nonOwnerInit);
    expect(
      bootRestored.data.storeCatalog.some((s: any) => s.id === "story_pdf_prophets")
    ).toBe(true);

    // 7. Partial update preserves omitted fields, and sourceUrl/mediaUrl/launchUrl/url/thumbUrl are sanitized
    const partialTitleUpdate = await callHttp(
      "/api/admin/store/upsert",
      "POST",
      {
        id: "story_pdf_prophets",
        itemKind: "STORY",
        title: "قصص الأنبياء المصوّرة (الطبعة الثالثة)",
      },
      ownerInit
    );
    expect(partialTitleUpdate.status).toBe(200);
    expect(partialTitleUpdate.data.item.subtitle).toBe("كتاب PDF عربي ميسّر");
    expect(partialTitleUpdate.data.item.category).toBe("سير وقيم");
    expect(partialTitleUpdate.data.item.coverUrl).toBe(
      "https://cdn.hadaiq.example/covers/prophets-v2.jpg"
    );
    expect(partialTitleUpdate.data.item.payload.pdfUrl).toBe(
      "https://cdn.hadaiq.example/books/prophets-v2.pdf"
    );

    const studioExtraUrlSanitize = await callHttp(
      "/api/admin/store/upsert",
      "POST",
      {
        id: "game_xss_extra_urls",
        itemKind: "GAME",
        title: "لعبة اختبار الروابط الشاملة",
        coverUrl: "//evil.example/cover.png",
        sourceUrl: "javascript:alert('src')",
        mediaUrl: "data:text/html,<script>alert('media')</script>",
        launchUrl: "https://user:pass@evil.example/game.html",
        thumbUrl: "https://evil.example\\@good.example/t.jpg",
        url: "/assets/games/../../etc/passwd?ok=1",
      },
      ownerInit
    );
    expect(studioExtraUrlSanitize.status).toBe(200);
    expect(studioExtraUrlSanitize.data.item.coverUrl).toBe("/assets/art/drawing.jpg");
    expect(studioExtraUrlSanitize.data.item.payload.sourceUrl).toBeUndefined();
    expect(studioExtraUrlSanitize.data.item.payload.mediaUrl).toBeUndefined();
    expect(studioExtraUrlSanitize.data.item.payload.launchUrl).toBeUndefined();
    expect(studioExtraUrlSanitize.data.item.payload.thumbUrl).toBeUndefined();

    const safeGameLaunch = await callHttp(
      "/api/admin/store/upsert",
      "POST",
      {
        id: "game_safe_launch",
        itemKind: "GAME",
        title: "لعبة التهجئة الآمنة",
        launchUrl: "https://cdn.hadaiq.example/games/spelling/index.html",
      },
      ownerInit
    );
    expect(safeGameLaunch.status).toBe(200);
    await callHttp(
      "/api/parent/store/install",
      "POST",
      { itemId: "game_safe_launch", target: nonOwnerChildId, enabled: true },
      nonOwnerInit
    );
    const cfgWithLaunchGame = await buildChildConfigPayload(
      db,
      nonOwnerChildId,
      "https://hadaiq.example"
    );
    expect(
      cfgWithLaunchGame.catalog?.games.find((g) => g.id === "game_safe_launch")?.config?.gameUrl
    ).toBe("https://cdn.hadaiq.example/games/spelling/index.html");
  });

  test("15. Security hardening: OAuth callback HTML XSS escaping, cancelled-state invalidation, 500MB Drive Range streaming with OAuth refresh & Drive sync", async () => {
    const { db, raw } = createInMemoryD1();
    const botToken = "999111222:SYNTHETIC_HADAIQ_DRIVE_STREAM_TEST";
    const signInit = (userId: number, firstName: string) => {
      const authDate = Math.floor(Date.now() / 1000);
      const user = JSON.stringify({ id: userId, first_name: firstName });
      const secret = createHmac("sha256", "WebAppData").update(botToken).digest();
      const hash = createHmac("sha256", secret)
        .update(`auth_date=${authDate}\nuser=${user}`)
        .digest("hex");
      return `auth_date=${authDate}&user=${encodeURIComponent(user)}&hash=${hash}`;
    };

    const env: Env = {
      DB: db,
      AI: { async run() { return { response: "{}" }; } } as any,
      ASSETS: { async fetch() { return new Response("Not Found", { status: 404 }); } } as any,
      BOT_USERNAME: "hadaiq_home_bot",
      PLATFORM_OWNER_TELEGRAM_ID: "5538711083",
      OFFICIAL_STORE_VIDEOS_FOLDER_ID: TEST_ENV.OFFICIAL_STORE_VIDEOS_FOLDER_ID,
      OFFICIAL_STORE_INDEX_FOLDER_ID: "1IdxFolder0001",
      TELEGRAM_BOT_TOKEN: botToken,
      TELEGRAM_WEBHOOK_SECRET: "wh_secret_123",
      GOOGLE_OAUTH_CLIENT_ID: "google_cid_stream",
      GOOGLE_OAUTH_CLIENT_SECRET: "google_csec_stream",
    };

    const parentInit = signInit(44001, "أم أنس");
    const callWorker = async (
      path: string,
      method = "GET",
      headers: Record<string, string> = {},
      body?: unknown
    ) => {
      return worker.fetch(
        new Request(`https://hadaiq.example${path}`, {
          method,
          headers: {
            ...(body !== undefined ? { "Content-Type": "application/json" } : {}),
            ...headers,
          },
          ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
        }),
        env,
        { waitUntil() {}, passThroughOnException() {} } as any
      );
    };

    // 1. OAuth error query param XSS escaping + state invalidation
    const start1 = await (
      await callWorker("/api/parent/drive/oauth/start", "GET", {
        "X-Telegram-Init-Data": parentInit,
      })
    ).json() as any;
    const state1 = new URL(start1.authUrl).searchParams.get("state")!;
    const errCb = await callWorker(
      `/api/drive/oauth/callback?error=${encodeURIComponent('<svg onload="alert(1)">')}&state=${encodeURIComponent(state1)}`
    );
    expect(errCb.status).toBe(400);
    expect(errCb.headers.get("X-Content-Type-Options")).toBe("nosniff");
    expect(errCb.headers.get("Referrer-Policy")).toBe("no-referrer");
    expect(errCb.headers.get("Content-Security-Policy")).toContain("default-src 'none'");
    const errHtml = await errCb.text();
    expect(errHtml).not.toContain("<svg");
    expect(errHtml).toContain("&lt;svg onload=&quot;alert(1)&quot;&gt;");
    expect(
      raw.query("SELECT state_token FROM oauth_states WHERE state_token = ?1").get(state1)
    ).toBeNull();

    // 2. OAuth callback escapes malicious googleEmail & malicious token error messages
    const start2 = await (
      await callWorker("/api/parent/drive/oauth/start", "GET", {
        "X-Telegram-Init-Data": parentInit,
      })
    ).json() as any;
    const state2 = new URL(start2.authUrl).searchParams.get("state")!;

    const origFetch = globalThis.fetch;
    let simulateTokenErr = true;
    let currentAccessToken = "ya29.stream_token_v1";
    const recordedRangeHeaders: Array<{ url: string; auth: string | null; range: string | null }> = [];

    globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
      const urlStr = typeof input === "string" ? input : input instanceof URL ? input.toString() : input.url;
      const reqHeaders = new Headers(init?.headers);

      if (urlStr === "https://oauth2.googleapis.com/token") {
        const form = new URLSearchParams(String(init?.body || ""));
        if (form.get("grant_type") === "authorization_code") {
          if (simulateTokenErr) {
            return new Response(
              JSON.stringify({
                error: "invalid_grant",
                error_description: '<script>alert("xss_err")</script>',
              }),
              { status: 400, headers: { "Content-Type": "application/json" } }
            );
          }
          return new Response(
            JSON.stringify({
              access_token: currentAccessToken,
              refresh_token: "1//stream_refresh_tok",
              expires_in: 3600,
              token_type: "Bearer",
            }),
            { status: 200, headers: { "Content-Type": "application/json" } }
          );
        }
        if (form.get("grant_type") === "refresh_token") {
          currentAccessToken = "ya29.stream_token_refreshed_v2";
          return new Response(
            JSON.stringify({
              access_token: currentAccessToken,
              expires_in: 3600,
              token_type: "Bearer",
            }),
            { status: 200, headers: { "Content-Type": "application/json" } }
          );
        }
      }

      if (urlStr.startsWith("https://www.googleapis.com/drive/v3/about")) {
        return new Response(
          JSON.stringify({
            user: { emailAddress: '"><img src=x onerror=alert(1)>@evil.example' },
          }),
          { status: 200, headers: { "Content-Type": "application/json" } }
        );
      }

      if (urlStr.startsWith("https://www.googleapis.com/drive/v3/files") && !urlStr.includes("alt=media")) {
        const method = (init?.method || "GET").toUpperCase();
        if (method === "GET") {
          const parsedUrl = new URL(urlStr);
          const q = parsedUrl.searchParams.get("q") || "";
          if (q.includes("'drv_root_stream_01' in parents")) {
            return new Response(
              JSON.stringify({
                files: [
                  {
                    id: "1DriveLarge500MbVideoFile0001",
                    name: "وثائقي_الغابة_٥٠٠ميجا.mp4",
                    mimeType: "video/mp4",
                    size: "524288000",
                  },
                ],
              }),
              { status: 200, headers: { "Content-Type": "application/json" } }
            );
          }
          return new Response(JSON.stringify({ files: [] }), {
            status: 200,
            headers: { "Content-Type": "application/json" },
          });
        }
        if (method === "POST") {
          const reqBody = JSON.parse(String(init?.body || "{}")) as { name: string };
          const idByName: Record<string, string> = {
            [HADAIQ_DRIVE_FOLDER_NAMES.root]: "drv_root_stream_01",
            [HADAIQ_DRIVE_FOLDER_NAMES.videos]: "drv_vid_stream_02",
            [HADAIQ_DRIVE_FOLDER_NAMES.stories]: "drv_sto_stream_03",
            [HADAIQ_DRIVE_FOLDER_NAMES.games]: "drv_gam_stream_04",
          };
          return new Response(
            JSON.stringify({ id: idByName[reqBody.name] || "drv_x", name: reqBody.name }),
            { status: 200, headers: { "Content-Type": "application/json" } }
          );
        }
      }

      if (urlStr.startsWith("https://www.googleapis.com/drive/v3/files/1DriveLarge500MbVideoFile0001?alt=media")) {
        const auth = reqHeaders.get("Authorization");
        const range = reqHeaders.get("Range");
        recordedRangeHeaders.push({ url: urlStr, auth, range });

        if (auth !== `Bearer ${currentAccessToken}`) {
          return new Response("Unauthorized", { status: 401 });
        }

        const chunk = new Uint8Array([0x00, 0x00, 0x00, 0x18, 0x66, 0x74, 0x79, 0x70]);
        if (range === "bytes=0-7") {
          return new Response(chunk, {
            status: 206,
            headers: {
              "Content-Type": "video/mp4",
              "Content-Range": "bytes 0-7/524288000",
              "Content-Length": "8",
            },
          });
        }
        return new Response(chunk, {
          status: 200,
          headers: {
            "Content-Type": "video/mp4",
            "Content-Length": "524288000",
          },
        });
      }

      throw new Error(`Unexpected outbound fetch in Test 15: ${urlStr}`);
    }) as typeof fetch;

    try {
      // Malicious token error description is HTML-escaped
      const failCb = await callWorker(
        `/api/drive/oauth/callback?code=bad_code&state=${encodeURIComponent(state2)}`
      );
      expect(failCb.status).toBe(502);
      const failHtml = await failCb.text();
      expect(failHtml).not.toContain("<script>");
      expect(failHtml).toContain("&lt;script&gt;alert(&quot;xss_err&quot;)&lt;/script&gt;");

      // Succeed with malicious email -> HTML-escaped in response
      simulateTokenErr = false;
      const start3 = await (
        await callWorker("/api/parent/drive/oauth/start", "GET", {
          "X-Telegram-Init-Data": parentInit,
        })
      ).json() as any;
      const state3 = new URL(start3.authUrl).searchParams.get("state")!;
      const okCb = await callWorker(
        `/api/drive/oauth/callback?code=good_code&state=${encodeURIComponent(state3)}`
      );
      expect(okCb.status).toBe(200);
      const okHtml = await okCb.text();
      expect(okHtml).not.toContain("<img");
      expect(okHtml).toContain("&quot;&gt;&lt;img src=x onerror=alert(1)&gt;@evil.example");

      // 3. OAuth-connected drive-sync works WITHOUT GOOGLE_DRIVE_API_KEY & WITHOUT pasting URL
      const syncRes = await (
        await callWorker(
          "/api/parent/drive-sync",
          "POST",
          { "X-Telegram-Init-Data": parentInit },
          { role: "ROOT" }
        )
      ).json() as any;
      expect(syncRes.ok).toBe(true);
      expect(syncRes.importedCount).toBe(1);

      // 4. Expire stored token -> Drive Range streaming auto-refreshes OAuth token & streams 206 Partial Content
      raw
        .query("UPDATE family_drive_auth SET expires_at = '2020-01-01T00:00:00.000Z'")
        .run();

      const rangeRes = await callWorker(
        "/drive/v3/files/1DriveLarge500MbVideoFile0001?alt=media",
        "GET",
        { Range: "bytes=0-7" }
      );
      expect(rangeRes.status).toBe(206);
      expect(rangeRes.headers.get("Content-Range")).toBe("bytes 0-7/524288000");
      expect(rangeRes.headers.get("Accept-Ranges")).toBe("bytes");
      expect(rangeRes.headers.get("Content-Length")).toBe("8");
      const bytes = new Uint8Array(await rangeRes.arrayBuffer());
      expect(bytes.length).toBe(8);
      expect(recordedRangeHeaders.at(-1)?.auth).toBe("Bearer ya29.stream_token_refreshed_v2");
      expect(recordedRangeHeaders.at(-1)?.range).toBe("bytes=0-7");

      // HEAD request also supported cleanly for large media probing
      const headRes = await callWorker(
        "/drive/v3/files/1DriveLarge500MbVideoFile0001?alt=media",
        "HEAD"
      );
      expect(headRes.status).toBe(200);
      expect(headRes.headers.get("Content-Length")).toBe("524288000");
      expect(headRes.headers.get("Accept-Ranges")).toBe("bytes");
      expect((await headRes.arrayBuffer()).byteLength).toBe(0);

      // Unpublished store_catalog Drive file ID is blocked (403) on Drive proxy
      const ownerInit = signInit(5538711083, "عبدالرحمن");
      await callWorker(
        "/api/admin/store/upsert",
        "POST",
        { "X-Telegram-Init-Data": ownerInit },
        {
          id: "video_hidden_drive_probe",
          itemKind: "VIDEO",
          title: "فيديو مخفي",
          driveFileId: "1HiddenStoreDriveFileId0001",
          isPublished: false,
        }
      );
      const hiddenDriveRes = await callWorker(
        "/drive/v3/files/1HiddenStoreDriveFileId0001?alt=media"
      );
      expect(hiddenDriveRes.status).toBe(403);
    } finally {
      globalThis.fetch = origFetch;
    }
  });

  test("16. Family governance migration/runtime backfill is idempotent and invite consumption is atomic", async () => {
    const legacySchema = SCHEMA_SQL.replace(
      /-- 17\. FAMILY_MEMBER_PROFILES[\s\S]*$/m,
      ""
    );
    const migrated = createInMemoryD1(legacySchema);
    migrated.raw
      .query(
        `INSERT INTO families (id, title, owner_telegram_id, created_at, updated_at)
         VALUES ('fam_legacy_governance', 'عائلة قديمة', 76001, ?1, ?1)`
      )
      .run("2026-12-09T00:00:00.000Z");
    migrated.raw
      .query(
        `INSERT INTO family_parents (family_id, telegram_user_id, display_name, role, created_at)
         VALUES ('fam_legacy_governance', 76001, 'المدير', 'OWNER', ?1),
                ('fam_legacy_governance', 76002, 'عضو قديم', 'CO_PARENT', ?1)`
      )
      .run("2026-12-09T00:00:00.000Z");

    migrated.raw.exec(MIGRATION_0004_SQL);
    migrated.raw.exec(MIGRATION_0004_SQL);
    const migratedProfiles = migrated.raw
      .query(
        `SELECT telegram_user_id, permission_level
         FROM family_member_profiles
         ORDER BY telegram_user_id`
      )
      .all() as Array<{ telegram_user_id: string; permission_level: string }>;
    expect(migratedProfiles).toEqual([
      { telegram_user_id: "76001", permission_level: "OWNER" },
      { telegram_user_id: "76002", permission_level: "MONITOR" },
    ]);

    // A rerun repairs rows left by the earlier partial migration, which used
    // OWNER as an unsafe profile default and permitted OWNER invite grants.
    migrated.raw.exec("PRAGMA ignore_check_constraints = ON");
    migrated.raw
      .query(
        "UPDATE family_member_profiles SET permission_level = 'OWNER' WHERE telegram_user_id = '76002'"
      )
      .run();
    migrated.raw
      .query(
        `INSERT INTO family_invites (
           invite_token, family_id, invited_by_telegram_id, relation_label,
           permission_level, expires_at, used_by_telegram_id, used_at, created_at
         ) VALUES ('partial_owner_invite', 'fam_legacy_governance', '76001',
                   'قريب', 'OWNER', '2030-01-01T00:00:00.000Z', NULL, NULL,
                   '2026-12-09T00:00:00.000Z')`
      )
      .run();
    migrated.raw.exec("PRAGMA ignore_check_constraints = OFF");
    migrated.raw.exec(MIGRATION_0004_SQL);
    expect(
      migrated.raw
        .query(
          "SELECT permission_level FROM family_member_profiles WHERE telegram_user_id = '76002'"
        )
        .get()
    ).toEqual({ permission_level: "MONITOR" });
    expect(
      migrated.raw
        .query(
          "SELECT permission_level FROM family_invites WHERE invite_token = 'partial_owner_invite'"
        )
        .get()
    ).toEqual({ permission_level: "MONITOR" });
    expect(
      migrated.raw
        .query(
          "SELECT COUNT(*) AS cnt FROM sqlite_master WHERE type = 'table' AND name IN ('family_member_profiles', 'family_invites')"
        )
        .get()
    ).toEqual({ cnt: 2 });

    const runtime = createInMemoryD1(legacySchema);
    runtime.raw
      .query(
        `INSERT INTO families (id, title, owner_telegram_id, created_at, updated_at)
         VALUES ('fam_runtime_governance', 'عائلة تشغيلية', 76101, ?1, ?1)`
      )
      .run("2026-12-09T00:00:00.000Z");
    runtime.raw
      .query(
        `INSERT INTO family_parents (family_id, telegram_user_id, display_name, role, created_at)
         VALUES ('fam_runtime_governance', 76101, 'المدير', 'OWNER', ?1),
                ('fam_runtime_governance', 76102, 'عضو', 'CO_PARENT', ?1)`
      )
      .run("2026-12-09T00:00:00.000Z");
    await ensureFamilyGovernanceSchema(runtime.db);
    await ensureFamilyGovernanceSchema(runtime.db);
    expect(await listFamilyMembers(runtime.db, "fam_runtime_governance")).toMatchObject([
      { telegramUserId: "76101", permissionLevel: "OWNER" },
      { telegramUserId: "76102", permissionLevel: "MONITOR" },
    ]);

    const { db, raw } = createInMemoryD1();
    const owner = await ensureFamilyForParent(db, TEST_ENV, {
      id: 76201,
      first_name: "مدير العائلة",
    });
    const invite = await createFamilyInvite(
      db,
      { BOT_USERNAME: "hadaiq_home_bot" },
      owner.familyId,
      76201,
      { relationLabel: "قريب", permissionLevel: "FULL" }
    );
    expect(invite.inviteUrl).toBe(
      `https://t.me/hadaiq_home_bot?start=inv_${invite.inviteToken}`
    );
    const ttlMs = Date.parse(invite.expiresAt) - Date.now();
    expect(ttlMs).toBeGreaterThan(47 * 60 * 60 * 1000);
    expect(ttlMs).toBeLessThanOrEqual(48 * 60 * 60 * 1000 + 2_000);

    const concurrent = await Promise.allSettled([
      acceptFamilyInvite(db, TEST_ENV, invite.inviteToken, {
        id: 76202,
        first_name: "العضو الأول",
      }),
      acceptFamilyInvite(db, TEST_ENV, invite.inviteToken, {
        id: 76203,
        first_name: "العضو الثاني",
      }),
    ]);
    expect(concurrent.filter((result) => result.status === "fulfilled")).toHaveLength(1);
    expect(concurrent.filter((result) => result.status === "rejected")).toHaveLength(1);

    const inviteRow = raw
      .query(
        "SELECT used_by_telegram_id, used_at FROM family_invites WHERE invite_token = ?1"
      )
      .get(invite.inviteToken) as {
      used_by_telegram_id: string;
      used_at: string;
    };
    expect(["76202", "76203"]).toContain(inviteRow.used_by_telegram_id);
    expect(inviteRow.used_at).toBeTruthy();
    expect(await listActiveFamilyInvites(db, owner.familyId, "hadaiq_home_bot")).toEqual([]);

    const winningId = Number(inviteRow.used_by_telegram_id);
    const member = await getCurrentFamilyMember(db, owner.familyId, winningId);
    expect(member).toMatchObject({
      permissionLevel: "FULL",
      relationLabel: "قريب",
      isFamilyOwner: false,
    });
    const profile = await updateOwnMemberProfile(db, owner.familyId, winningId, {
      displayName: "اسم مخصص",
      relationLabel: "أم",
    });
    expect(profile).toMatchObject({ displayName: "اسم مخصص", relationLabel: "أم" });

    await updateFamilyMember(db, owner.familyId, 76201, {
      telegramUserId: winningId,
      permissionLevel: "CONTENT",
    });
    expect(
      (await getCurrentFamilyMember(db, owner.familyId, winningId)).permissionLevel
    ).toBe("CONTENT");
    await expect(
      updateFamilyMember(db, owner.familyId, 76201, {
        telegramUserId: 76201,
        permissionLevel: "MONITOR",
      })
    ).rejects.toMatchObject({ code: "FORBIDDEN_PERMISSION", status: 403 });
    await expect(
      removeFamilyMember(db, owner.familyId, 76201, 76201)
    ).rejects.toMatchObject({ code: "FORBIDDEN_PERMISSION", status: 403 });
  });

  test("17. Parent API enforces OWNER, FULL, CONTENT, and MONITOR mutation boundaries", async () => {
    const { db } = createInMemoryD1();
    const botToken = "999111222:SYNTHETIC_HADAIQ_GOVERNANCE_RBAC_TEST";
    const signInit = (userId: number, firstName: string) => {
      const authDate = Math.floor(Date.now() / 1000);
      const user = JSON.stringify({ id: userId, first_name: firstName });
      const secret = createHmac("sha256", "WebAppData").update(botToken).digest();
      const hash = createHmac("sha256", secret)
        .update(`auth_date=${authDate}\nuser=${user}`)
        .digest("hex");
      return `auth_date=${authDate}&user=${encodeURIComponent(user)}&hash=${hash}`;
    };
    const env: Env = {
      DB: db,
      AI: { async run() { return { response: "{}" }; } } as any,
      ASSETS: { async fetch() { return new Response("Not Found", { status: 404 }); } } as any,
      BOT_USERNAME: "hadaiq_home_bot",
      PLATFORM_OWNER_TELEGRAM_ID: "5538711083",
      OFFICIAL_STORE_VIDEOS_FOLDER_ID: TEST_ENV.OFFICIAL_STORE_VIDEOS_FOLDER_ID,
      OFFICIAL_STORE_INDEX_FOLDER_ID: "1IdxFolder0001",
      TELEGRAM_BOT_TOKEN: botToken,
      TELEGRAM_WEBHOOK_SECRET: "governance_webhook_secret",
    };
    const callApi = async (
      path: string,
      method: string,
      initData: string,
      body?: unknown
    ) => {
      const res = await worker.fetch(
        new Request(`https://hadaiq.example${path}`, {
          method,
          headers: {
            "X-Telegram-Init-Data": initData,
            ...(body !== undefined ? { "Content-Type": "application/json" } : {}),
          },
          ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
        }),
        env,
        { waitUntil() {}, passThroughOnException() {} } as any
      );
      return { status: res.status, data: (await res.json()) as any };
    };
    const ownerId = 77001;
    const memberId = 77002;
    const ownerInit = signInit(ownerId, "المدير");
    const memberInit = signInit(memberId, "العضو");

    const ownerBoot = await callApi("/api/parent/bootstrap", "GET", ownerInit);
    expect(ownerBoot.status).toBe(200);
    expect(ownerBoot.data.currentMember).toMatchObject({
      telegramUserId: String(ownerId),
      permissionLevel: "OWNER",
      isFamilyOwner: true,
    });
    expect(ownerBoot.data.installUrl).toBe("https://hadaiq.example/install");
    expect(ownerBoot.data.familyMembers).toHaveLength(1);
    expect(ownerBoot.data.activeInvites).toEqual([]);
    const familyId = ownerBoot.data.family.id as string;
    const childId = ownerBoot.data.children[0].id as string;

    const inviteRes = await callApi(
      "/api/parent/members/invite",
      "POST",
      ownerInit,
      { relationLabel: "خال", permissionLevel: "FULL" }
    );
    expect(inviteRes.status).toBe(200);
    expect(inviteRes.data.inviteUrl).toBe(
      `https://t.me/hadaiq_home_bot?start=inv_${inviteRes.data.inviteToken}`
    );
    await acceptFamilyInvite(db, TEST_ENV, inviteRes.data.inviteToken, {
      id: memberId,
      first_name: "العضو",
    });

    const fullBoot = await callApi("/api/parent/bootstrap", "GET", memberInit);
    expect(fullBoot.data.currentMember.permissionLevel).toBe("FULL");
    expect(fullBoot.data.family.id).toBe(familyId);
    expect(fullBoot.data.activeInvites).toEqual([]);

    const ownerOnlyRequests: Array<{
      path: string;
      method: string;
      body?: unknown;
    }> = [
      {
        path: "/api/parent/members/invite",
        method: "POST",
        body: { permissionLevel: "MONITOR" },
      },
      {
        path: "/api/parent/members/update",
        method: "POST",
        body: { telegramUserId: memberId, permissionLevel: "MONITOR" },
      },
      {
        path: "/api/parent/members/remove",
        method: "POST",
        body: { telegramUserId: memberId },
      },
      { path: "/api/parent/children", method: "POST", body: { name: "طفل" } },
      { path: `/api/parent/children/${childId}`, method: "DELETE" },
      {
        path: "/api/parent/pair",
        method: "POST",
        body: { childId, code: "123456" },
      },
      {
        path: "/api/parent/unlink",
        method: "POST",
        body: { childId, deviceId: "device_test" },
      },
      { path: "/api/parent/drive/oauth/start", method: "GET" },
      { path: "/api/parent/drive/oauth/disconnect", method: "POST" },
      {
        path: "/api/parent/drive-sync",
        method: "POST",
        body: { driveUrlOrId: "1AbCdEfGhIjKlMnOpQrStUv", role: "ROOT" },
      },
    ];
    for (const request of ownerOnlyRequests) {
      const response = await callApi(
        request.path,
        request.method,
        memberInit,
        request.body
      );
      expect(response.status).toBe(403);
      expect(response.data.error).toBe("FORBIDDEN_PERMISSION");
    }

    const fullPatch = await callApi(
      `/api/parent/children/${childId}`,
      "PATCH",
      memberInit,
      { color: "#5EC59C" }
    );
    expect(fullPatch.status).toBe(200);
    const fullContent = await callApi(
      "/api/parent/library-item",
      "POST",
      memberInit,
      { itemKind: "STORY", title: "مادة من الإدارة الكاملة" }
    );
    expect(fullContent.status).toBe(200);
    expect(
      (
        await callApi(
          "/api/parent/confirm-task",
          "POST",
          memberInit,
          { childId, taskId: "bed", on: true }
        )
      ).status
    ).toBe(200);

    const ownerCannotUpdateSelf = await callApi(
      "/api/parent/members/update",
      "POST",
      ownerInit,
      { telegramUserId: ownerId, permissionLevel: "MONITOR" }
    );
    expect(ownerCannotUpdateSelf.status).toBe(403);
    expect(ownerCannotUpdateSelf.data.error).toBe("FORBIDDEN_PERMISSION");
    const ownerCannotRemoveSelf = await callApi(
      "/api/parent/members/remove",
      "POST",
      ownerInit,
      { telegramUserId: ownerId }
    );
    expect(ownerCannotRemoveSelf.status).toBe(403);
    expect(ownerCannotRemoveSelf.data.error).toBe("FORBIDDEN_PERMISSION");

    expect(
      (
        await callApi(
          "/api/parent/members/update",
          "POST",
          ownerInit,
          { telegramUserId: memberId, permissionLevel: "CONTENT", relationLabel: "عمة" }
        )
      ).status
    ).toBe(200);
    const contentPatch = await callApi(
      `/api/parent/children/${childId}`,
      "PATCH",
      memberInit,
      { name: "غير مسموح" }
    );
    expect(contentPatch.status).toBe(403);
    expect(contentPatch.data.error).toBe("FORBIDDEN_PERMISSION");
    const contentAdd = await callApi(
      "/api/parent/library-item",
      "POST",
      memberInit,
      { itemKind: "VIDEO", title: "مادة من مسؤول المحتوى" }
    );
    expect(contentAdd.status).toBe(200);
    expect(
      (
        await callApi(
          "/api/parent/item-permission",
          "POST",
          memberInit,
          {
            childId,
            itemSource: "FAMILY",
            itemId: fullContent.data.itemId,
            enabled: false,
          }
        )
      ).status
    ).toBe(200);

    await callApi(
      "/api/parent/members/update",
      "POST",
      ownerInit,
      { telegramUserId: memberId, permissionLevel: "MONITOR" }
    );
    const monitorLibrary = await callApi(
      "/api/parent/library-item",
      "POST",
      memberInit,
      { itemKind: "STORY", title: "محاولة ممنوعة" }
    );
    expect(monitorLibrary.status).toBe(403);
    expect(monitorLibrary.data.error).toBe("FORBIDDEN_PERMISSION");
    const monitorStore = await callApi(
      "/api/parent/store/install",
      "POST",
      memberInit,
      { itemId: "story_seed_journey", target: childId, enabled: true }
    );
    expect(monitorStore.status).toBe(403);
    expect(monitorStore.data.error).toBe("FORBIDDEN_PERMISSION");
    const monitorConfirm = await callApi(
      "/api/parent/confirm-task",
      "POST",
      memberInit,
      { childId, taskId: "pray", on: true }
    );
    expect(monitorConfirm.status).toBe(200);
    const monitorProfile = await callApi(
      "/api/parent/profile",
      "POST",
      memberInit,
      { displayName: "المتابع", relationLabel: "جد" }
    );
    expect(monitorProfile.status).toBe(200);
    expect(monitorProfile.data.currentMember).toMatchObject({
      displayName: "المتابع",
      relationLabel: "جد",
      permissionLevel: "MONITOR",
    });

    const addedChild = await callApi(
      "/api/parent/children",
      "POST",
      ownerInit,
      { name: "طفل ثان" }
    );
    expect(addedChild.status).toBe(200);
    expect(
      (
        await callApi(
          `/api/parent/children/${addedChild.data.child.id}`,
          "DELETE",
          ownerInit
        )
      ).status
    ).toBe(200);
    expect(
      (await callApi("/api/parent/drive/oauth/start", "GET", ownerInit)).status
    ).toBe(200);
    expect(
      (await callApi("/api/parent/drive/oauth/disconnect", "POST", ownerInit)).status
    ).toBe(200);

    const members = await callApi("/api/parent/members", "GET", ownerInit);
    expect(members.data.familyMembers).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ telegramUserId: String(ownerId), permissionLevel: "OWNER" }),
        expect.objectContaining({
          telegramUserId: String(memberId),
          permissionLevel: "MONITOR",
          displayName: "المتابع",
          relationLabel: "جد",
        }),
      ])
    );
  });

  test("18. Telegram onboarding, invite acceptance, and connected Drive auto-upload avoid triage", async () => {
    const { db, raw } = createInMemoryD1();
    const botToken = "999111222:SYNTHETIC_HADAIQ_ONBOARDING_UPLOAD_TEST";
    const webhookSecret = "onboarding_upload_webhook_secret";
    const outboundTelegram: Array<{ method: string; body: any }> = [];
    const driveUploadBodies: string[] = [];
    let driveUploadAttempts = 0;
    let driveUploadSuccesses = 0;
    let refreshCount = 0;
    const originalFetch = globalThis.fetch;

    globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
      const url =
        typeof input === "string"
          ? input
          : input instanceof URL
          ? input.toString()
          : input.url;
      if (url.includes("api.telegram.org/bot")) {
        const method = url.split("/").pop() || "";
        const body = init?.body ? JSON.parse(String(init.body)) : {};
        outboundTelegram.push({ method, body });
        if (method === "getFile") {
          return new Response(
            JSON.stringify({
              ok: true,
              result: {
                file_id: body.file_id,
                file_unique_id: `uniq_${body.file_id}`,
                file_size: 1024,
                file_path: `uploads/${body.file_id}.bin`,
              },
            }),
            { status: 200, headers: { "Content-Type": "application/json" } }
          );
        }
        return new Response(
          JSON.stringify({ ok: true, result: { message_id: outboundTelegram.length + 500 } }),
          { status: 200, headers: { "Content-Type": "application/json" } }
        );
      }
      if (url.includes("api.telegram.org/file/bot")) {
        return new Response(new Uint8Array([1, 2, 3, 4, 5, 6]), {
          status: 200,
          headers: {
            "Content-Type": "application/octet-stream",
            "Content-Length": "6",
          },
        });
      }
      if (url === "https://oauth2.googleapis.com/token") {
        refreshCount += 1;
        return new Response(
          JSON.stringify({
            access_token: "drive_access_refreshed",
            expires_in: 3600,
            token_type: "Bearer",
          }),
          { status: 200, headers: { "Content-Type": "application/json" } }
        );
      }
      if (url.startsWith("https://www.googleapis.com/upload/drive/v3/files")) {
        driveUploadAttempts += 1;
        const headers = new Headers(init?.headers);
        const rawBody = init?.body as ArrayBuffer;
        driveUploadBodies.push(new TextDecoder().decode(new Uint8Array(rawBody)));
        if (
          driveUploadAttempts === 1 &&
          headers.get("Authorization") === "Bearer drive_access_old"
        ) {
          return new Response(JSON.stringify({ error: { message: "expired" } }), {
            status: 401,
            headers: { "Content-Type": "application/json" },
          });
        }
        driveUploadSuccesses += 1;
        return new Response(
          JSON.stringify({ id: `drive_auto_file_${driveUploadSuccesses}` }),
          { status: 200, headers: { "Content-Type": "application/json" } }
        );
      }
      throw new Error(`Unexpected outbound fetch in governance upload test: ${url}`);
    }) as typeof fetch;

    const env: Env = {
      DB: db,
      AI: { async run() { return { response: "{}" }; } } as any,
      ASSETS: { async fetch() { return new Response("Not Found", { status: 404 }); } } as any,
      BOT_USERNAME: "hadaiq_home_bot",
      PLATFORM_OWNER_TELEGRAM_ID: "5538711083",
      OFFICIAL_STORE_VIDEOS_FOLDER_ID: TEST_ENV.OFFICIAL_STORE_VIDEOS_FOLDER_ID,
      OFFICIAL_STORE_INDEX_FOLDER_ID: "1IdxFolder0001",
      TELEGRAM_BOT_TOKEN: botToken,
      TELEGRAM_WEBHOOK_SECRET: webhookSecret,
      GOOGLE_OAUTH_CLIENT_ID: "drive_client_id",
      GOOGLE_OAUTH_CLIENT_SECRET: "drive_client_secret",
    };
    let updateId = 9000;
    const sendWebhook = async (payload: Record<string, unknown>) => {
      const jobs: Promise<unknown>[] = [];
      const res = await worker.fetch(
        new Request("https://hadaiq.example/tg/webhook", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "X-Telegram-Bot-Api-Secret-Token": webhookSecret,
          },
          body: JSON.stringify({ update_id: ++updateId, ...payload }),
        }),
        env,
        {
          waitUntil(promise: Promise<unknown>) {
            jobs.push(promise);
          },
          passThroughOnException() {},
        } as any
      );
      await Promise.all(jobs);
      expect(res.status).toBe(200);
    };
    const signInit = (userId: number, firstName: string) => {
      const authDate = Math.floor(Date.now() / 1000);
      const user = JSON.stringify({ id: userId, first_name: firstName });
      const secret = createHmac("sha256", "WebAppData").update(botToken).digest();
      const hash = createHmac("sha256", secret)
        .update(`auth_date=${authDate}\nuser=${user}`)
        .digest("hex");
      return `auth_date=${authDate}&user=${encodeURIComponent(user)}&hash=${hash}`;
    };
    const callApi = async (
      path: string,
      method: string,
      initData: string,
      body?: unknown
    ) => {
      const res = await worker.fetch(
        new Request(`https://hadaiq.example${path}`, {
          method,
          headers: {
            "X-Telegram-Init-Data": initData,
            ...(body !== undefined ? { "Content-Type": "application/json" } : {}),
          },
          ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
        }),
        env,
        { waitUntil() {}, passThroughOnException() {} } as any
      );
      return { status: res.status, data: (await res.json()) as any };
    };

    try {
      const ownerId = 78001;
      const inviteeId = 78002;
      outboundTelegram.length = 0;
      await sendWebhook({
        message: {
          message_id: 1,
          from: { id: ownerId, first_name: "مدير جديد" },
          chat: { id: ownerId, type: "private" },
          date: 0,
          text: "/start",
        },
      });
      const firstStep = outboundTelegram.find((call) => call.method === "sendMessage");
      expect(firstStep?.body?.text).toContain("اختر صفتك");
      expect(JSON.stringify(firstStep?.body?.reply_markup)).toContain("onb:role:father");

      outboundTelegram.length = 0;
      await sendWebhook({
        callback_query: {
          id: "cb_onboarding_role",
          from: { id: ownerId, first_name: "مدير جديد" },
          message: { message_id: 1, chat: { id: ownerId, type: "private" }, date: 0 },
          chat_instance: "onboarding_chat",
          data: "onb:role:father",
        },
      });
      const secondStep = outboundTelegram.find(
        (call) => call.method === "editMessageText"
      );
      expect(secondStep?.body?.text).toContain("تم اعتماد صفتك");
      expect(secondStep?.body?.text).toContain("ربط جوجل درايف");

      outboundTelegram.length = 0;
      await sendWebhook({
        callback_query: {
          id: "cb_onboarding_why",
          from: { id: ownerId, first_name: "مدير جديد" },
          message: { message_id: 1, chat: { id: ownerId, type: "private" }, date: 0 },
          chat_instance: "onboarding_chat",
          data: "onb:why_drive",
        },
      });
      expect(
        outboundTelegram.find((call) => call.method === "editMessageText")?.body?.text
      ).toContain("الخصوصية التامة");

      outboundTelegram.length = 0;
      await sendWebhook({
        callback_query: {
          id: "cb_onboarding_finish",
          from: { id: ownerId, first_name: "مدير جديد" },
          message: { message_id: 1, chat: { id: ownerId, type: "private" }, date: 0 },
          chat_instance: "onboarding_chat",
          data: "onb:finish",
        },
      });
      const finalStep = outboundTelegram.find(
        (call) => call.method === "editMessageText"
      );
      expect(finalStep?.body?.text).toContain("مساحة عائلتك جاهزة");
      expect(finalStep?.body?.text).not.toContain("https://");
      expect(JSON.stringify(finalStep?.body?.reply_markup)).toContain(
        "https://hadaiq.example/install"
      );
      expect(JSON.stringify(finalStep?.body?.reply_markup)).toContain("menu:home");

      const ownerFamily = raw
        .query("SELECT id FROM families WHERE owner_telegram_id = ?1")
        .get(ownerId) as { id: string };
      expect(
        (await getCurrentFamilyMember(db, ownerFamily.id, ownerId)).relationLabel
      ).toBe("أب");

      const invite = await callApi(
        "/api/parent/members/invite",
        "POST",
        signInit(ownerId, "مدير جديد"),
        { relationLabel: "قريب", permissionLevel: "MONITOR" }
      );
      expect(invite.status).toBe(200);
      outboundTelegram.length = 0;
      await sendWebhook({
        message: {
          message_id: 2,
          from: { id: inviteeId, first_name: "عضو مدعو" },
          chat: { id: inviteeId, type: "private" },
          date: 0,
          text: `/start inv_${invite.data.inviteToken}`,
        },
      });
      const ownerNotice = outboundTelegram.find(
        (call) => call.method === "sendMessage" && Number(call.body?.chat_id) === ownerId
      );
      const inviteeWelcome = outboundTelegram.find(
        (call) =>
          call.method === "sendMessage" && Number(call.body?.chat_id) === inviteeId
      );
      expect(ownerNotice?.body?.text).toContain("انضم فرد جديد");
      expect(inviteeWelcome?.body?.text).toContain("تم قبول الدعوة بنجاح");
      expect(JSON.stringify(inviteeWelcome?.body?.reply_markup)).toContain("role:mother");

      outboundTelegram.length = 0;
      await sendWebhook({
        callback_query: {
          id: "cb_invitee_role",
          from: { id: inviteeId, first_name: "عضو مدعو" },
          message: { message_id: 2, chat: { id: inviteeId, type: "private" }, date: 0 },
          chat_instance: "invitee_chat",
          data: "role:mother",
        },
      });
      expect(
        outboundTelegram.find((call) => call.method === "editMessageText")?.body?.text
      ).toContain("تم اعتماد صفتك: أم");
      expect(
        (await getCurrentFamilyMember(db, ownerFamily.id, inviteeId)).relationLabel
      ).toBe("أم");

      outboundTelegram.length = 0;
      await sendWebhook({
        message: {
          message_id: 3,
          from: { id: 78003, first_name: "محاولة ثانية" },
          chat: { id: 78003, type: "private" },
          date: 0,
          text: `/start inv_${invite.data.inviteToken}`,
        },
      });
      expect(
        outboundTelegram.find((call) => call.method === "sendMessage")?.body?.text
      ).toContain("مسبقاً");
      expect(
        raw
          .query("SELECT COUNT(*) AS cnt FROM family_parents WHERE telegram_user_id = 78003")
          .get()
      ).toEqual({ cnt: 0 });

      raw
        .query(
          `UPDATE families
           SET drive_root_folder_id = 'drive_root_auto',
               drive_videos_folder_id = 'drive_videos_auto',
               drive_stories_folder_id = 'drive_stories_auto',
               drive_games_folder_id = 'drive_games_auto'
           WHERE id = ?1`
        )
        .run(ownerFamily.id);
      raw
        .query(
          `INSERT INTO family_drive_auth (
             family_id, google_email, access_token, refresh_token, expires_at, updated_at
           ) VALUES (?1, 'family@example.com', 'drive_access_old', 'drive_refresh_token', ?2, ?3)`
        )
        .run(
          ownerFamily.id,
          new Date(Date.now() + 60 * 60 * 1000).toISOString(),
          new Date().toISOString()
        );

      const mediaMessages = [
        {
          message_id: 10,
          from: { id: ownerId, first_name: "مدير جديد" },
          chat: { id: ownerId, type: "private" },
          date: 0,
          caption: "مقطع العلوم",
          video: {
            file_id: "video_auto_1",
            file_unique_id: "video_unique_1",
            width: 640,
            height: 360,
            duration: 30,
            file_name: "science.mp4",
            mime_type: "video/mp4",
            file_size: 1024,
          },
        },
        {
          message_id: 11,
          from: { id: ownerId, first_name: "مدير جديد" },
          chat: { id: ownerId, type: "private" },
          date: 0,
          caption: "كتاب الطبيعة",
          document: {
            file_id: "pdf_auto_1",
            file_unique_id: "pdf_unique_1",
            file_name: "nature.pdf",
            mime_type: "application/pdf",
            file_size: 1024,
          },
        },
        {
          message_id: 12,
          from: { id: ownerId, first_name: "مدير جديد" },
          chat: { id: ownerId, type: "private" },
          date: 0,
          caption: "صورة الحديقة",
          photo: [
            {
              file_id: "photo_auto_1",
              file_unique_id: "photo_unique_1",
              width: 800,
              height: 600,
              file_size: 1024,
            },
          ],
        },
      ];

      for (const message of mediaMessages) {
        outboundTelegram.length = 0;
        await sendWebhook({ message });
        const confirmations = outboundTelegram.filter(
          (call) => call.method === "sendMessage"
        );
        expect(confirmations).toHaveLength(1);
        expect(confirmations[0].body.text).toContain("تم حفظه تلقائياً");
        expect(confirmations[0].body.text).not.toContain("في أي قناة");
        expect(confirmations[0].body.text).not.toContain("هل نضيف");
      }

      expect(refreshCount).toBe(1);
      expect(driveUploadAttempts).toBe(4);
      expect(driveUploadSuccesses).toBe(3);
      expect(driveUploadBodies.some((body) => body.includes("science.mp4"))).toBe(true);
      expect(driveUploadBodies.some((body) => body.includes("drive_videos_auto"))).toBe(true);
      expect(driveUploadBodies.some((body) => body.includes("drive_stories_auto"))).toBe(true);

      const uploadedItems = raw
        .query(
          `SELECT item_kind, source_mode, drive_file_id
           FROM family_items
           WHERE family_id = ?1 AND drive_file_id LIKE 'drive_auto_file_%'
           ORDER BY rowid ASC`
        )
        .all(ownerFamily.id) as Array<{
        item_kind: string;
        source_mode: string;
        drive_file_id: string;
      }>;
      expect(uploadedItems).toEqual([
        {
          item_kind: "VIDEO",
          source_mode: "GOOGLE_DRIVE",
          drive_file_id: "drive_auto_file_1",
        },
        {
          item_kind: "STORY",
          source_mode: "GOOGLE_DRIVE",
          drive_file_id: "drive_auto_file_2",
        },
        {
          item_kind: "STORY",
          source_mode: "GOOGLE_DRIVE",
          drive_file_id: "drive_auto_file_3",
        },
      ]);
    } finally {
      globalThis.fetch = originalFetch;
    }
  });

  test("19. Pairing code normalization (bidi, dashes, spaces, Eastern Arabic digits), /api/public/app-info?check=1, and /download/hadaiq-kid.apk", async () => {
    // 1. Direct unit checks on extractPairingCode6
    expect(extractPairingCode6("\u200F\u2066 ٤٨٢ - ٩١٦ \u2069\uFEFF")).toBe("482916");
    expect(extractPairingCode6("\u202A۴۸۲–۹۱۶\u202C")).toBe("482916");
    expect(extractPairingCode6("\u061C12 34—56")).toBe("123456");
    expect(extractPairingCode6("abc123")).toBeNull();
    expect(extractPairingCode6("12345")).toBeNull();

    // End-to-end pairing with bidi marks, dashes, spaces, and Eastern Arabic digits
    const { db, raw } = createInMemoryD1();
    const fam = await ensureFamilyForParent(db, TEST_ENV, {
      id: 89001,
      first_name: "أبو ريان",
    });
    const [child] = await listFamilyChildren(db, fam.familyId);
    const deviceId = "a1b2c3d4e5f6a1b2c3d4e5f6a1b2c3d4";

    const startRes = await handleKidRpcAction(db, {
      action: "pair_start",
      device: deviceId,
    });
    expect(startRes.ok).toBe(true);
    if (!startRes.ok || !("code" in startRes)) throw new Error("pair_start failed");

    const noisyCode = `\u200F\u2066 ${toEasternArabicDigits(startRes.code.slice(0, 3))} - ${toEasternArabicDigits(startRes.code.slice(3))} \u2069\u061C`;
    const linkRes = await linkKidDeviceByCode(db, fam.familyId, child.id, noisyCode);
    expect(linkRes.ok).toBe(true);
    expect(linkRes.deviceId).toBe(deviceId);

    const stored = raw
      .query("SELECT status FROM pairing_codes WHERE code = ?1")
      .get(startRes.code) as { status: string } | null;
    expect(stored?.status).toBe("LINKED");

    // 2. /api/public/app-info?check=1 and /download/hadaiq-kid.apk (404 vs 200)
    const makeEnv = (githubRepo = "abdulrahman/hadaiq"): Env => ({
      DB: db,
      AI: { async run() { return { response: "{}" }; } } as any,
      ASSETS: { async fetch() { return new Response("Not Found", { status: 404 }); } } as any,
      BOT_USERNAME: "hadaiq_home_bot",
      PLATFORM_OWNER_TELEGRAM_ID: "5538711083",
      OFFICIAL_STORE_VIDEOS_FOLDER_ID: TEST_ENV.OFFICIAL_STORE_VIDEOS_FOLDER_ID,
      OFFICIAL_STORE_INDEX_FOLDER_ID: "1IdxFolder0001",
      TELEGRAM_BOT_TOKEN: "999111222:SYNTHETIC_HADAIQ_APK_TEST",
      TELEGRAM_WEBHOOK_SECRET: "apk_test_secret",
      GITHUB_REPO: githubRepo,
    });

    const expectedApkUrl =
      "https://github.com/abdulrahman/hadaiq/releases/latest/download/hadaiq-kid.apk";
    const fakeApkBytes = new Uint8Array([0x50, 0x4b, 0x03, 0x04, 0x14, 0x00, 0x08, 0x00]);
    let upstreamStatus = 404;
    const origFetch = globalThis.fetch;

    globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
      const urlStr =
        typeof input === "string"
          ? input
          : input instanceof URL
          ? input.toString()
          : input.url;
      if (urlStr === expectedApkUrl) {
        if (upstreamStatus === 404) {
          return new Response("Not Found", { status: 404 });
        }
        const method = (init?.method || "GET").toUpperCase();
        if (method === "HEAD") {
          return new Response(null, {
            status: 200,
            headers: {
              "Content-Type": "application/vnd.android.package-archive",
              "Content-Length": String(fakeApkBytes.byteLength),
            },
          });
        }
        return new Response(fakeApkBytes, {
          status: 200,
          headers: {
            "Content-Type": "application/octet-stream",
            "Content-Length": String(fakeApkBytes.byteLength),
          },
        });
      }
      throw new Error(`Unexpected outbound fetch in Test 19: ${urlStr}`);
    }) as typeof fetch;

    try {
      // Case A: Upstream 404 -> app-info?check=1 reports apkAvailable: false, /download redirects 302
      upstreamStatus = 404;
      const info404Res = await worker.fetch(
        new Request("https://hadaiq.example/api/public/app-info?check=1"),
        makeEnv(),
        { waitUntil() {}, passThroughOnException() {} } as any
      );
      expect(info404Res.status).toBe(200);
      expect(await info404Res.json()).toMatchObject({
        ok: true,
        apkUrl: expectedApkUrl,
        apkAvailable: false,
        apkDirectUrl: "",
        githubRepo: "abdulrahman/hadaiq",
      });

      const dl404Res = await worker.fetch(
        new Request("https://hadaiq.example/download/hadaiq-kid.apk"),
        makeEnv(),
        { waitUntil() {}, passThroughOnException() {} } as any
      );
      expect(dl404Res.status).toBe(302);
      expect(dl404Res.headers.get("location")).toBe(
        "https://hadaiq.example/install?apk=unavailable"
      );

      // Empty GITHUB_REPO also redirects 302 to /install?apk=unavailable
      const dlNoRepoRes = await worker.fetch(
        new Request("https://hadaiq.example/download/hadaiq-kid.apk"),
        makeEnv(""),
        { waitUntil() {}, passThroughOnException() {} } as any
      );
      expect(dlNoRepoRes.status).toBe(302);
      expect(dlNoRepoRes.headers.get("location")).toBe(
        "https://hadaiq.example/install?apk=unavailable"
      );

      // Case B: Upstream 200 -> app-info?check=1 reports apkAvailable: true, /download streams APK
      upstreamStatus = 200;
      const info200Res = await worker.fetch(
        new Request("https://hadaiq.example/api/public/app-info?check=1"),
        makeEnv(),
        { waitUntil() {}, passThroughOnException() {} } as any
      );
      expect(info200Res.status).toBe(200);
      expect(await info200Res.json()).toMatchObject({
        ok: true,
        apkUrl: expectedApkUrl,
        apkAvailable: true,
        apkDirectUrl: "/download/hadaiq-kid.apk",
        githubRepo: "abdulrahman/hadaiq",
      });

      const dl200Res = await worker.fetch(
        new Request("https://hadaiq.example/download/hadaiq-kid.apk"),
        makeEnv(),
        { waitUntil() {}, passThroughOnException() {} } as any
      );
      expect(dl200Res.status).toBe(200);
      expect(dl200Res.headers.get("content-type")).toBe(
        "application/vnd.android.package-archive"
      );
      expect(dl200Res.headers.get("content-disposition")).toBe(
        'attachment; filename="hadaiq-kid.apk"'
      );
      expect(dl200Res.headers.get("content-length")).toBe(
        String(fakeApkBytes.byteLength)
      );
      const streamedBytes = new Uint8Array(await dl200Res.arrayBuffer());
      expect(Array.from(streamedBytes)).toEqual(Array.from(fakeApkBytes));
    } finally {
      globalThis.fetch = origFetch;
    }
  });
});
