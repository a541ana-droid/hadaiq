import {
  checkAndRecordRateLimit,
  riyadhNow,
  sha256Hex,
  timingSafeEqualHex,
  verifyTelegramInitData,
} from "./core/crypto";
import {
  addFamilyMediaItem,
  buildChildConfigBySettingsFileId,
  computeFamilyMediaSig,
  confirmChildTaskToday,
  createChildProfile,
  createFamilySharePack,
  deleteChildProfile,
  ensureFamilyForParent,
  FamilyServiceError,
  getFamilyChild,
  getFamilySharePackByCode,
  handleKidRpcAction,
  importFamilySharePack,
  installStoreItem,
  linkKidDeviceByCode,
  listFamilyChannels,
  listFamilyChildren,
  listFamilySharePacks,
  listPendingShareSubmissions,
  listRecentChildEvents,
  listStoreAndFamilyLibraryForChild,
  reviewOfficialStoreSubmission,
  safeJsonParse,
  sanitizeSafeUrl,
  sanitizeSharePayload,
  setChildItemPermission,
  submitSharePackForOfficialReview,
  uninstallStoreItem,
  unlinkKidDevice,
  updateChildProfile,
} from "./core/family-service";
import { ensureOfficialStoreSeeded } from "./core/store-seed";
import {
  buildGoogleDrivePublicDownloadUrl,
  parseGoogleDriveIdFromInput,
  syncFamilyDriveFolder,
} from "./drive/connector";
import {
  configureHadaiqBotProfile,
  downloadTelegramFile,
  tgCall,
} from "./telegram/api";
import {
  handleTelegramUpdate,
  notifyParentsOfTaskDone,
} from "./telegram/bot";
import type { Env } from "./types";

const CORS_HEADERS: Record<string, string> = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, POST, PATCH, DELETE, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type, Authorization, X-Telegram-Init-Data, Range",
  "Access-Control-Expose-Headers": "Date, Content-Range, Accept-Ranges, Content-Length",
};

function json(data: unknown, status = 200, extra: Record<string, string> = {}): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "no-store",
      Date: new Date().toUTCString(),
      ...CORS_HEADERS,
      ...extra,
    },
  });
}

function errJson(status: number, code: string, message: string): Response {
  return json({ ok: false, error: code, message }, status);
}

async function isAllowedDriveFileId(db: D1Database, fileId: string): Promise<boolean> {
  const row = await db
    .prepare(
      `SELECT 1 AS ok FROM family_items WHERE drive_file_id = ?1
       UNION
       SELECT 1 AS ok FROM store_catalog
       WHERE drive_file_id = ?1 OR drive_folder_id = ?1 OR instr(payload_json, ?1) > 0
       LIMIT 1`,
    )
    .bind(fileId)
    .first<{ ok: number }>();
  return Boolean(row);
}

async function proxyGoogleDriveBytes(fileId: string, req: Request, env: Env): Promise<Response> {
  const range = req.headers.get("range");
  const reqHeaders = range ? { Range: range } : undefined;

  if (env.GOOGLE_DRIVE_API_KEY) {
    const gRes = await fetch(
      `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(fileId)}?alt=media&key=${encodeURIComponent(env.GOOGLE_DRIVE_API_KEY)}`,
      { headers: reqHeaders },
    );
    if (gRes.ok || gRes.status === 206) {
      const headers = new Headers(CORS_HEADERS);
      const ct = gRes.headers.get("content-type");
      const cr = gRes.headers.get("content-range");
      const cl = gRes.headers.get("content-length");
      if (ct) headers.set("Content-Type", ct);
      if (cr) headers.set("Content-Range", cr);
      if (cl) headers.set("Content-Length", cl);
      headers.set("Accept-Ranges", "bytes");
      headers.set("Cache-Control", "public, max-age=86400");
      return new Response(gRes.body, { status: gRes.status, headers });
    }
  }

  const publicUrl = buildGoogleDrivePublicDownloadUrl(fileId);
  try {
    const pubRes = await fetch(publicUrl, {
      method: "GET",
      headers: reqHeaders,
      redirect: "follow",
    });
    const ct = pubRes.headers.get("content-type") || "";
    if ((pubRes.ok || pubRes.status === 206) && !ct.toLowerCase().includes("text/html")) {
      const headers = new Headers(CORS_HEADERS);
      if (ct) headers.set("Content-Type", ct);
      const cr = pubRes.headers.get("content-range");
      const cl = pubRes.headers.get("content-length");
      if (cr) headers.set("Content-Range", cr);
      if (cl) headers.set("Content-Length", cl);
      headers.set("Accept-Ranges", "bytes");
      headers.set("Cache-Control", "public, max-age=86400");
      return new Response(pubRes.body, { status: pubRes.status, headers });
    }
  } catch {
    // Fall back to direct redirect below if upstream fetch fails
  }

  return Response.redirect(publicUrl, 302);
}

interface AuthenticatedParent {
  telegramUserId: number;
  displayName: string;
  familyId: string;
  familyTitle: string;
}

async function authenticateParent(
  req: Request,
  env: Env,
): Promise<AuthenticatedParent | Response> {
  const url = new URL(req.url);
  const initDataRaw =
    req.headers.get("x-telegram-init-data") ??
    url.searchParams.get("initData") ??
    "";

  // Local test harness strictly on localhost when ALLOW_LOCAL_DEV === "1"
  const isLocal = url.hostname === "localhost" || url.hostname === "127.0.0.1";
  if (isLocal && initDataRaw.startsWith("dev_user=") && (env as any).ALLOW_LOCAL_DEV === "1") {
    const uid = Number(initDataRaw.slice("dev_user=".length).trim());
    if (!Number.isSafeInteger(uid) || uid <= 0) {
      return errJson(401, "BAD_DEV_USER", "معرف تجريبي غير صالح.");
    }
    const fam = await ensureFamilyForParent(env.DB, env, { id: uid, first_name: "ولي الأمر" });
    return {
      telegramUserId: uid,
      displayName: "ولي الأمر",
      familyId: fam.familyId,
      familyTitle: fam.familyTitle,
    };
  }

  if (!initDataRaw) {
    return errJson(
      401,
      "AUTH_REQUIRED",
      "يرجى فتح بوابة ولي الأمر من داخل بوت تيليجرام الرسمي (@hadaiq_home_bot).",
    );
  }

  const verified = await verifyTelegramInitData(initDataRaw, env.TELEGRAM_BOT_TOKEN, 86400);
  if (!verified.ok || !verified.user) {
    return errJson(401, "INVALID_INIT_DATA", "تعذر التحقق من جلسة تيليجرام؛ أعد فتح البوابة من البوت.");
  }

  const fam = await ensureFamilyForParent(env.DB, env, {
    id: verified.user.id,
    first_name: verified.user.first_name || "ولي الأمر",
  });

  return {
    telegramUserId: verified.user.id,
    displayName: verified.user.first_name || "ولي الأمر",
    familyId: fam.familyId,
    familyTitle: fam.familyTitle,
  };
}

export default {
  async fetch(req: Request, env: Env, ctx: ExecutionContext): Promise<Response> {
    const url = new URL(req.url);
    const path = url.pathname;
    const appOrigin = `${url.protocol}//${url.host}`;

    if (req.method === "OPTIONS") {
      return new Response(null, { status: 204, headers: CORS_HEADERS });
    }

    try {
      // 1. Public Health Check & App Info
      if (path === "/api/health") {
        return json({ ok: true, service: "hadaiq-family-os", version: "2.0.0" });
      }

      if (path === "/api/public/app-info" && req.method === "GET") {
        const githubRepo = (env.GITHUB_REPO || "").trim();
        const repoBase = githubRepo
          ? githubRepo.startsWith("https://") || githubRepo.startsWith("http://")
            ? githubRepo.replace(/\/+$/, "")
            : `https://github.com/${githubRepo.replace(/^\/+|\/+$/g, "")}`
          : "";
        const apkUrl = repoBase
          ? `${repoBase}/releases/latest/download/hadaiq-kid.apk`
          : "";
        return json({
          ok: true,
          apkUrl,
          githubRepo,
          botUsername: (env.BOT_USERNAME || "hadaiq_home_bot").trim(),
        });
      }

      // 2. Telegram Bot Webhook (`/tg/webhook`)
      if (path === "/tg/webhook") {
        if (req.method !== "POST") return errJson(405, "METHOD_NOT_ALLOWED", "POST only");
        const provided = req.headers.get("x-telegram-bot-api-secret-token") ?? "";
        const expected = env.TELEGRAM_WEBHOOK_SECRET ?? "";
        if (!provided || !expected) return errJson(403, "FORBIDDEN", "Invalid webhook secret");
        const [h1, h2] = await Promise.all([sha256Hex(provided), sha256Hex(expected)]);
        if (!timingSafeEqualHex(h1, h2)) return errJson(403, "FORBIDDEN", "Invalid webhook secret");

        const update = (await req.json().catch(() => null)) as any;
        if (!update || typeof update.update_id !== "number") {
          return errJson(400, "BAD_UPDATE", "Invalid Telegram update");
        }

        await ensureOfficialStoreSeeded(env.DB, env);
        ctx.waitUntil(
          handleTelegramUpdate(env, update, appOrigin).catch((err) => {
            console.error("hadaiq_tg_error", err instanceof Error ? err.message : String(err));
          }),
        );
        return json({ ok: true });
      }

      // 3. Kid Device & Android Backward-Compatible RPC (`POST /rpc`)
      if (path === "/rpc" && req.method === "POST") {
        await ensureOfficialStoreSeeded(env.DB, env);
        const body = (await req.json().catch(() => ({}))) as Record<string, unknown>;
        const clientIp = req.headers.get("cf-connecting-ip") ?? "local";
        const rpcRes = (await handleKidRpcAction(env.DB, body, { appOrigin, clientIp })) as any;

        if (rpcRes?.ok && Array.isArray(rpcRes.notifyParents) && rpcRes.notifyParents.length > 0) {
          const notifications = rpcRes.notifyParents;
          ctx.waitUntil(
            notifyParentsOfTaskDone(env, notifications, appOrigin).catch((err) => {
              console.error("notify_parents_err", err instanceof Error ? err.message : String(err));
            }),
          );
        }

        // Strip internal notifyParents field before returning to kid device
        if (rpcRes && typeof rpcRes === "object" && "notifyParents" in rpcRes) {
          const { notifyParents: _ignored, ...clean } = rpcRes;
          return json(clean);
        }
        return json(rpcRes);
      }

      // 4. Android `Drive.java` & Direct Google Drive Media Route (`/drive/v3/files/:fileId`)
      const driveMatch = path.match(/^\/drive\/v3\/files\/([^/]+)$/);
      if (driveMatch && req.method === "GET") {
        const fileId = decodeURIComponent(driveMatch[1]);
        const isAltMedia = url.searchParams.get("alt") === "media";

        // 4A. Child settings JSON (`cfg_...`) — only accessible while at least 1 device is linked
        if (fileId.startsWith("cfg_")) {
          const cfg = await buildChildConfigBySettingsFileId(env.DB, fileId, appOrigin);
          if (!cfg) return errJson(404, "NOT_FOUND", "ملف إعدادات الطفل غير موجود.");
          if (!cfg.paired) {
            return errJson(403, "UNPAIRED_CHILD", "لا توجد أجهزة مرتبطة بملف هذا الطفل حالياً.");
          }
          if (isAltMedia) {
            return json(cfg);
          }
          return json({
            id: fileId,
            name: `child-${cfg.id}.json`,
            modifiedTime: cfg.updated,
            trashed: false,
          });
        }

        const allowed = await isAllowedDriveFileId(env.DB, fileId);
        if (!allowed) {
          return errJson(403, "DRIVE_FILE_FORBIDDEN", "هذا الملف غير مسجل في مكتبة حدائق.");
        }

        // 4B. Google Drive Media File (`?alt=media`)
        if (isAltMedia) {
          return proxyGoogleDriveBytes(fileId, req, env);
        }

        return json({ id: fileId, modifiedTime: new Date().toISOString(), trashed: false });
      }

      // 5. Signed Family & Telegram Media Stream (`/api/media/telegram/:itemId` & `/api/media/family/:itemId`)
      const tgMediaMatch = path.match(/^\/api\/media\/(?:telegram|family)\/([^/]+)$/);
      if (tgMediaMatch && req.method === "GET") {
        const itemId = decodeURIComponent(tgMediaMatch[1]);
        const item = await env.DB.prepare(
          `SELECT family_id, source_mode, drive_file_id, telegram_file_id, mime_type
           FROM family_items WHERE id = ? LIMIT 1`,
        )
          .bind(itemId)
          .first<{
            family_id: string;
            source_mode: string;
            drive_file_id: string | null;
            telegram_file_id: string | null;
            mime_type: string;
          }>();

        if (!item) return errJson(404, "MEDIA_NOT_FOUND", "الملف غير موجود.");

        const providedSig = url.searchParams.get("sig") ?? "";
        const expectedSig = await computeFamilyMediaSig(item.family_id, itemId);
        const [pHash, eHash] = await Promise.all([sha256Hex(providedSig), sha256Hex(expectedSig)]);
        if (!providedSig || !timingSafeEqualHex(pHash, eHash)) {
          return errJson(403, "INVALID_MEDIA_SIGNATURE", "رابط الوسائط غير مصرّح به.");
        }

        if (item.drive_file_id) {
          return proxyGoogleDriveBytes(item.drive_file_id, req, env);
        }
        if (item.telegram_file_id) {
          const dl = await downloadTelegramFile(env.TELEGRAM_BOT_TOKEN, item.telegram_file_id, {
            range: req.headers.get("range"),
            mimeTypeHint: item.mime_type || undefined,
          });
          if ((!dl.ok && dl.status !== 206) || !dl.body) {
            return errJson(
              dl.status === 413 ? 413 : 502,
              "TG_MEDIA_ERROR",
              dl.status === 413
                ? "يتجاوز الملف حد التحميل المباشر في تيليجرام (٢٠ ميجابايت). يُنصح برفعه على جوجل درايف."
                : "تعذر تحميل الملف من تيليجرام.",
            );
          }
          const outHeaders = new Headers(CORS_HEADERS);
          outHeaders.set(
            "Content-Type",
            item.mime_type && item.mime_type !== "application/octet-stream"
              ? item.mime_type
              : dl.headers.get("content-type") || "application/octet-stream",
          );
          outHeaders.set("Cache-Control", "private, max-age=86400");
          outHeaders.set("Accept-Ranges", "bytes");
          const cr = dl.headers.get("content-range");
          const cl = dl.headers.get("content-length");
          if (cr) outHeaders.set("Content-Range", cr);
          if (cl) outHeaders.set("Content-Length", cl);

          return new Response(dl.body, {
            status: dl.status,
            headers: outHeaders,
          });
        }
        return errJson(404, "EMPTY_MEDIA", "لا يوجد مصدر وسائط لهذا العنصر.");
      }

      // 6. Parent Control Mini App REST API (`/api/parent/*`)
      if (path.startsWith("/api/parent/")) {
        const parentOrErr = await authenticateParent(req, env);
        if (parentOrErr instanceof Response) return parentOrErr;
        const parent = parentOrErr;

        // GET /api/parent/bootstrap
        if (path === "/api/parent/bootstrap" && req.method === "GET") {
          const [famRow, children, channels, storeRes, itemsRes] = await Promise.all([
            env.DB.prepare("SELECT * FROM families WHERE id = ? LIMIT 1")
              .bind(parent.familyId)
              .first<any>(),
            listFamilyChildren(env.DB, parent.familyId),
            listFamilyChannels(env.DB, parent.familyId),
            env.DB.prepare("SELECT * FROM store_catalog WHERE is_published = 1 ORDER BY rowid ASC").all<any>(),
            env.DB.prepare(
              `SELECT fi.*, fc.title AS channel_title
               FROM family_items fi
               LEFT JOIN family_channels fc ON fc.id = fi.channel_id AND fc.family_id = fi.family_id
               WHERE fi.family_id = ? AND fi.item_kind != 'CHANNEL_LOGO'
               ORDER BY fi.created_at DESC`,
            )
              .bind(parent.familyId)
              .all<any>(),
          ]);

          return json({
            ok: true,
            family: {
              id: parent.familyId,
              title: famRow?.title ?? parent.familyTitle,
              driveRootFolderId: famRow?.drive_root_folder_id ?? null,
              driveVideosFolderId: famRow?.drive_videos_folder_id ?? null,
              driveStoriesFolderId: famRow?.drive_stories_folder_id ?? null,
              driveGamesFolderId: famRow?.drive_games_folder_id ?? null,
              drive_root_folder_id: famRow?.drive_root_folder_id ?? null,
              drive_videos_folder_id: famRow?.drive_videos_folder_id ?? null,
              drive_stories_folder_id: famRow?.drive_stories_folder_id ?? null,
              drive_games_folder_id: famRow?.drive_games_folder_id ?? null,
            },
            children,
            storeCatalog: (storeRes.results ?? []).map((s) => {
              const safeCover = sanitizeSafeUrl(s.cover_url) ?? "/assets/art/nature.jpg";
              const sanitizedPayload = sanitizeSharePayload(
                s.item_kind,
                safeJsonParse<Record<string, unknown>>(s.payload_json, {}),
              );
              return {
                id: s.id,
                itemKind: s.item_kind,
                item_kind: s.item_kind,
                title: s.title,
                subtitle: s.subtitle,
                description: s.description,
                category: s.category,
                ageRange: s.age_range,
                age_range: s.age_range,
                coverUrl: safeCover,
                cover_url: safeCover,
                builtinSlug: s.builtin_slug,
                builtin_slug: s.builtin_slug,
                payload: sanitizedPayload,
                payload_json: JSON.stringify(sanitizedPayload),
                sizeKb: s.size_kb,
                size_kb: s.size_kb,
                isOfficial: Number(s.is_official ?? 1) === 1,
                is_official: Number(s.is_official ?? 1),
              };
            }),
            familyChannels: channels,
            familyItems: (itemsRes.results ?? []).map((i) => {
              const safeCover = sanitizeSafeUrl(i.cover_url) ?? "/assets/art/nature.jpg";
              const payload = sanitizeSharePayload(
                i.item_kind,
                safeJsonParse<Record<string, unknown>>(i.payload_json, {}),
              );
              const sharedBy =
                typeof payload.sharedBy === "string" && payload.sharedBy.trim()
                  ? payload.sharedBy.trim()
                  : null;
              return {
                id: i.id,
                channelId: i.channel_id,
                channel_id: i.channel_id,
                channelTitle: i.channel_title,
                channel_title: i.channel_title,
                itemKind: i.item_kind,
                item_kind: i.item_kind,
                title: i.title,
                category: i.category,
                coverUrl: safeCover,
                cover_url: safeCover,
                sourceMode: i.source_mode,
                source_mode: i.source_mode,
                payload,
                sharedBy,
                shared_by: sharedBy,
                isOfficial: false,
                is_official: 0,
                createdAt: i.created_at,
                created_at: i.created_at,
              };
            }),
            kidAppUrl: `${appOrigin}/kid/`,
          });
        }

        // POST /api/parent/children
        if (path === "/api/parent/children" && req.method === "POST") {
          const body = (await req.json().catch(() => ({}))) as any;
          const child = await createChildProfile(env.DB, parent.familyId, {
            name: String(body.name ?? ""),
            color: body.color,
          });
          return json({ ok: true, child });
        }

        // /api/parent/children/:childId (GET, PATCH, DELETE)
        const childMatch = path.match(/^\/api\/parent\/children\/([^/]+)$/);
        if (childMatch) {
          const childId = decodeURIComponent(childMatch[1]);

          if (req.method === "GET") {
            const [child, lib, recentEvents] = await Promise.all([
              getFamilyChild(env.DB, parent.familyId, childId),
              listStoreAndFamilyLibraryForChild(env.DB, parent.familyId, childId),
              listRecentChildEvents(env.DB, parent.familyId, childId, 40),
            ]);
            const today = riyadhNow();
            const completedSet = new Set(child.todayCompletedTasks);
            const confirmedSet = new Set(child.todayConfirmedTasks);
            const todayTasks = child.tasks.map((t) => ({
              ...t,
              scheduledToday: t.days.includes(today.weekday),
              done: completedSet.has(t.id),
              confirmed: confirmedSet.has(t.id),
            }));

            return json({
              ok: true,
              child,
              devices: child.deviceDetails,
              todayTasks,
              itemPermissions: lib.allItems.map((it) => ({
                itemSource: it.itemSource,
                itemId: it.id,
                enabled: it.enabled,
              })),
              recentEvents,
            });
          }

          if (req.method === "PATCH") {
            const body = (await req.json().catch(() => ({}))) as any;
            const updated = await updateChildProfile(env.DB, parent.familyId, childId, {
              name: body.name,
              color: body.color,
              places: body.places,
              tasks: body.tasks,
              rules: body.rules,
              appendMessage: body.messageText ? String(body.messageText) : undefined,
            });
            return json({ ok: true, child: updated });
          }

          if (req.method === "DELETE") {
            await deleteChildProfile(env.DB, parent.familyId, childId);
            return json({ ok: true });
          }
        }

        // POST /api/parent/pair
        if (path === "/api/parent/pair" && req.method === "POST") {
          const body = (await req.json().catch(() => ({}))) as any;
          const res = await linkKidDeviceByCode(
            env.DB,
            parent.familyId,
            String(body.childId ?? ""),
            String(body.code ?? ""),
            body.deviceLabel ? String(body.deviceLabel) : "جهاز الطفل",
          );
          return json(res);
        }

        // POST /api/parent/unlink
        if (path === "/api/parent/unlink" && req.method === "POST") {
          const body = (await req.json().catch(() => ({}))) as any;
          await unlinkKidDevice(
            env.DB,
            parent.familyId,
            String(body.childId ?? ""),
            String(body.deviceId ?? ""),
          );
          return json({ ok: true });
        }

        // POST /api/parent/confirm-task
        if (path === "/api/parent/confirm-task" && req.method === "POST") {
          const body = (await req.json().catch(() => ({}))) as any;
          const res = await confirmChildTaskToday(
            env.DB,
            parent.familyId,
            String(body.childId ?? ""),
            String(body.taskId ?? ""),
            Boolean(body.on ?? true),
          );
          return json(res);
        }

        // POST /api/parent/item-permission
        if (path === "/api/parent/item-permission" && req.method === "POST") {
          const body = (await req.json().catch(() => ({}))) as any;
          const itemSource = String(body.itemSource ?? "STORE").toUpperCase() === "FAMILY" ? "FAMILY" : "STORE";
          await setChildItemPermission(
            env.DB,
            parent.familyId,
            String(body.childId ?? ""),
            itemSource,
            String(body.itemId ?? ""),
            Boolean(body.enabled),
          );
          return json({ ok: true });
        }

        // POST /api/parent/store/install
        if (path === "/api/parent/store/install" && req.method === "POST") {
          const body = (await req.json().catch(() => ({}))) as any;
          const itemId = String(body.itemId ?? "").trim();
          const target = String(body.target ?? body.childId ?? "").trim();
          if (!itemId || !target) {
            return errJson(400, "BAD_REQUEST", "معرّف العنصر والهدف مطلوبان.");
          }
          const enabled = body.enabled === undefined ? true : Boolean(body.enabled);
          const result = enabled
            ? await installStoreItem(env.DB, parent.familyId, itemId, target)
            : await uninstallStoreItem(env.DB, parent.familyId, itemId, target);
          return json(result);
        }

        // GET /api/parent/shares (list own share packs or preview by ?code=)
        if (path === "/api/parent/shares" && req.method === "GET") {
          const code = url.searchParams.get("code")?.trim();
          if (code) {
            const rl = await checkAndRecordRateLimit(
              env.DB,
              `share_lookup:${parent.familyId}`,
              20,
              600,
            );
            if (!rl.allowed) {
              return errJson(
                429,
                "RATE_LIMITED",
                "محاولات كثيرة للبحث عن رموز المشاركة، يرجى الانتظار بضع دقائق.",
              );
            }
            const pack = await getFamilySharePackByCode(env.DB, code);
            return json({ ok: true, pack });
          }
          const shares = await listFamilySharePacks(env.DB, parent.familyId);
          return json({ ok: true, shares });
        }

        // POST /api/parent/shares (create share pack or submit for official store review)
        if (path === "/api/parent/shares" && req.method === "POST") {
          const body = (await req.json().catch(() => ({}))) as any;
          const action = String(body.action ?? "").trim().toLowerCase();
          if (
            action === "submit_review" ||
            action === "submit" ||
            (body.shareId && !body.packKind && !body.pack_kind)
          ) {
            const pack = await submitSharePackForOfficialReview(
              env.DB,
              parent.familyId,
              String(body.shareId ?? ""),
            );
            return json({ ok: true, pack });
          }

          let pack = await createFamilySharePack(
            env.DB,
            parent.familyId,
            parent.displayName,
            {
              packKind: body.packKind ?? body.pack_kind,
              title: String(body.title ?? ""),
              category: body.category ? String(body.category) : undefined,
              payload:
                body.payload && typeof body.payload === "object" && !Array.isArray(body.payload)
                  ? body.payload
                  : {},
            },
          );
          if (body.submitForReview === true) {
            pack = await submitSharePackForOfficialReview(env.DB, parent.familyId, pack.id);
          }
          return json({ ok: true, pack });
        }

        // POST /api/parent/shares/import
        if (path === "/api/parent/shares/import" && req.method === "POST") {
          const body = (await req.json().catch(() => ({}))) as any;
          const shareCode = String(body.shareCode ?? body.code ?? "").trim();
          const target = String(body.target ?? body.childId ?? "").trim();
          if (!shareCode || !target) {
            return errJson(400, "BAD_REQUEST", "رمز المشاركة والهدف مطلوبان.");
          }
          const rl = await checkAndRecordRateLimit(
            env.DB,
            `share_lookup:${parent.familyId}`,
            20,
            600,
          );
          if (!rl.allowed) {
            return errJson(
              429,
              "RATE_LIMITED",
              "محاولات كثيرة لاستيراد رموز المشاركة، يرجى الانتظار بضع دقائق.",
            );
          }
          const imported = await importFamilySharePack(
            env.DB,
            parent.familyId,
            shareCode,
            target,
          );
          return json(imported);
        }

        // POST /api/parent/drive-sync
        if (path === "/api/parent/drive-sync" && req.method === "POST") {
          const body = (await req.json().catch(() => ({}))) as any;
          const parsed = parseGoogleDriveIdFromInput(String(body.driveUrlOrId ?? ""));
          if (!parsed) {
            return errJson(400, "INVALID_DRIVE_LINK", "يرجى لصق رابط مجلد جوجل درايف صحيح.");
          }
          const roleRaw = String(body.role ?? "ROOT").toUpperCase();
          const role =
            roleRaw === "VIDEOS" || roleRaw === "STORIES" || roleRaw === "GAMES" ? roleRaw : "ROOT";
          const syncRes = await syncFamilyDriveFolder(
            env.DB,
            parent.familyId,
            parsed.id,
            role,
            env.GOOGLE_DRIVE_API_KEY,
          );
          return json({
            ok: true,
            ...syncRes,
            importedCount: syncRes.syncedItems,
          });
        }

        // POST /api/parent/library-item
        if (path === "/api/parent/library-item" && req.method === "POST") {
          const body = (await req.json().catch(() => ({}))) as any;
          const rawDriveInput =
            body.driveUrlOrId !== undefined && body.driveUrlOrId !== null
              ? String(body.driveUrlOrId).trim()
              : "";
          const parsed = rawDriveInput ? parseGoogleDriveIdFromInput(rawDriveInput) : null;
          if (rawDriveInput && !parsed) {
            return errJson(400, "INVALID_DRIVE_LINK", "يرجى لصق رابط ملف جوجل درايف صحيح.");
          }
          const rawKind = String(body.itemKind ?? "VIDEO").toUpperCase();
          const itemKind =
            rawKind === "STORY" || rawKind === "GAME" || rawKind === "CHANNEL_LOGO" ? rawKind : "VIDEO";
          const added = await addFamilyMediaItem(env.DB, parent.familyId, {
            itemKind,
            title: String(body.title ?? "مادة جديدة"),
            category: body.category ? String(body.category) : "عام",
            newChannelTitle: body.channelTitle ? String(body.channelTitle) : undefined,
            sourceMode: parsed ? "GOOGLE_DRIVE" : "BUILTIN",
            driveFileId: parsed?.id,
            enableForAllChildren: true,
          });
          return json({ ok: true, ...added });
        }

        // DELETE /api/parent/library-item/:itemId
        const delLibMatch = path.match(/^\/api\/parent\/library-item\/([^/]+)$/);
        if (delLibMatch && req.method === "DELETE") {
          const itemId = decodeURIComponent(delLibMatch[1]);
          await env.DB.batch([
            env.DB.prepare(
              `DELETE FROM child_item_permissions WHERE item_source = 'FAMILY' AND item_id = ?1
               AND child_id IN (SELECT id FROM children WHERE family_id = ?2)`,
            ).bind(itemId, parent.familyId),
            env.DB.prepare(`DELETE FROM family_items WHERE id = ?1 AND family_id = ?2`).bind(
              itemId,
              parent.familyId,
            ),
          ]);
          return json({ ok: true });
        }

        return errJson(404, "NOT_FOUND", `المسار غير موجود: ${path}`);
      }

      // 7. Platform Owner Bot Provisioning Endpoint (`POST /api/admin/setup-bot`)
      if (path === "/api/admin/setup-bot" && req.method === "POST") {
        const parentOrErr = await authenticateParent(req, env);
        if (parentOrErr instanceof Response) return parentOrErr;
        if (String(parentOrErr.telegramUserId) !== String(env.PLATFORM_OWNER_TELEGRAM_ID)) {
          return errJson(403, "OWNER_ONLY", "هذا الإجراء مخصص لمالك المنصة فقط.");
        }
        const wh = await tgCall(env.TELEGRAM_BOT_TOKEN, "setWebhook", {
          url: `${appOrigin}/tg/webhook`,
          secret_token: env.TELEGRAM_WEBHOOK_SECRET,
          allowed_updates: ["message", "callback_query"],
          drop_pending_updates: true,
        });
        const prof = await configureHadaiqBotProfile(env.TELEGRAM_BOT_TOKEN, appOrigin);
        return json({ ok: true, webhook: wh.ok, profile: prof });
      }

      // 7B. Platform Owner Official Store Submission Review (`GET /api/admin/shares/pending`, `POST /api/admin/shares/review`)
      if (path === "/api/admin/shares/pending" && req.method === "GET") {
        const parentOrErr = await authenticateParent(req, env);
        if (parentOrErr instanceof Response) return parentOrErr;
        const submissions = await listPendingShareSubmissions(parentOrErr.telegramUserId, env);
        return json({ ok: true, submissions });
      }

      if (path === "/api/admin/shares/review" && req.method === "POST") {
        const parentOrErr = await authenticateParent(req, env);
        if (parentOrErr instanceof Response) return parentOrErr;
        const body = (await req.json().catch(() => ({}))) as any;
        const res = await reviewOfficialStoreSubmission(
          parentOrErr.telegramUserId,
          env,
          String(body.shareId ?? ""),
          Boolean(body.approve),
        );
        return json(res);
      }

      // 8. Static Assets (`/`, `/kid/*`, `/parent/*`, `/sw.js`, `/assets/*`)
      if (env.ASSETS) {
        return await env.ASSETS.fetch(req);
      }
      return errJson(404, "ASSETS_MISSING", "الواجهة غير متوفرة.");
    } catch (err) {
      if (err instanceof FamilyServiceError) {
        return errJson(err.status || 400, err.code || "BAD_REQUEST", err.message);
      }
      const msg = err instanceof Error ? err.message : String(err);
      return errJson(500, "INTERNAL_ERROR", msg);
    }
  },
};
