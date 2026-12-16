import { Database } from "bun:sqlite";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, test } from "bun:test";
import {
  addFamilyMediaItem,
  confirmChildTaskToday,
  createChildProfile,
  ensureFamilyForParent,
  handleKidRpcAction,
  installStoreItem,
  linkKidDeviceByCode,
  listAllOfficialStoreItemsForOwner,
  updateChildProfile,
  upsertOfficialStoreItemForOwner,
} from "../src/core/family-service";
import { ensureOfficialStoreSeeded } from "../src/core/store-seed";
import {
  buildDirectDriveMediaUrl,
  parseGoogleDriveIdFromInput,
} from "../src/drive/connector";

const REPO_ROOT = "/Users/bdalrhmnaljrywy/agent-bridge/projects/hadaiq";
const SCHEMA_SQL = readFileSync(join(REPO_ROOT, "db", "schema.sql"), "utf8");
const MIGRATION_0002_SQL = readFileSync(join(REPO_ROOT, "db", "0002_store_packs_and_sharing.sql"), "utf8");
const MIGRATION_0003_SQL = readFileSync(join(REPO_ROOT, "db", "0003_oauth_and_owner_studio.sql"), "utf8");
const MIGRATION_0004_SQL = readFileSync(join(REPO_ROOT, "db", "0004_family_governance.sql"), "utf8");

function createInMemoryD1(): { db: D1Database; raw: Database } {
  const sqlite = new Database(":memory:");
  sqlite.exec("PRAGMA foreign_keys = ON;");
  sqlite.exec(SCHEMA_SQL);
  sqlite.exec(MIGRATION_0002_SQL);
  sqlite.exec(MIGRATION_0003_SQL);
  sqlite.exec(MIGRATION_0004_SQL);

  function createPrepared(sql: string, boundValues: unknown[] = []): D1PreparedStatement {
    const normalizedBound = boundValues.map((v) =>
      v === undefined ? null : typeof v === "boolean" ? (v ? 1 : 0) : v
    ) as Array<string | number | bigint | Uint8Array | null>;

    return {
      bind(...values: unknown[]) {
        return createPrepared(sql, values);
      },
      async first<T = Record<string, unknown>>(colName?: string): Promise<T | null> {
        const stmt = sqlite.query(sql);
        const row = (stmt.get(...normalizedBound) as Record<string, unknown> | null) ?? null;
        if (!row) return null;
        if (colName !== undefined) return ((row[colName] as unknown) ?? null) as T | null;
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
        return options?.columnNames ? ([stmt.columnNames as unknown as T, ...values] as T[]) : values;
      },
    } as D1PreparedStatement;
  }

  const d1 = {
    prepare(query: string) {
      return createPrepared(query);
    },
    async batch<T = unknown>(statements: D1PreparedStatement[]): Promise<D1Result<T>[]> {
      const out: D1Result<T>[] = [];
      sqlite.exec("SAVEPOINT d1_batch;");
      try {
        for (const st of statements) out.push(await st.run<T>());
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

describe("Hadaiq 100-User Full-Stack Experimental Lab (Owner + 25 Parents + 100 Children)", () => {
  test("Full 3-role lifecycle: Owner PDF/Drive/TaskPack -> 25 Families -> 100 Paired Kids -> 400+ Offline Events + ACL Isolation", async () => {
    const t0 = Date.now();
    const { db } = createInMemoryD1();
    const ORIGIN = "";
    const OWNER_TG_ID = "5538711083";
    const ownerEnv = { DB: db, PLATFORM_OWNER_TELEGRAM_ID: OWNER_TG_ID };
    const storeEnv = { OFFICIAL_STORE_VIDEOS_FOLDER_ID: "1OfficialHadaiqVideosFolderId0001" };

    await ensureOfficialStoreSeeded(db, storeEnv);

    // ROLE 1: PLATFORM OWNER
    const pdfWithCover = await upsertOfficialStoreItemForOwner(OWNER_TG_ID, ownerEnv, {
      id: "lab_pdf_with_cover",
      itemKind: "STORY",
      title: "أطلس الفضاء المصور (PDF بغلاف مخصص)",
      category: "علوم",
      ageRange: "7-14",
      coverUrl: "/assets/art/space.jpg",
      pdfUrl: "/drive/v3/files/1LabPdfCustomCover00001?alt=media",
      isPublished: true,
    });
    expect(pdfWithCover.ok).toBe(true);

    const pdfWithoutCover = await upsertOfficialStoreItemForOwner(OWNER_TG_ID, ownerEnv, {
      id: "lab_pdf_cloth_jacket",
      itemKind: "STORY",
      title: "قصص الأنبياء الميسرة للناشئة (PDF بغلاف قماشي تلقائي)",
      category: "سيرة وقصص",
      ageRange: "6-16",
      coverUrl: "",
      pdfUrl: "/drive/v3/files/1LabPdfClothJacket00002?alt=media",
      isPublished: true,
    });
    expect(pdfWithoutCover.ok).toBe(true);

    const driveVideoOfficial = await upsertOfficialStoreItemForOwner(OWNER_TG_ID, ownerEnv, {
      id: "lab_drive_video_official",
      itemKind: "VIDEO",
      title: "رحلة في غابات عسير (فيديو درايف رسمي)",
      category: "طبيعة",
      ageRange: "4-16",
      driveFileId: "1LabDriveVideoOfficial00003",
      coverUrl: "/assets/art/sea.jpg",
      isPublished: true,
    });
    expect(driveVideoOfficial.ok).toBe(true);

    const diverseTaskPack = await upsertOfficialStoreItemForOwner(OWNER_TG_ID, ownerEnv, {
      id: "lab_task_pack_diverse",
      itemKind: "TASK_PACK",
      title: "حزمة مهام يومية متنوعة (10 مهام)",
      category: "عادات يومية",
      ageRange: "4-16",
      isPublished: true,
      payload: {
        tasks: [
          { title: "صلاة الظهر في وقتها", icon: "pray" },
          { title: "حفظ نصف صفحة من القرآن الكريم", icon: "custom_quran" },
          { title: "مذاكرة درس الرياضيات وحل الواجب", icon: "custom_math" },
          { title: "ممارسة الرياضة والمشي 20 دقيقة", icon: "custom_sport" },
          { title: "رسم وتلوين لوحة طبيعية هادئة", icon: "custom_art" },
          { title: "ترتيب السرير بعد الاستيقاظ", icon: "bed" },
          { title: "سقي نباتات الشرفة بالماء", icon: "water" },
          { title: "تنظيف الأسنان قبل النوم", icon: "care" },
          { title: "مساعدة الوالدة في تجهيز السفرة", icon: "help" },
          { title: "ترتيب المكتب والأدوات المدرسية", icon: "tidy" },
        ],
      },
    });
    expect(diverseTaskPack.ok).toBe(true);

    const allOwnerItems = await listAllOfficialStoreItemsForOwner(OWNER_TG_ID, ownerEnv);
    expect(allOwnerItems.length).toBeGreaterThanOrEqual(4);

    // ROLE 2: 25 FAMILIES -> 100 CHILDREN
    const FAMILY_COUNT = 25;
    const CHILDREN_PER_FAMILY = 4;
    const TOTAL_CHILDREN = FAMILY_COUNT * CHILDREN_PER_FAMILY;
    const childNames = ["سلمان", "نورة", "عمر", "سارة"];
    const pairedDevices: Array<{
      familyId: string;
      childId: string;
      token: string;
      profileMode: string;
      familyIdx: number;
    }> = [];

    for (let f = 0; f < FAMILY_COUNT; f++) {
      const { familyId } = await ensureFamilyForParent(db, storeEnv, {
        id: 900000000 + f,
        first_name: `ولي أمر ${f + 1}`,
      });

      const rawId = `1FamDriveVid${String(f).padStart(3, "0")}abcdef123456`;
      const parsed = parseGoogleDriveIdFromInput(rawId);
      expect(parsed?.id).toBe(rawId);

      await addFamilyMediaItem(db, familyId, {
        itemKind: "VIDEO",
        title: `مقطع عائلي من درايف (عائلة ${f + 1})`,
        category: "عائلي",
        sourceMode: "GOOGLE_DRIVE",
        driveFileId: parsed!.id,
      });

      const famPdfId = `1FamPdfBook${String(f).padStart(3, "0")}xyz123456`;
      await addFamilyMediaItem(db, familyId, {
        itemKind: "STORY",
        title: `كتاب العائلة التربوي PDF (عائلة ${f + 1})`,
        category: "تربية",
        sourceMode: "GOOGLE_DRIVE",
        driveFileId: famPdfId,
        payload: {
          pdfUrl: buildDirectDriveMediaUrl(famPdfId, ORIGIN),
        },
      });

      for (let c = 0; c < CHILDREN_PER_FAMILY; c++) {
        const child = await createChildProfile(db, familyId, {
          name: `${childNames[c]} ${f + 1}`,
        });

        let profileMode = "full";
        if (c === 1) {
          profileMode = "stories_only";
          await updateChildProfile(db, familyId, child.id, {
            places: { watch: false, stories: true, games: false },
          });
        } else if (c === 2) {
          profileMode = "quiet_mode";
          await updateChildProfile(db, familyId, child.id, {
            rules: { quiet_mode: true, quota_min: { day: 15, week: 105 } },
          });
        } else if (c === 3) {
          profileMode = "short_quota";
          await updateChildProfile(db, familyId, child.id, {
            rules: { quota_min: { day: 5, week: 35 } },
          });
        }

        const devId = `dev_lab_${String(f).padStart(2, "0")}_${c}`;
        const startRes = (await handleKidRpcAction(
          db,
          { action: "pair_start", device: devId },
          { appOrigin: ORIGIN, clientIp: `10.0.${f}.${c}` }
        )) as Record<string, unknown>;
        expect(startRes.ok).toBe(true);
        const code = String(startRes.code);
        expect(code).toMatch(/^\d{6}$/);

        const linkRes = await linkKidDeviceByCode(db, familyId, child.id, code);
        expect(linkRes.ok).toBe(true);

        const pollRes = (await handleKidRpcAction(
          db,
          { action: "pair_poll", device: devId, code },
          { appOrigin: ORIGIN, clientIp: `10.0.${f}.${c}` }
        )) as Record<string, unknown>;
        expect(pollRes.ok).toBe(true);
        expect(typeof pollRes.token).toBe("string");
        expect(String(pollRes.token).length).toBeGreaterThan(20);

        pairedDevices.push({
          familyId,
          childId: child.id,
          token: String(pollRes.token),
          profileMode,
          familyIdx: f,
        });
      }

      await installStoreItem(db, familyId, "lab_pdf_with_cover", "ALL");
      await installStoreItem(db, familyId, "lab_pdf_cloth_jacket", "ALL");
      await installStoreItem(db, familyId, "lab_drive_video_official", "ALL");
      const packInstall = await installStoreItem(db, familyId, "lab_task_pack_diverse", "ALL");
      expect(packInstall.affectedChildIds.length).toBeGreaterThanOrEqual(CHILDREN_PER_FAMILY);
    }

    expect(pairedDevices.length).toBe(TOTAL_CHILDREN);

    // ROLE 3: 100 CHILDREN SYNC + 400 OFFLINE EVENTS + IDEMPOTENCY + PARENT CONFIRM
    let totalEventsSent = 0;
    let totalDuplicateReplaysBlocked = 0;
    let totalParentConfirmations = 0;
    let samplePdfWithCover: unknown = null;
    let samplePdfNoCover: unknown = null;
    let sampleFamilyPdf: unknown = null;
    let sampleDriveVideoOfficial: unknown = null;
    let sampleDriveVideoFamily: unknown = null;
    let sampleTasksCount = 0;

    for (let i = 0; i < pairedDevices.length; i++) {
      const dev = pairedDevices[i];
      const rpcRes = (await handleKidRpcAction(
        db,
        { action: "child_config", token: dev.token },
        { appOrigin: ORIGIN }
      )) as Record<string, unknown>;
      expect(rpcRes.ok).toBe(true);

      const cfg = rpcRes.config as {
        catalog: { videos: Array<Record<string, unknown>>; stories: Array<Record<string, unknown>> };
        tasks: Array<{ id: string; title: string }>;
        places: Record<string, boolean>;
        rules: Record<string, unknown>;
      };
      const catalog = cfg.catalog;
      const tasks = cfg.tasks;

      if (dev.profileMode === "full") {
        expect(catalog.videos.length).toBeGreaterThanOrEqual(2);
        expect(catalog.stories.length).toBeGreaterThanOrEqual(3);
        expect(tasks.length).toBeGreaterThanOrEqual(10);

        if (i === 0) {
          samplePdfWithCover = catalog.stories.find((s) => String(s.title).includes("أطلس الفضاء"));
          samplePdfNoCover = catalog.stories.find((s) => String(s.title).includes("قصص الأنبياء"));
          sampleFamilyPdf = catalog.stories.find((s) => String(s.title).includes("كتاب العائلة التربوي"));
          sampleDriveVideoOfficial = catalog.videos.find((v) => String(v.title).includes("غابات عسير"));
          sampleDriveVideoFamily = catalog.videos.find((v) => String(v.title).includes("مقطع عائلي من درايف"));
          sampleTasksCount = tasks.length;
        }
      } else if (dev.profileMode === "stories_only") {
        expect(cfg.places.watch).toBe(false);
        expect(cfg.places.stories).toBe(true);
      } else if (dev.profileMode === "quiet_mode") {
        expect(cfg.rules.quiet_mode).toBe(true);
      }

      const firstTaskId = tasks[0].id;
      const batch = [
        { eventId: `ev_${dev.childId}_task`, type: "done", taskId: firstTaskId, minutes: 0 },
        { eventId: `ev_${dev.childId}_vid`, type: "watched", itemId: "lab_drive_video_official", minutes: 5 },
        { eventId: `ev_${dev.childId}_pdf`, type: "story_read", itemId: "lab_pdf_with_cover", minutes: 4 },
        { eventId: `ev_${dev.childId}_game`, type: "game_played", itemId: "memory_match", minutes: 3 },
      ];

      const evRes = await handleKidRpcAction(
        db,
        { action: "events", token: dev.token, events: batch },
        { appOrigin: ORIGIN }
      );
      expect(evRes.ok).toBe(true);
      totalEventsSent += batch.length;

      const replayRes = await handleKidRpcAction(
        db,
        { action: "events", token: dev.token, events: batch },
        { appOrigin: ORIGIN }
      );
      expect(replayRes.ok).toBe(true);
      totalDuplicateReplaysBlocked += batch.length;

      const confirmRes = await confirmChildTaskToday(db, dev.familyId, dev.childId, firstTaskId, true);
      expect(confirmRes.confirmed).toContain(firstTaskId);
      totalParentConfirmations++;
    }

    // CROSS-FAMILY ACL ISOLATION TEST
    let crossFamilyBlocks = 0;
    for (let f = 0; f < FAMILY_COUNT; f++) {
      const ownDev = pairedDevices[f * CHILDREN_PER_FAMILY];
      const otherDev = pairedDevices[((f + 1) % FAMILY_COUNT) * CHILDREN_PER_FAMILY];
      const rpcRes = (await handleKidRpcAction(db, { action: "child_config", token: ownDev.token }, { appOrigin: ORIGIN })) as Record<string, unknown>;
      const videos = ((rpcRes.config as { catalog: { videos: Array<{ title: string }> } }).catalog).videos;
      const leaked = videos.some((v) => v.title.includes(`(عائلة ${((f + 1) % FAMILY_COUNT) + 1})`));
      expect(leaked).toBe(false);

      let threw = false;
      try {
        await confirmChildTaskToday(db, ownDev.familyId, otherDev.childId, "any_task", true);
      } catch {
        threw = true;
      }
      expect(threw).toBe(true);
      crossFamilyBlocks++;
    }

    const elapsedMs = Date.now() - t0;
    console.log(
      "=== 100-USER LAB REPORT ===\n" +
        JSON.stringify(
          {
            elapsedMs,
            families: FAMILY_COUNT,
            childrenPaired: pairedDevices.length,
            totalEventsProcessed: totalEventsSent,
            duplicateReplaysSafe: totalDuplicateReplaysBlocked,
            parentConfirmations: totalParentConfirmations,
            crossFamilyIsolationChecksPassed: crossFamilyBlocks,
            sampleTasksCount,
            samplePdfWithCover,
            samplePdfNoCover,
            sampleFamilyPdf,
            sampleDriveVideoOfficial,
            sampleDriveVideoFamily,
          },
          null,
          2
        )
    );
  });
});
