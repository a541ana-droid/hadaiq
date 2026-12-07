import { Database } from "bun:sqlite";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, test } from "bun:test";
import {
  checkAndRecordRateLimit,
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
  addFamilyMediaItem,
  buildChildConfigPayload,
  confirmChildTaskToday,
  createChildProfile,
  deleteChildProfile,
  ensureFamilyForParent,
  getFamilyChild,
  handleKidRpcAction,
  linkKidDeviceByCode,
  listFamilyChildren,
  listStoreAndFamilyLibraryForChild,
  setChildItemPermission,
  unlinkKidDevice,
  updateChildProfile,
} from "../src/core/family-service";
import { ensureOfficialStoreSeeded } from "../src/core/store-seed";
import {
  buildDirectDriveMediaUrl,
  parseGoogleDriveIdFromInput,
  syncFamilyDriveFolder,
} from "../src/drive/connector";

const SCHEMA_SQL = readFileSync(
  join(import.meta.dir, "..", "db", "schema.sql"),
  "utf8"
);

const TEST_ENV = {
  OFFICIAL_STORE_VIDEOS_FOLDER_ID: "1OfficialHadaiqVideosFolderId0001",
};

/**
 * Lightweight Cloudflare D1Database adapter backed by in-memory `bun:sqlite`.
 */
function createInMemoryD1(): { db: D1Database; raw: Database } {
  const sqlite = new Database(":memory:");
  sqlite.exec("PRAGMA foreign_keys = ON;");
  sqlite.exec(SCHEMA_SQL);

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

  test("2. Official Arabic store seeder is idempotent and populates 3 stories, 4 games, and 3 video channels", async () => {
    const { db, raw } = createInMemoryD1();
    await ensureOfficialStoreSeeded(db, TEST_ENV);
    await ensureOfficialStoreSeeded(db, TEST_ENV);

    const rows = raw
      .query("SELECT id, item_kind, title, cover_url, builtin_slug, drive_folder_id, payload_json FROM store_catalog ORDER BY id ASC")
      .all() as Array<{
      id: string;
      item_kind: string;
      title: string;
      cover_url: string;
      builtin_slug: string | null;
      drive_folder_id: string | null;
      payload_json: string;
    }>;

    expect(rows.length).toBe(10);
    expect(rows.filter((r) => r.item_kind === "STORY").length).toBe(3);
    expect(rows.filter((r) => r.item_kind === "GAME").length).toBe(4);
    expect(rows.filter((r) => r.item_kind === "VIDEO_CHANNEL").length).toBe(3);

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
    expect(child2.name).toBe("الطفل ١");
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
    expect(intactChild2.name).toBe("الطفل ١");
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
});
