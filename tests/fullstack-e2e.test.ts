import { Database } from "bun:sqlite";
import { createHmac } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, test } from "bun:test";
import worker from "../src/index";
import type { Env } from "../src/types";

const ROOT_DIR = join(import.meta.dir, "..");
const SCHEMA_SQL = readFileSync(join(ROOT_DIR, "db", "schema.sql"), "utf8");
const TEST_TOKEN = "999111222:SYNTHETIC_HADAIQ_TEST_BOT_TOKEN";
const TEST_SECRET = "whsec_hadaiq_synthetic_test_secret";

function makeSqliteD1(): D1Database {
  const sqlite = new Database(":memory:");
  sqlite.exec(SCHEMA_SQL);
  let sp = 0;

  const stmt = (sql: string, vals: unknown[] = []): D1PreparedStatement => {
    const norm = vals.map((v) => (v === undefined ? null : v)) as any[];
    return {
      bind(...args: unknown[]) {
        return stmt(sql, args);
      },
      async first<T = any>(col?: string): Promise<T | null> {
        const r = sqlite.query(sql).get(...norm) as any;
        if (!r) return null;
        return col ? (r[col] ?? null) : (r as T);
      },
      async all<T = any>(): Promise<D1Result<T>> {
        const results = sqlite.query(sql).all(...norm) as T[];
        return { success: true, results, meta: { changes: 0, duration: 0 } as any };
      },
      async run(): Promise<D1Result<never>> {
        const info = sqlite.query(sql).run(...norm);
        return {
          success: true,
          results: [],
          meta: { changes: info.changes, last_row_id: Number(info.lastInsertRowid), duration: 0 } as any,
        };
      },
      async raw<T = any[]>(): Promise<T[]> {
        return sqlite.query(sql).values(...norm) as T[];
      },
      _runSync() {
        return sqlite.query(sql).run(...norm);
      },
    } as unknown as D1PreparedStatement;
  };

  return {
    prepare(sql: string) {
      return stmt(sql);
    },
    async batch<T = unknown>(stmts: D1PreparedStatement[]): Promise<D1Result<T>[]> {
      const name = `sp_${++sp}`;
      sqlite.exec(`SAVEPOINT ${name}`);
      try {
        const out: D1Result<T>[] = [];
        for (const s of stmts as any[]) {
          const info = s._runSync();
          out.push({ success: true, results: [], meta: { changes: info.changes, duration: 0 } as any });
        }
        sqlite.exec(`RELEASE SAVEPOINT ${name}`);
        return out;
      } catch (e) {
        sqlite.exec(`ROLLBACK TO SAVEPOINT ${name}`);
        sqlite.exec(`RELEASE SAVEPOINT ${name}`);
        throw e;
      }
    },
    async exec(sql: string) {
      sqlite.exec(sql);
      return { count: 1, duration: 0 };
    },
    async dump() {
      return new ArrayBuffer(0);
    },
  } as D1Database;
}

function signInit(userId: number, firstName: string): string {
  const authDate = Math.floor(Date.now() / 1000);
  const user = JSON.stringify({ id: userId, first_name: firstName });
  const secret = createHmac("sha256", "WebAppData").update(TEST_TOKEN).digest();
  const hash = createHmac("sha256", secret).update(`auth_date=${authDate}\nuser=${user}`).digest("hex");
  return `auth_date=${authDate}&user=${encodeURIComponent(user)}&hash=${hash}`;
}

function makeEnv(): Env {
  return {
    DB: makeSqliteD1(),
    AI: {
      async run() {
        return { response: "{}" };
      },
    } as any,
    ASSETS: {
      async fetch(req: Request) {
        const p = new URL(req.url).pathname;
        const rel = p === "/" ? "index.html" : p.endsWith("/") ? `${p.slice(1)}index.html` : p.slice(1);
        const full = join(ROOT_DIR, "public", rel);
        if (existsSync(full)) {
          return new Response(readFileSync(full), { status: 200 });
        }
        return new Response("Not Found", { status: 404 });
      },
    } as any,
    BOT_USERNAME: "hadaiq_home_bot",
    PLATFORM_OWNER_TELEGRAM_ID: "5538711083",
    OFFICIAL_STORE_VIDEOS_FOLDER_ID: "1tnEIdwhCGQ92TLJ9WmWTPk071p8Ssu7E",
    OFFICIAL_STORE_INDEX_FOLDER_ID: "14g4elXzxlOEa6GUcyIF655kk0I2nU1dn",
    TELEGRAM_BOT_TOKEN: TEST_TOKEN,
    TELEGRAM_WEBHOOK_SECRET: TEST_SECRET,
  };
}

function makeCtx() {
  const jobs: Promise<unknown>[] = [];
  return {
    waitUntil(p: Promise<unknown>) {
      jobs.push(p);
    },
    passThroughOnException() {},
    async flush() {
      await Promise.allSettled(jobs);
    },
  };
}

describe("Hadaiq Full-Stack E2E: Smart Telegram Bot Triage + Parent API + Kid App + SW Assets", () => {
  test("1. All Service Worker pre-cached asset paths physically exist on disk", () => {
    const swText = readFileSync(join(ROOT_DIR, "public", "sw.js"), "utf8");
    const assetMatches = swText.match(/["']\/(?:assets|kid)\/[A-Za-z0-9_./-]+["']/g) ?? [];
    expect(assetMatches.length).toBeGreaterThan(15);
    for (const raw of assetMatches) {
      const cleanPath = raw.slice(1, -1);
      const diskPath =
        cleanPath === "/kid/"
          ? join(ROOT_DIR, "public", "kid", "index.html")
          : join(ROOT_DIR, "public", cleanPath.slice(1));
      expect(existsSync(diskPath)).toBe(true);
    }
  });

  test("2. Full Parent -> Kid Pairing -> Store Game Toggle -> Smart Telegram Video/PDF/Image Triage -> Task Alert", async () => {
    const origFetch = globalThis.fetch;
    const outboundTelegramCalls: Array<{ method: string; body: any }> = [];

    globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = typeof input === "string" ? input : input instanceof URL ? input.toString() : input.url;
      if (url.includes("api.telegram.org/bot")) {
        const method = url.split("/").pop() || "";
        const body = init?.body ? JSON.parse(String(init.body)) : {};
        outboundTelegramCalls.push({ method, body });
        return new Response(JSON.stringify({ ok: true, result: { message_id: outboundTelegramCalls.length + 10 } }), {
          status: 200,
        });
      }
      return origFetch(input, init);
    }) as typeof fetch;

    try {
      const env = makeEnv();
      const parent1Init = signInit(5538711083, "عبدالرحمن");
      const parent2Init = signInit(888777666, "وليد");

      const reqApi = async (path: string, method = "GET", body?: unknown, initData?: string, headers?: Record<string, string>) => {
        const ctx = makeCtx();
        const res = await worker.fetch(
          new Request(`https://hadaiq.example${path}`, {
            method,
            headers: {
              "Content-Type": "application/json",
              ...(initData ? { "X-Telegram-Init-Data": initData } : {}),
              ...(headers ?? {}),
            },
            ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
          }),
          env,
          ctx as any,
        );
        await ctx.flush();
        const data: any = await res.json().catch(() => null);
        return { status: res.status, data };
      };

      // A. Parent 1 bootstraps family via Mini App API
      const boot1 = await reqApi("/api/parent/bootstrap", "GET", undefined, parent1Init);
      expect(boot1.status).toBe(200);
      expect(boot1.data.children.length).toBe(1);
      expect(boot1.data.storeCatalog.length).toBe(13);
      const child1Id = boot1.data.children[0].id as string;

      // B. Kid tablet starts pairing via /rpc
      const pairStart = await reqApi("/rpc", "POST", {
        action: "pair_start",
        device: "aabbccdd11223344556677889900ff11",
      });
      expect(pairStart.status).toBe(200);
      expect(pairStart.data.code).toMatch(/^\d{6}$/);

      // C. Parent 2 (different family) tries to view Parent 1's child -> blocked with 404!
      await reqApi("/api/parent/bootstrap", "GET", undefined, parent2Init);
      const crossRead = await reqApi(`/api/parent/children/${child1Id}`, "GET", undefined, parent2Init);
      expect(crossRead.status).toBe(404);

      // D. Parent 1 sends the 6-digit pairing code directly into Telegram Bot chat!
      const whPair = await reqApi(
        "/tg/webhook",
        "POST",
        {
          update_id: 1001,
          message: {
            message_id: 50,
            from: { id: 5538711083, first_name: "عبدالرحمن" },
            chat: { id: 5538711083, type: "private" },
            text: pairStart.data.code,
          },
        },
        undefined,
        { "X-Telegram-Bot-Api-Secret-Token": TEST_SECRET },
      );
      expect(whPair.status).toBe(200);

      // If 1 child auto-linked or button prompted, ensure paired via /api/parent/pair if still waiting
      let pollRes = await reqApi("/rpc", "POST", {
        action: "pair_poll",
        device: "aabbccdd11223344556677889900ff11",
        code: pairStart.data.code,
      });
      if (pollRes.data.status === "waiting") {
        const apiPair = await reqApi("/api/parent/pair", "POST", { childId: child1Id, code: pairStart.data.code }, parent1Init);
        expect(apiPair.status).toBe(200);
        pollRes = await reqApi("/rpc", "POST", {
          action: "pair_poll",
          device: "aabbccdd11223344556677889900ff11",
          code: pairStart.data.code,
        });
      }
      expect(pollRes.data.status).toBe("linked");
      const kidToken = pollRes.data.token as string;
      const settingsFileId = pollRes.data.settings_file_id as string;
      expect(kidToken.length).toBe(43);

      // E. Verify Android Drive.java backward-compatible `/drive/v3/files/:settingsFileId?alt=media`
      const driveCfg = await reqApi(`/drive/v3/files/${settingsFileId}?alt=media`);
      expect(driveCfg.status).toBe(200);
      expect(driveCfg.data.id).toBe(child1Id);
      expect(driveCfg.data.catalog.games.length).toBe(4);
      expect(driveCfg.data.catalog.stories.length).toBe(3);

      // F. Parent sends a Video, an Image, and a PDF Story into Telegram Bot -> Bot smartly classifies each!
      outboundTelegramCalls.length = 0;
      await reqApi(
        "/tg/webhook",
        "POST",
        {
          update_id: 1002,
          message: {
            message_id: 51,
            from: { id: 5538711083, first_name: "عبدالرحمن" },
            chat: { id: 5538711083, type: "private" },
            caption: "تجربة نمو النباتات",
            video: { file_id: "vid_file_123", file_unique_id: "vuniq1", duration: 180, mime_type: "video/mp4" },
          },
        },
        undefined,
        { "X-Telegram-Bot-Api-Secret-Token": TEST_SECRET },
      );
      expect(outboundTelegramCalls.some((c) => c.method === "sendMessage" && JSON.stringify(c.body).includes("قناة"))).toBe(true);

      outboundTelegramCalls.length = 0;
      await reqApi(
        "/tg/webhook",
        "POST",
        {
          update_id: 1003,
          message: {
            message_id: 52,
            from: { id: 5538711083, first_name: "عبدالرحمن" },
            chat: { id: 5538711083, type: "private" },
            document: {
              file_id: "pdf_story_456",
              file_unique_id: "puniq2",
              file_name: "قصة-النخلة-الكريمة.pdf",
              mime_type: "application/pdf",
            },
          },
        },
        undefined,
        { "X-Telegram-Bot-Api-Secret-Token": TEST_SECRET },
      );
      expect(outboundTelegramCalls.some((c) => c.method === "sendMessage" && JSON.stringify(c.body).includes("قصة"))).toBe(true);

      // G. Parent disables Games tab for Child 1 -> Kid config immediately enforces two-layer lock!
      await reqApi(
        `/api/parent/children/${child1Id}`,
        "PATCH",
        { places: { watch: true, stories: true, games: false, seeds: true, channels: true } },
        parent1Init,
      );
      const lockedCfg = await reqApi("/rpc", "POST", { action: "child_config", token: kidToken });
      expect(lockedCfg.data.config.places.games).toBe(false);
      expect(lockedCfg.data.config.catalog.games.length).toBe(0);

      // H. Child completes a daily task offline & flushes `events` -> Parent receives instant Telegram alert!
      const task0 = lockedCfg.data.config.tasks[0].id as string;
      outboundTelegramCalls.length = 0;
      const evRes = await reqApi("/rpc", "POST", {
        action: "events",
        token: kidToken,
        events: [{ id: "ev_kid_task_001", t: new Date().toISOString(), type: "task_done", task: task0 }],
      });
      expect(evRes.status).toBe(200);
      expect(evRes.data.accepted).toBe(1);
      expect(outboundTelegramCalls.some((c) => c.method === "sendMessage" && JSON.stringify(c.body).includes("مهمة"))).toBe(true);
    } finally {
      globalThis.fetch = origFetch;
    }
  });

  test("3. Blind-Audit Hardening: Signed Media Auth + Range Proxy + Closed Drive Proxy + Dual Case Bootstrap", async () => {
    const origFetch = globalThis.fetch;
    globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = typeof input === "string" ? input : input instanceof URL ? input.toString() : input.url;
      if (url.includes("api.telegram.org/bot") && url.endsWith("/getFile")) {
        return new Response(
          JSON.stringify({
            ok: true,
            result: { file_id: "tg_vid_99", file_unique_id: "u99", file_size: 1024, file_path: "videos/sample.mp4" },
          }),
          { status: 200 },
        );
      }
      if (url.includes("api.telegram.org/file/bot")) {
        const range = new Headers(init?.headers).get("Range");
        if (range === "bytes=0-3") {
          return new Response(new Uint8Array([0, 0, 0, 24]), {
            status: 206,
            headers: {
              "content-type": "video/mp4",
              "content-range": "bytes 0-3/1024",
              "content-length": "4",
            },
          });
        }
        return new Response(new Uint8Array(16), {
          status: 200,
          headers: { "content-type": "video/mp4", "content-length": "16" },
        });
      }
      return origFetch(input, init);
    }) as typeof fetch;

    try {
      const env = makeEnv();
      const parentInit = signInit(5538711083, "عبدالرحمن");
      const callWorker = async (path: string, method = "GET", body?: unknown, headers?: Record<string, string>) => {
        const ctx = makeCtx();
        const res = await worker.fetch(
          new Request(`https://hadaiq.example${path}`, {
            method,
            headers: {
              ...(body !== undefined ? { "Content-Type": "application/json" } : {}),
              ...(headers ?? {}),
            },
            ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
          }),
          env,
          ctx as any,
        );
        await ctx.flush();
        return res;
      };

      // 1. Bootstrap returns both snake_case and camelCase keys
      const bootRes = await callWorker("/api/parent/bootstrap", "GET", undefined, {
        "X-Telegram-Init-Data": parentInit,
      });
      const boot = (await bootRes.json()) as any;
      expect(boot.ok).toBe(true);
      expect("drive_root_folder_id" in boot.family).toBe(true);
      expect("driveRootFolderId" in boot.family).toBe(true);
      expect(boot.storeCatalog[0].item_kind).toBe(boot.storeCatalog[0].itemKind);
      expect(boot.storeCatalog[0].cover_url).toBe(boot.storeCatalog[0].coverUrl);

      const child = boot.children[0];
      // Unpaired child settings_file_id must reject anonymous access with 403
      const unpairedCfgRes = await callWorker(`/drive/v3/files/${child.settingsFileId}?alt=media`);
      expect(unpairedCfgRes.status).toBe(403);

      // Arbitrary unlisted Drive file ID must be blocked with 403 (no open proxy)
      const arbitraryDriveRes = await callWorker("/drive/v3/files/1ArbitraryUnlistedFileId999999?alt=media");
      expect(arbitraryDriveRes.status).toBe(403);

      // Malformed Drive URL in /api/parent/library-item returns 400
      const badDriveItemRes = await callWorker(
        "/api/parent/library-item",
        "POST",
        { itemKind: "VIDEO", title: "مقطع", driveUrlOrId: "https://evil.example/not-drive" },
        { "X-Telegram-Init-Data": parentInit },
      );
      expect(badDriveItemRes.status).toBe(400);

      // Insert a Telegram-backed family video & pair a kid device to retrieve its signed URL
      const { addFamilyMediaItem } = await import("../src/core/family-service");
      const added = await addFamilyMediaItem(env.DB, boot.family.id, {
        itemKind: "VIDEO",
        title: "فيديو العلوم الممتع",
        sourceMode: "TELEGRAM_FILE",
        telegramFileId: "tg_vid_99",
        mimeType: "video/mp4",
        enableForAllChildren: true,
      });

      // Unsigned media fetch -> 403
      const unsignedMedia = await callWorker(`/api/media/telegram/${added.itemId}`);
      expect(unsignedMedia.status).toBe(403);

      // Pair kid device and verify signed streamUrl works with 206 Range forwarding
      const ps = await (await callWorker("/rpc", "POST", { action: "pair_start", device: "device_audit_test_12345" })).json() as any;
      await callWorker(
        "/api/parent/pair",
        "POST",
        { childId: child.id, code: ps.code },
        { "X-Telegram-Init-Data": parentInit },
      );
      const pp = await (await callWorker("/rpc", "POST", { action: "pair_poll", device: "device_audit_test_12345", code: ps.code })).json() as any;
      const cc = await (await callWorker("/rpc", "POST", { action: "child_config", token: pp.token })).json() as any;
      const vid = cc.config.catalog.videos.find((v: any) => v.id === added.itemId);
      expect(vid).toBeTruthy();
      expect(vid.streamUrl).toContain("?sig=");

      const signedPath = new URL(vid.streamUrl).pathname + new URL(vid.streamUrl).search;
      const rangeMedia = await callWorker(signedPath, "GET", undefined, { Range: "bytes=0-3" });
      expect(rangeMedia.status).toBe(206);
      expect(rangeMedia.headers.get("Content-Range")).toBe("bytes 0-3/1024");
    } finally {
      globalThis.fetch = origFetch;
    }
  });

  test("4. Telegram Bot: 4-Gate Store, TASK_PACK Install/Uninstall ALL, HDQ- Share Code Flow, Owner Review & APK Button", async () => {
    const origFetch = globalThis.fetch;
    const outboundCalls: Array<{ method: string; body: any }> = [];

    globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = typeof input === "string" ? input : input instanceof URL ? input.toString() : input.url;
      if (url.includes("api.telegram.org/bot")) {
        const method = url.split("/").pop() || "";
        const body = init?.body ? JSON.parse(String(init.body)) : {};
        outboundCalls.push({ method, body });
        return new Response(JSON.stringify({ ok: true, result: { message_id: outboundCalls.length + 100 } }), {
          status: 200,
        });
      }
      return origFetch(input, init);
    }) as typeof fetch;

    try {
      const env = makeEnv();
      const parent1Init = signInit(5538711083, "عبدالرحمن");
      const parent2Init = signInit(888777666, "وليد");
      let updateSeq = 2000;

      const sendWebhook = async (payload: Record<string, unknown>, targetEnv = env) => {
        const ctx = makeCtx();
        const res = await worker.fetch(
          new Request("https://hadaiq.example/tg/webhook", {
            method: "POST",
            headers: {
              "Content-Type": "application/json",
              "X-Telegram-Bot-Api-Secret-Token": TEST_SECRET,
            },
            body: JSON.stringify({ update_id: ++updateSeq, ...payload }),
          }),
          targetEnv,
          ctx as any,
        );
        await ctx.flush();
        expect(res.status).toBe(200);
      };

      const callApi = async (path: string, method = "GET", body?: unknown, initData?: string) => {
        const ctx = makeCtx();
        const res = await worker.fetch(
          new Request(`https://hadaiq.example${path}`, {
            method,
            headers: {
              "Content-Type": "application/json",
              ...(initData ? { "X-Telegram-Init-Data": initData } : {}),
            },
            ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
          }),
          env,
          ctx as any,
        );
        await ctx.flush();
        return { status: res.status, data: (await res.json().catch(() => null)) as any };
      };

      // Bootstrap Parent 1 with 2 children & Parent 2 with 1 child
      const boot1 = await callApi("/api/parent/bootstrap", "GET", undefined, parent1Init);
      const child1Id = boot1.data.children[0].id as string;
      const addedChild = await callApi(
        "/api/parent/children",
        "POST",
        { name: "سارة", color: "#5EC59C" },
        parent1Init,
      );
      expect(addedChild.status).toBe(200);
      const child2Id = addedChild.data.child.id as string;
      await callApi("/api/parent/bootstrap", "GET", undefined, parent2Init);

      // A. /kidlink without GITHUB_REPO has NO raw URL or GitHub Releases jargon, includes direct button + back button
      outboundCalls.length = 0;
      await sendWebhook({
        message: {
          message_id: 201,
          from: { id: 5538711083, first_name: "عبدالرحمن" },
          chat: { id: 5538711083, type: "private" },
          text: "/kidlink",
        },
      });
      const kidlinkNoRepo = outboundCalls.find((c) => c.method === "sendMessage");
      expect(kidlinkNoRepo?.body?.text).not.toContain("https://");
      expect(kidlinkNoRepo?.body?.text).not.toContain("GitHub Releases");
      const kidlinkNoRepoMarkup = JSON.stringify(kidlinkNoRepo?.body?.reply_markup || {});
      expect(kidlinkNoRepoMarkup).toContain("https://hadaiq.example/install");
      expect(kidlinkNoRepoMarkup).toContain("menu:home");

      // A2. /start and /kidlink WITH GITHUB_REPO include direct Android app URL button
      const envWithRepo: Env = { ...env, GITHUB_REPO: "abdulrahman/hadaiq" };
      outboundCalls.length = 0;
      await sendWebhook(
        {
          message: {
            message_id: 202,
            from: { id: 5538711083, first_name: "عبدالرحمن" },
            chat: { id: 5538711083, type: "private" },
            text: "/start",
          },
        },
        envWithRepo,
      );
      const startButtons = JSON.stringify(outboundCalls.find((c) => c.method === "sendMessage")?.body?.reply_markup || {});
      expect(startButtons).toContain("تطبيق أندرويد");
      expect(startButtons).toContain("https://github.com/abdulrahman/hadaiq/releases/latest/download/hadaiq-kid.apk");

      // B. 4-Gate Store (/store) -> opens 4 category gates -> TASK_PACK gate -> Install ALL & Uninstall ALL
      outboundCalls.length = 0;
      await sendWebhook({
        message: {
          message_id: 203,
          from: { id: 5538711083, first_name: "عبدالرحمن" },
          chat: { id: 5538711083, type: "private" },
          text: "/store",
        },
      });
      const storeMsg = outboundCalls.find((c) => c.method === "sendMessage");
      const storeJson = JSON.stringify(storeMsg?.body || {});
      expect(storeJson).toContain("القنوات والمقاطع");
      expect(storeJson).toContain("الكتب والقصص");
      expect(storeJson).toContain("الألعاب");
      expect(storeJson).toContain("مجموعات المهام");

      // Open TASK_PACK gate
      outboundCalls.length = 0;
      await sendWebhook({
        callback_query: {
          id: "cb_gate_tsk",
          from: { id: 5538711083, first_name: "عبدالرحمن" },
          message: { message_id: 300, chat: { id: 5538711083, type: "private" }, date: 0 },
          chat_instance: "ci1",
          data: `stcat:${child1Id}:tsk:0`,
        },
      });
      const tskView = JSON.stringify(outboundCalls.find((c) => c.method === "editMessageText")?.body || {});
      expect(tskView).toContain("pack_tasks_azkar");
      expect(tskView).toContain("تثبيت للجميع");
      expect(tskView).toContain("إزالة من الجميع");

      // Install pack_tasks_azkar for ALL children via bot button
      outboundCalls.length = 0;
      await sendWebhook({
        callback_query: {
          id: "cb_sta_azkar",
          from: { id: 5538711083, first_name: "عبدالرحمن" },
          message: { message_id: 300, chat: { id: 5538711083, type: "private" }, date: 0 },
          chat_instance: "ci1",
          data: `sta:${child1Id}:tsk:0:pack_tasks_azkar`,
        },
      });
      const cbAck = outboundCalls.find((c) => c.method === "answerCallbackQuery");
      expect(cbAck?.body?.text).toContain("جميع الأطفال");

      const c1After = await callApi(`/api/parent/children/${child1Id}`, "GET", undefined, parent1Init);
      const c2After = await callApi(`/api/parent/children/${child2Id}`, "GET", undefined, parent1Init);
      expect(c1After.data.child.tasks.some((t: any) => t.id === "azkar_salah")).toBe(true);
      expect(c2After.data.child.tasks.some((t: any) => t.id === "azkar_salah")).toBe(true);

      // Uninstall pack_tasks_azkar from ALL children via bot button
      await sendWebhook({
        callback_query: {
          id: "cb_stu_azkar",
          from: { id: 5538711083, first_name: "عبدالرحمن" },
          message: { message_id: 300, chat: { id: 5538711083, type: "private" }, date: 0 },
          chat_instance: "ci1",
          data: `stu:${child1Id}:tsk:0:pack_tasks_azkar`,
        },
      });

      // C. Decentralized Family Sharing: /share -> create share code -> Parent 2 sends HDQ-XXXX -> imports -> Parent 1 submits for review -> Non-owner rejected -> Owner approves
      outboundCalls.length = 0;
      await sendWebhook({
        message: {
          message_id: 204,
          from: { id: 5538711083, first_name: "عبدالرحمن" },
          chat: { id: 5538711083, type: "private" },
          text: "/share",
        },
      });
      const shareHomeJson = JSON.stringify(outboundCalls.find((c) => c.method === "sendMessage")?.body || {});
      expect(shareHomeJson).toContain("مشاركة عائلية");
      expect(shareHomeJson).toContain("استيراد رمز مشاركة");

      // Parent 1 creates a TASK_PACK share for child1
      outboundCalls.length = 0;
      await sendWebhook({
        callback_query: {
          id: "cb_shmk_t",
          from: { id: 5538711083, first_name: "عبدالرحمن" },
          message: { message_id: 301, chat: { id: 5538711083, type: "private" }, date: 0 },
          chat_instance: "ci1",
          data: `shmk:t:${child1Id}`,
        },
      });
      const createdShareEdit = outboundCalls.find((c) => c.method === "editMessageText");
      const createdShareText = String(createdShareEdit?.body?.text || "");
      const codeMatch = createdShareText.match(/HDQ-[A-Z0-9]{4,8}/);
      expect(codeMatch).toBeTruthy();
      const shareCode = codeMatch![0];
      const shareMarkupStr = JSON.stringify(createdShareEdit?.body?.reply_markup || {});
      expect(shareMarkupStr).toContain("اقتراح للمتجر الرسمي");
      const shsubMatch = shareMarkupStr.match(/shsub:(fsp_[a-z0-9]+)/);
      expect(shsubMatch).toBeTruthy();
      const shareId = shsubMatch![1];

      // Parent 2 sends HDQ-XXXX directly in chat
      outboundCalls.length = 0;
      await sendWebhook({
        message: {
          message_id: 205,
          from: { id: 888777666, first_name: "وليد" },
          chat: { id: 888777666, type: "private" },
          text: shareCode,
        },
      });
      const previewMsg = outboundCalls.find((c) => c.method === "sendMessage");
      expect(previewMsg?.body?.text).toContain("مشاركة عائلية من: عبدالرحمن — ليست من المتجر الرسمي");
      const previewMarkup = JSON.stringify(previewMsg?.body?.reply_markup || {});
      expect(previewMarkup).toContain("تثبيت للجميع");
      expect(previewMarkup).toContain("تجاهل");

      // Parent 2 imports share pack via inline button
      outboundCalls.length = 0;
      await sendWebhook({
        callback_query: {
          id: "cb_shimp_all",
          from: { id: 888777666, first_name: "وليد" },
          message: { message_id: 302, chat: { id: 888777666, type: "private" }, date: 0 },
          chat_instance: "ci2",
          data: `shimp:${shareCode}:ALL`,
        },
      });
      const importedEdit = outboundCalls.find((c) => c.method === "editMessageText");
      expect(importedEdit?.body?.text).toContain("تم تثبيت");
      expect(importedEdit?.body?.text).toContain("ليست من المتجر الرسمي");

      // Parent 1 submits share pack for official store review -> notifies PLATFORM_OWNER_TELEGRAM_ID
      outboundCalls.length = 0;
      await sendWebhook({
        callback_query: {
          id: "cb_shsub",
          from: { id: 5538711083, first_name: "عبدالرحمن" },
          message: { message_id: 301, chat: { id: 5538711083, type: "private" }, date: 0 },
          chat_instance: "ci1",
          data: `shsub:${shareId}`,
        },
      });
      const ownerNotify = outboundCalls.find(
        (c) => c.method === "sendMessage" && String(c.body?.chat_id) === "5538711083",
      );
      expect(ownerNotify).toBeTruthy();
      const ownerMarkupStr = JSON.stringify(ownerNotify?.body?.reply_markup || {});
      expect(ownerMarkupStr).toContain(`own_app:${shareId}`);
      expect(ownerMarkupStr).toContain(`own_rej:${shareId}`);
      expect(ownerMarkupStr).toContain("اعتماد في المتجر العام");

      // Non-owner (888777666) tries own_app -> strictly rejected
      outboundCalls.length = 0;
      await sendWebhook({
        callback_query: {
          id: "cb_own_spoof",
          from: { id: 888777666, first_name: "وليد" },
          message: { message_id: 303, chat: { id: 888777666, type: "private" }, date: 0 },
          chat_instance: "ci2",
          data: `own_app:${shareId}`,
        },
      });
      const spoofAns = outboundCalls.find((c) => c.method === "answerCallbackQuery");
      expect(spoofAns?.body?.show_alert).toBe(true);
      expect(spoofAns?.body?.text).toContain("لمالك المنصة فقط");

      // Owner (5538711083) approves via own_app -> promoted to official store_catalog
      outboundCalls.length = 0;
      await sendWebhook({
        callback_query: {
          id: "cb_own_approve",
          from: { id: 5538711083, first_name: "عبدالرحمن" },
          message: { message_id: 304, chat: { id: 5538711083, type: "private" }, date: 0 },
          chat_instance: "ci1",
          data: `own_app:${shareId}`,
        },
      });
      const ownerApprovedEdit = outboundCalls.find((c) => c.method === "editMessageText");
      expect(ownerApprovedEdit?.body?.text).toContain(`community_${shareId}`);

      const bootAfterApprove = await callApi("/api/parent/bootstrap", "GET", undefined, parent2Init);
      expect(bootAfterApprove.data.storeCatalog.some((s: any) => s.id === `community_${shareId}`)).toBe(true);
    } finally {
      globalThis.fetch = origFetch;
    }
  });

  test("5. Interactive Bot Widget: In-Place editMessageText, Colored Buttons, Universal Back & Child Add/Rename/Delete", async () => {
    const origFetch = globalThis.fetch;
    const outboundCalls: Array<{ method: string; body: any }> = [];
    globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = typeof input === "string" ? input : input instanceof URL ? input.toString() : input.url;
      if (url.includes("api.telegram.org/bot")) {
        const method = url.split("/").pop() || "";
        const body = init?.body ? JSON.parse(String(init.body)) : {};
        outboundCalls.push({ method, body });
        return new Response(JSON.stringify({ ok: true, result: { message_id: 777 } }), {
          status: 200,
        });
      }
      return origFetch(input, init);
    }) as typeof fetch;

    try {
      const env = makeEnv();
      const parentInit = signInit(5538711083, "عبدالرحمن");
      let updateSeq = 9000;

      const sendWebhook = async (payload: Record<string, unknown>) => {
        const ctx = makeCtx();
        const res = await worker.fetch(
          new Request("https://hadaiq.example/tg/webhook", {
            method: "POST",
            headers: {
              "Content-Type": "application/json",
              "X-Telegram-Bot-Api-Secret-Token": TEST_SECRET,
            },
            body: JSON.stringify({ update_id: ++updateSeq, ...payload }),
          }),
          env,
          ctx as any,
        );
        await ctx.flush();
        expect(res.status).toBe(200);
      };

      const callApi = async (path: string, method = "GET", body?: unknown) => {
        const ctx = makeCtx();
        const res = await worker.fetch(
          new Request(`https://hadaiq.example${path}`, {
            method,
            headers: {
              "Content-Type": "application/json",
              "X-Telegram-Init-Data": parentInit,
            },
            ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
          }),
          env,
          ctx as any,
        );
        await ctx.flush();
        return { status: res.status, data: (await res.json().catch(() => null)) as any };
      };

      // Bootstrap family first so parent has 1 starter child
      const boot0 = await callApi("/api/parent/bootstrap");
      expect(boot0.status).toBe(200);

      // 1. child:list renders in-place via editMessageText with colored primary button and menu:home back
      outboundCalls.length = 0;
      await sendWebhook({
        callback_query: {
          id: "cb_child_list",
          from: { id: 5538711083, first_name: "عبدالرحمن" },
          message: { message_id: 500, chat: { id: 5538711083, type: "private" }, date: 0 },
          chat_instance: "ci_w",
          data: "child:list",
        },
      });
      const listEdit = outboundCalls.find((c) => c.method === "editMessageText");
      expect(listEdit).toBeTruthy();
      expect(outboundCalls.some((c) => c.method === "sendMessage")).toBe(false);
      const listMarkup = JSON.stringify(listEdit?.body?.reply_markup || {});
      expect(listMarkup).toContain('"callback_data":"child:add"');
      expect(listMarkup).toContain('"style":"primary"');
      expect(listMarkup).toContain('"callback_data":"menu:home"');

      // 2. child:add prompts for name in-place -> parent sends "خالد" -> child created as "خالد"
      outboundCalls.length = 0;
      await sendWebhook({
        callback_query: {
          id: "cb_child_add",
          from: { id: 5538711083, first_name: "عبدالرحمن" },
          message: { message_id: 500, chat: { id: 5538711083, type: "private" }, date: 0 },
          chat_instance: "ci_w",
          data: "child:add",
        },
      });
      const addPrompt = outboundCalls.find((c) => c.method === "editMessageText");
      expect(addPrompt?.body?.text).toContain("اكتب اسم الطفل الجديد");
      expect(JSON.stringify(addPrompt?.body?.reply_markup || {})).toContain("child:cancel");

      outboundCalls.length = 0;
      await sendWebhook({
        message: {
          message_id: 501,
          from: { id: 5538711083, first_name: "عبدالرحمن" },
          chat: { id: 5538711083, type: "private" },
          text: "خالد",
        },
      });
      const createdMsg = outboundCalls.find((c) => c.method === "sendMessage");
      expect(createdMsg?.body?.text).toContain("خالد");
      const bootAfterAdd = await callApi("/api/parent/bootstrap");
      const khalid = bootAfterAdd.data.children.find((c: any) => c.name === "خالد");
      expect(khalid).toBeTruthy();
      const khalidId = khalid.id as string;

      // 3. child:ren:<id> -> parent sends "خالد البطل" -> renamed cleanly
      outboundCalls.length = 0;
      await sendWebhook({
        callback_query: {
          id: "cb_child_ren",
          from: { id: 5538711083, first_name: "عبدالرحمن" },
          message: { message_id: 502, chat: { id: 5538711083, type: "private" }, date: 0 },
          chat_instance: "ci_w",
          data: `child:ren:${khalidId}`,
        },
      });
      expect(outboundCalls.find((c) => c.method === "editMessageText")?.body?.text).toContain("اكتب الاسم الجديد");

      outboundCalls.length = 0;
      await sendWebhook({
        message: {
          message_id: 503,
          from: { id: 5538711083, first_name: "عبدالرحمن" },
          chat: { id: 5538711083, type: "private" },
          text: "خالد البطل",
        },
      });
      const bootAfterRen = await callApi("/api/parent/bootstrap");
      const khalidRenamed = bootAfterRen.data.children.find((c: any) => c.id === khalidId);
      expect(khalidRenamed?.name).toBe("خالد البطل");
      const renamedSend = outboundCalls.find((c) => c.method === "sendMessage");
      const renamedMarkup = JSON.stringify(renamedSend?.body?.reply_markup || {});
      expect(renamedMarkup).toContain('"style":"success"');
      expect(renamedMarkup).toContain('"style":"danger"');

      // 4. kidlink callback uses editMessageText, has NO raw https:// URL in text, and includes menu:home back button
      outboundCalls.length = 0;
      await sendWebhook({
        callback_query: {
          id: "cb_kidlink_widget",
          from: { id: 5538711083, first_name: "عبدالرحمن" },
          message: { message_id: 504, chat: { id: 5538711083, type: "private" }, date: 0 },
          chat_instance: "ci_w",
          data: "kidlink",
        },
      });
      const kidlinkEdit = outboundCalls.find((c) => c.method === "editMessageText");
      expect(kidlinkEdit).toBeTruthy();
      expect(outboundCalls.some((c) => c.method === "sendMessage")).toBe(false);
      expect(kidlinkEdit?.body?.text).not.toContain("https://");
      const kidlinkMarkup = JSON.stringify(kidlinkEdit?.body?.reply_markup || {});
      expect(kidlinkMarkup).toContain('"callback_data":"menu:home"');
      expect(kidlinkMarkup).toContain('"style":"primary"');

      // 5. child:del:<id> -> danger confirmation -> child:delok:<id> deletes child cleanly
      outboundCalls.length = 0;
      await sendWebhook({
        callback_query: {
          id: "cb_child_del",
          from: { id: 5538711083, first_name: "عبدالرحمن" },
          message: { message_id: 505, chat: { id: 5538711083, type: "private" }, date: 0 },
          chat_instance: "ci_w",
          data: `child:del:${khalidId}`,
        },
      });
      const delConfirm = outboundCalls.find((c) => c.method === "editMessageText");
      expect(delConfirm?.body?.text).toContain("تأكيد حذف");
      const delMarkup = JSON.stringify(delConfirm?.body?.reply_markup || {});
      expect(delMarkup).toContain(`child:delok:${khalidId}`);
      expect(delMarkup).toContain('"style":"danger"');

      outboundCalls.length = 0;
      await sendWebhook({
        callback_query: {
          id: "cb_child_delok",
          from: { id: 5538711083, first_name: "عبدالرحمن" },
          message: { message_id: 505, chat: { id: 5538711083, type: "private" }, date: 0 },
          chat_instance: "ci_w",
          data: `child:delok:${khalidId}`,
        },
      });
      expect(outboundCalls.find((c) => c.method === "editMessageText")).toBeTruthy();
      const bootAfterDel = await callApi("/api/parent/bootstrap");
      expect(bootAfterDel.data.children.some((c: any) => c.id === khalidId)).toBe(false);
    } finally {
      globalThis.fetch = origFetch;
    }
  });
});
