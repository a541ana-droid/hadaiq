import {
  checkAndRecordRateLimit,
  escapeHtml,
  generateDeviceToken43,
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
  createFamilyInvite,
  createFamilySharePack,
  deleteChildProfile,
  ensureFamilyForParent,
  ensureOfficialStoreSeededOnce,
  FamilyServiceError,
  getCurrentFamilyMember,
  getFamilyChild,
  getFamilySharePackByCode,
  handleKidRpcAction,
  importFamilySharePack,
  installStoreItem,
  isPlatformOwner,
  linkKidDeviceByCode,
  listActiveFamilyInvites,
  listAllOfficialStoreItemsForOwner,
  listFamilyChannels,
  listFamilyChildren,
  listFamilyMembers,
  listFamilySharePacks,
  listPendingShareSubmissions,
  listRecentChildEvents,
  listStoreAndFamilyLibraryForChild,
  removeFamilyMember,
  reviewOfficialStoreSubmission,
  safeJsonParse,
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
} from "./core/family-service";
import {
  buildGoogleDrivePublicDownloadUrl,
  parseGoogleDriveIdFromInput,
  syncFamilyDriveFolder,
} from "./drive/connector";
import {
  buildGoogleOAuthStartUrl,
  consumeOAuthState,
  createOAuthState,
  disconnectFamilyDriveAuth,
  exchangeGoogleOAuthCode,
  fetchGoogleDriveUserEmail,
  getFamilyDriveOAuthStatus,
  getValidFamilyDriveAccessToken,
  HADAIQ_DRIVE_FOLDER_NAMES,
  isGoogleOAuthConfigured,
  provisionHadaiqDriveFolders,
  saveFamilyDriveAuth,
} from "./drive/oauth";
import {
  configureHadaiqBotProfile,
  downloadTelegramFile,
  tgCall,
} from "./telegram/api";
import {
  handleTelegramUpdate,
  notifyParentsOfTaskDone,
} from "./telegram/bot";
import type { Env, FamilyMemberProfile, FamilyPermissionLevel } from "./types";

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

function htmlPage(
  title: string,
  bodyHtml: string,
  status = 200,
  options?: { enablePopupClose?: boolean },
): Response {
  const nonce = generateDeviceToken43();
  const popupScript = options?.enablePopupClose
    ? `\n  <script nonce="${nonce}">
    (function () {
      var btn = document.getElementById("hadaiq-return-btn");
      if (!btn) return;
      btn.addEventListener("click", function (ev) {
        if (window.opener) {
          ev.preventDefault();
          window.close();
        }
      });
    })();
  </script>`
    : "";
  const html = `<!DOCTYPE html>
<html lang="ar" dir="rtl">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>${escapeHtml(title)}</title>
  <style>
    :root { color-scheme: light; }
    body {
      margin: 0;
      min-height: 100vh;
      display: grid;
      place-items: center;
      padding: 24px;
      background: #F6F4EF;
      color: #17120F;
      font-family: system-ui, -apple-system, "Segoe UI", Tahoma, Arial, sans-serif;
    }
    .card {
      width: min(520px, 100%);
      background: #FFFFFF;
      border: 1px solid #E7E1D6;
      border-radius: 20px;
      padding: 28px 24px;
      box-shadow: 0 12px 32px rgba(23, 18, 15, 0.06);
      text-align: center;
    }
    .badge {
      display: inline-block;
      padding: 6px 14px;
      border-radius: 999px;
      font-size: 13px;
      font-weight: 600;
      margin-bottom: 14px;
      background: #E8F5EE;
      color: #1B5E3A;
    }
    .badge.is-err {
      background: #FCEAEA;
      color: #9B1C1C;
    }
    h1 {
      margin: 0 0 10px;
      font-size: 20px;
      line-height: 1.5;
    }
    p {
      margin: 0 0 14px;
      color: #5C534A;
      font-size: 14px;
      line-height: 1.65;
    }
    ul {
      margin: 12px auto 18px;
      padding: 12px 18px;
      background: #FAF8F4;
      border: 1px solid #EAE4D9;
      border-radius: 12px;
      list-style: none;
      text-align: right;
      font-size: 14px;
      line-height: 1.8;
    }
    .btn {
      display: inline-block;
      padding: 10px 20px;
      border-radius: 12px;
      background: #2D6A4F;
      color: #FFFFFF;
      text-decoration: none;
      font-weight: 600;
      font-size: 14px;
      border: 0;
      cursor: pointer;
    }
  </style>
</head>
<body>
  <main class="card">
    ${bodyHtml}
  </main>${popupScript}
</body>
</html>`;
  return new Response(html, {
    status,
    headers: {
      "Content-Type": "text/html; charset=utf-8",
      "Cache-Control": "no-store",
      "X-Content-Type-Options": "nosniff",
      "X-Frame-Options": "DENY",
      "Referrer-Policy": "no-referrer",
      "Content-Security-Policy": `default-src 'none'; style-src 'unsafe-inline'; script-src 'nonce-${nonce}'; base-uri 'none'; form-action 'none'`,
    },
  });
}

const SAFE_DRIVE_ID_RE = /^[A-Za-z0-9_-]{10,100}$/;

async function isAllowedDriveFileId(db: D1Database, fileId: string): Promise<boolean> {
  if (!SAFE_DRIVE_ID_RE.test(fileId)) {
    return false;
  }
  const row = await db
    .prepare(
      `SELECT 1 AS ok FROM family_items WHERE drive_file_id = ?1
       UNION
       SELECT 1 AS ok FROM store_catalog
       WHERE (drive_file_id = ?1 OR drive_folder_id = ?1 OR instr(payload_json, ?1) > 0)
         AND is_published = 1
       LIMIT 1`,
    )
    .bind(fileId)
    .first<{ ok: number }>();
  return Boolean(row);
}

interface DriveOAuthTokenSource {
  accessToken: string | null;
  refresh?: () => Promise<string | null>;
}

function buildDriveStreamResponse(
  upstreamRes: Response,
  isHead: boolean,
  cacheControl: string,
): Response {
  const headers = new Headers(CORS_HEADERS);
  const ct = upstreamRes.headers.get("content-type");
  const cr = upstreamRes.headers.get("content-range");
  const cl = upstreamRes.headers.get("content-length");
  if (ct) headers.set("Content-Type", ct);
  if (cr) headers.set("Content-Range", cr);
  if (cl) headers.set("Content-Length", cl);
  headers.set("Accept-Ranges", "bytes");
  headers.set("Cache-Control", cacheControl);
  if (isHead) {
    void upstreamRes.body?.cancel().catch(() => {});
    return new Response(null, { status: upstreamRes.status, headers });
  }
  return new Response(upstreamRes.body, { status: upstreamRes.status, headers });
}

async function proxyGoogleDriveBytes(
  fileId: string,
  req: Request,
  env: Env,
  oauthSourcesOrToken?: string | null | DriveOAuthTokenSource[],
): Promise<Response> {
  const isHead = req.method === "HEAD";
  const upstreamMethod = isHead ? "HEAD" : "GET";
  const range = req.headers.get("range");
  const reqHeaders = range ? { Range: range } : undefined;

  const oauthSources: DriveOAuthTokenSource[] = Array.isArray(oauthSourcesOrToken)
    ? oauthSourcesOrToken
    : oauthSourcesOrToken
    ? [{ accessToken: oauthSourcesOrToken }]
    : [];

  for (const src of oauthSources) {
    let token = src.accessToken?.trim() || null;
    for (let attempt = 0; attempt < 2 && token; attempt++) {
      try {
        const oauthRes = await fetch(
          `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(fileId)}?alt=media`,
          {
            method: upstreamMethod,
            headers: {
              Authorization: `Bearer ${token}`,
              ...(reqHeaders ?? {}),
            },
          },
        );
        if (oauthRes.ok || oauthRes.status === 206 || oauthRes.status === 416) {
          return buildDriveStreamResponse(oauthRes, isHead, "private, max-age=3600");
        }
        await oauthRes.body?.cancel().catch(() => {});
        if (oauthRes.status === 401 && attempt === 0 && src.refresh) {
          token = (await src.refresh())?.trim() || null;
          continue;
        }
        break;
      } catch {
        break;
      }
    }
  }

  if (env.GOOGLE_DRIVE_API_KEY) {
    try {
      const gRes = await fetch(
        `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(fileId)}?alt=media&key=${encodeURIComponent(env.GOOGLE_DRIVE_API_KEY)}`,
        { method: upstreamMethod, headers: reqHeaders },
      );
      if (gRes.ok || gRes.status === 206 || gRes.status === 416) {
        return buildDriveStreamResponse(gRes, isHead, "public, max-age=86400");
      }
      await gRes.body?.cancel().catch(() => {});
    } catch {
      // Fall through to public Drive download
    }
  }

  const publicUrl = buildGoogleDrivePublicDownloadUrl(fileId);
  try {
    const pubRes = await fetch(publicUrl, {
      method: upstreamMethod,
      headers: reqHeaders,
      redirect: "follow",
    });
    const ct = pubRes.headers.get("content-type") || "";
    if ((pubRes.ok || pubRes.status === 206 || pubRes.status === 416) && !ct.toLowerCase().includes("text/html")) {
      return buildDriveStreamResponse(pubRes, isHead, "public, max-age=86400");
    }
    await pubRes.body?.cancel().catch(() => {});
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
  currentMember: FamilyMemberProfile;
}

function requirePermission(
  member: FamilyMemberProfile,
  allowed: readonly FamilyPermissionLevel[],
  customMsg?: string,
): Response | null {
  if (allowed.includes(member.permissionLevel)) {
    return null;
  }
  const msg =
    customMsg ||
    (allowed.length === 1 && allowed[0] === "OWNER"
      ? "هذه الصلاحية مخصصة لمدير العائلة فقط."
      : "صلاحيات حسابك الحالية لا تسمح بهذا الإجراء.");
  return errJson(403, "FORBIDDEN_PERMISSION", msg);
}

function resolveApkReleaseUrl(env: Env): { githubRepo: string; apkUrl: string } {
  const githubRepo = (env.GITHUB_REPO || "").trim();
  const ghPrefix = "https" + "://github.com/";
  const repoBase = githubRepo
    ? githubRepo.startsWith("https" + "://") || githubRepo.startsWith("http" + "://")
      ? githubRepo.replace(/\/+$/, "")
      : `${ghPrefix}${githubRepo.replace(/^\/+|\/+$/g, "")}`
    : "";
  const apkUrl = repoBase ? `${repoBase}/releases/latest/download/hadaiq-kid.apk` : "";
  return { githubRepo, apkUrl };
}

function renderSmartInstallPage(appOrigin: string, env: Env): Response {
  const cleanOrigin = appOrigin.replace(/\/+$/, "");
  const kidWebUrl = `${cleanOrigin}/kid/`;
  const { apkUrl } = resolveApkReleaseUrl(env);
  const botUsername = (env.BOT_USERNAME || "hadaiq_home_bot").trim().replace(/^@/, "");
  const nonce = generateDeviceToken43();

  const apkButtonHtml = `<a class="btn" id="apkBtn" href="/download/hadaiq-kid.apk" hidden>تحميل تطبيق الأندرويد المباشر (APK)</a>`;

  const html = `<!DOCTYPE html>
<html lang="ar" dir="rtl">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>تجهيز جهاز الطفل — حدائق</title>
  <link rel="manifest" href="/kid/manifest.webmanifest" />
  <link rel="icon" type="image/png" href="/assets/icons/icon-192.png" />
  <link rel="apple-touch-icon" sizes="180x180" href="/assets/icons/apple-touch-icon-180.png" />
  <style>
    :root { color-scheme: light; }
    * { box-sizing: border-box; }
    [hidden] { display: none !important; }
    body {
      margin: 0;
      min-height: 100vh;
      display: grid;
      place-items: center;
      padding: 20px;
      background: #F6F4EF;
      color: #17120F;
      font-family: system-ui, -apple-system, "Segoe UI", Tahoma, Arial, sans-serif;
    }
    .card {
      width: min(540px, 100%);
      background: #FFFFFF;
      border: 1px solid #E7E1D6;
      border-radius: 22px;
      padding: 28px 22px;
      box-shadow: 0 12px 32px rgba(23, 18, 15, 0.06);
    }
    .badge {
      display: inline-block;
      padding: 6px 14px;
      border-radius: 999px;
      font-size: 13px;
      font-weight: 600;
      margin-bottom: 12px;
      background: #E8F5EE;
      color: #1B5E3A;
    }
    h1 {
      margin: 0 0 8px;
      font-size: 22px;
      line-height: 1.45;
    }
    p {
      margin: 0 0 14px;
      color: #5C534A;
      font-size: 14px;
      line-height: 1.7;
    }
    .actions {
      display: grid;
      gap: 10px;
      margin: 18px 0;
    }
    .btn {
      display: block;
      width: 100%;
      padding: 13px 18px;
      border-radius: 14px;
      background: #2D6A4F;
      color: #FFFFFF;
      text-decoration: none;
      text-align: center;
      font-weight: 600;
      font-size: 15px;
    }
    .btn.secondary {
      background: #F2EFE9;
      color: #17120F;
      border: 1px solid #DDD6C9;
    }
    .steps {
      margin: 16px 0 0;
      padding: 14px 18px;
      background: #FAF8F4;
      border: 1px solid #EAE4D9;
      border-radius: 14px;
      list-style: decimal;
      padding-right: 32px;
      font-size: 14px;
      line-height: 1.85;
      color: #2B2520;
    }
    .hint {
      margin-top: 12px;
      padding: 10px 14px;
      border-radius: 12px;
      background: #F8F6F1;
      border: 1px dashed #D8D0C3;
      font-size: 13px;
      color: #5C534A;
      line-height: 1.65;
    }
  </style>
</head>
<body>
  <main class="card">
    <span class="badge" id="deviceBadge">تجهيز شاشة الطفل الآمنة</span>
    <h1>تجهيز جهاز الطفل في ثوانٍ</h1>
    <p>افتح هذا الرابط على تابلت أو هاتف الطفل لتشغيل مساحة حدائق الآمنة بلا إعلانات.</p>
    <div class="actions">
      ${apkButtonHtml}
      <a class="btn" id="kidWebBtn" href="${escapeHtml(kidWebUrl)}">فتح شاشة الطفل مباشرة في المتصفح</a>
    </div>
    <ol class="steps">
      <li>افتح شاشة الطفل من الزر أعلاه (أو ثبّت تطبيق الأندرويد على أجهزة أندرويد).</li>
      <li>من قائمة المتصفح اختر «إضافة إلى الشاشة الرئيسية» لتعمل الشاشة بملء الجهاز ودون إنترنت للقصص المحفوظة.</li>
      <li>سيظهر على الشاشة رمز ربط من 6 أرقام — أرسله في بوت @${escapeHtml(botUsername)} أو في بوابة ولي الأمر للربط الفوري.</li>
    </ol>
    <div class="hint" id="osHint">يعمل على أجهزة أندرويد وآيفون وآيباد والمتصفحات الحديثة مجاناً.</div>
  </main>
  <script nonce="${nonce}">
    (function () {
      var ua = (navigator.userAgent || "").toLowerCase();
      var isIos =
        /iphone|ipad|ipod/.test(ua) ||
        (/macintosh/.test(ua) && navigator.maxTouchPoints > 1);
      var isAndroid = !isIos && /android/.test(ua);
      var badge = document.getElementById("deviceBadge");
      var hint = document.getElementById("osHint");
      var apkBtn = document.getElementById("apkBtn");
      var kidWebBtn = document.getElementById("kidWebBtn");
      if (isIos) {
        if (apkBtn) {
          apkBtn.hidden = true;
          apkBtn.style.display = "none";
        }
        if (kidWebBtn) {
          kidWebBtn.classList.remove("secondary");
        }
        if (badge) badge.textContent = "آيفون أو آيباد";
        if (hint) hint.textContent = "افتح شاشة الطفل في متصفح Safari ثم اضغط زر المشاركة واختر «إضافة إلى الشاشة الرئيسية».";
      } else if (isAndroid) {
        if (badge) badge.textContent = "جهاز أندرويد";
        if (hint) hint.textContent = "افتح شاشة الطفل في المتصفح وأضفها للشاشة الرئيسية في خطوة واحدة.";
        fetch("/api/public/app-info?check=1", { headers: { Accept: "application/json" } })
          .then(function (r) { return r.ok ? r.json() : null; })
          .then(function (d) {
            if (d && d.apkAvailable && apkBtn) {
              apkBtn.href = d.apkDirectUrl || "/download/hadaiq-kid.apk";
              apkBtn.hidden = false;
              apkBtn.style.display = "block";
              if (kidWebBtn) kidWebBtn.classList.add("secondary");
              if (hint) hint.textContent = "يمكنك تحميل تطبيق الأندرويد المباشر (APK) أو فتح المتصفح وإضافته للشاشة الرئيسية.";
            }
          })
          .catch(function () {});
      }
    })();
  </script>
</body>
</html>`;

  return new Response(html, {
    status: 200,
    headers: {
      "Content-Type": "text/html; charset=utf-8",
      "Cache-Control": "no-store",
      "X-Content-Type-Options": "nosniff",
      "X-Frame-Options": "DENY",
      "Referrer-Policy": "no-referrer",
      "Content-Security-Policy": `default-src 'none'; style-src 'unsafe-inline'; img-src 'self'; manifest-src 'self'; script-src 'nonce-${nonce}'; base-uri 'none'; form-action 'none'`,
    },
  });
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
    const currentMember = await getCurrentFamilyMember(env.DB, fam.familyId, uid, "ولي الأمر");
    return {
      telegramUserId: uid,
      displayName: currentMember.displayName,
      familyId: fam.familyId,
      familyTitle: fam.familyTitle,
      currentMember,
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

  const fallbackName = verified.user.first_name || "ولي الأمر";
  const fam = await ensureFamilyForParent(env.DB, env, {
    id: verified.user.id,
    first_name: fallbackName,
  });
  const currentMember = await getCurrentFamilyMember(
    env.DB,
    fam.familyId,
    verified.user.id,
    fallbackName,
  );

  return {
    telegramUserId: verified.user.id,
    displayName: currentMember.displayName,
    familyId: fam.familyId,
    familyTitle: fam.familyTitle,
    currentMember,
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
        const { githubRepo, apkUrl } = resolveApkReleaseUrl(env);
        const botUsername = (env.BOT_USERNAME || "hadaiq_home_bot").trim();
        if (url.searchParams.get("check") === "1") {
          let apkAvailable = false;
          if (apkUrl) {
            try {
              const probe = await fetch(apkUrl, { method: "HEAD", redirect: "follow" });
              await probe.body?.cancel().catch(() => {});
              apkAvailable = probe.ok && probe.status < 400;
            } catch {
              apkAvailable = false;
            }
          }
          return json({
            ok: true,
            apkUrl,
            apkAvailable,
            apkDirectUrl: apkAvailable ? "/download/hadaiq-kid.apk" : "",
            githubRepo,
            botUsername,
          });
        }
        return json({
          ok: true,
          apkUrl,
          githubRepo,
          botUsername,
        });
      }

      if ((path === "/download/hadaiq-kid.apk" || path === "/api/public/apk") && req.method === "GET") {
        const { apkUrl } = resolveApkReleaseUrl(env);
        if (!apkUrl) {
          return Response.redirect(`${appOrigin}/install?apk=unavailable`, 302);
        }
        try {
          const upstream = await fetch(apkUrl, { redirect: "follow" });
          if (!upstream.ok || upstream.status >= 400 || !upstream.body) {
            await upstream.body?.cancel().catch(() => {});
            return Response.redirect(`${appOrigin}/install?apk=unavailable`, 302);
          }
          const headers = new Headers(CORS_HEADERS);
          headers.set("Content-Type", "application/vnd.android.package-archive");
          headers.set("Content-Disposition", "attachment; filename=\"hadaiq-kid.apk\"");
          headers.set("Cache-Control", "public, max-age=300");
          const cl = upstream.headers.get("content-length");
          if (cl) headers.set("Content-Length", cl);
          return new Response(upstream.body, { status: 200, headers });
        } catch {
          return Response.redirect(`${appOrigin}/install?apk=unavailable`, 302);
        }
      }

      if ((path === "/install" || path === "/install/") && req.method === "GET") {
        if (env.ASSETS) {
          const assetRes = await env.ASSETS.fetch(
            new Request(new URL("/install/index.html", req.url), {
              method: "GET",
              headers: req.headers,
            }),
          );
          if (assetRes.ok) return assetRes;
        }
        return renderSmartInstallPage(appOrigin, env);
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

        await ensureOfficialStoreSeededOnce(env.DB, env);
        ctx.waitUntil(
          handleTelegramUpdate(env, update, appOrigin).catch((err) => {
            console.error("hadaiq_tg_error", err instanceof Error ? err.message : String(err));
          }),
        );
        return json({ ok: true });
      }

      // 3. Kid Device & Android Backward-Compatible RPC (`POST /rpc`)
      if (path === "/rpc" && req.method === "POST") {
        await ensureOfficialStoreSeededOnce(env.DB, env);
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
      if (driveMatch && (req.method === "GET" || req.method === "HEAD")) {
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
          const oauthFamRes = await env.DB
            .prepare(
              `SELECT DISTINCT fi.family_id
               FROM family_items fi
               INNER JOIN family_drive_auth fda ON fda.family_id = fi.family_id
               WHERE fi.drive_file_id = ?1
               LIMIT 3`,
            )
            .bind(fileId)
            .all<{ family_id: string }>();

          const oauthSources: DriveOAuthTokenSource[] = [];
          for (const row of oauthFamRes.results ?? []) {
            const token = await getValidFamilyDriveAccessToken(env.DB, env, row.family_id);
            if (token) {
              oauthSources.push({
                accessToken: token,
                refresh: () =>
                  getValidFamilyDriveAccessToken(env.DB, env, row.family_id, {
                    forceRefresh: true,
                  }),
              });
            }
          }
          return proxyGoogleDriveBytes(fileId, req, env, oauthSources);
        }

        return json({ id: fileId, modifiedTime: new Date().toISOString(), trashed: false });
      }

      // 5. Signed Family & Telegram Media Stream (`/api/media/telegram/:itemId` & `/api/media/family/:itemId`)
      const tgMediaMatch = path.match(/^\/api\/media\/(?:telegram|family)\/([^/]+)$/);
      if (tgMediaMatch && (req.method === "GET" || req.method === "HEAD")) {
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
          const oauthToken = await getValidFamilyDriveAccessToken(env.DB, env, item.family_id);
          return proxyGoogleDriveBytes(
            item.drive_file_id,
            req,
            env,
            oauthToken
              ? [
                  {
                    accessToken: oauthToken,
                    refresh: () =>
                      getValidFamilyDriveAccessToken(env.DB, env, item.family_id, {
                        forceRefresh: true,
                      }),
                  },
                ]
              : [],
          );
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
                ? "يتجاوز الملف حد التحميل المباشر في تيليجرام (20 ميجابايت). يُنصح برفعه على جوجل درايف."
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

      // 5B. Google Drive OAuth 2.0 Callback (`GET /api/drive/oauth/callback` & `/api/parent/drive/oauth/callback`)
      if (
        (path === "/api/drive/oauth/callback" || path === "/api/parent/drive/oauth/callback") &&
        req.method === "GET"
      ) {
        const oauthErr = url.searchParams.get("error")?.trim();
        const stateParam = url.searchParams.get("state")?.trim() ?? "";
        if (oauthErr) {
          if (stateParam) {
            await consumeOAuthState(env.DB, stateParam).catch(() => {});
          }
          return htmlPage(
            "تعذر ربط جوجل درايف",
            `<span class="badge is-err">تم إلغاء الربط</span>
             <h1>لم يكتمل ربط حساب جوجل درايف</h1>
             <p>أعاد مزوّد الخدمة الرمز: ${escapeHtml(oauthErr)}</p>
             <a class="btn" href="/parent/">العودة إلى بوابة ولي الأمر</a>`,
            400,
          );
        }

        const codeParam = url.searchParams.get("code")?.trim() ?? "";
        if (!stateParam || !codeParam) {
          return htmlPage(
            "طلب تفويض غير مكتمل",
            `<span class="badge is-err">بيانات ناقصة</span>
             <h1>رابط التفويض غير مكتمل</h1>
             <p>يرجى إعادة بدء خطوة ربط جوجل درايف من بوابة ولي الأمر.</p>
             <a class="btn" href="/parent/">العودة إلى بوابة ولي الأمر</a>`,
            400,
          );
        }

        const stateCheck = await consumeOAuthState(env.DB, stateParam);
        if (!stateCheck.ok) {
          const reasonMsg =
            stateCheck.reason === "expired"
              ? "انتهت صلاحية جلسة الربط (10 دقائق). يرجى إعادة المحاولة."
              : "رمز التحقق غير صالح أو تم استخدامه مسبقاً.";
          return htmlPage(
            "انتهت صلاحية التفويض",
            `<span class="badge is-err">رابط غير صالح</span>
             <h1>تعذر التحقق من طلب الربط</h1>
             <p>${escapeHtml(reasonMsg)}</p>
             <a class="btn" href="/parent/">العودة إلى بوابة ولي الأمر</a>`,
            400,
          );
        }

        if (!isGoogleOAuthConfigured(env)) {
          return htmlPage(
            "الخدمة غير مهيأة",
            `<span class="badge is-err">إعدادات غير مكتملة</span>
             <h1>ربط جوجل درايف غير مفعّل على الخادم</h1>
             <p>يرجى استخدام مزامنة رابط المجلد العام أو التواصل مع مشرف المنصة.</p>
             <a class="btn" href="/parent/">العودة إلى بوابة ولي الأمر</a>`,
            503,
          );
        }

        try {
          const redirectUri = `${appOrigin}/api/drive/oauth/callback`;
          const tokens = await exchangeGoogleOAuthCode(env, codeParam, redirectUri);
          const provisioned = await provisionHadaiqDriveFolders(tokens.accessToken, {
            db: env.DB,
            familyId: stateCheck.familyId,
          });
          const googleEmail = await fetchGoogleDriveUserEmail(tokens.accessToken);
          await saveFamilyDriveAuth(env.DB, stateCheck.familyId, {
            googleEmail,
            accessToken: tokens.accessToken,
            refreshToken: tokens.refreshToken,
            expiresAt: tokens.expiresAt,
          });

          let autoSyncedItems = 0;
          try {
            const syncRes = await syncFamilyDriveFolder(
              env.DB,
              stateCheck.familyId,
              provisioned.rootFolderId,
              "ROOT",
              env.GOOGLE_DRIVE_API_KEY,
              tokens.accessToken,
            );
            autoSyncedItems = syncRes.syncedItems;
          } catch {
            // Non-fatal: OAuth tokens and folder IDs are already persisted
          }

          const emailLine = googleEmail
            ? `<p>الحساب المربوط: <strong>${escapeHtml(googleEmail)}</strong></p>`
            : "";
          const syncLine =
            autoSyncedItems > 0
              ? `<p>تمت مزامنة <strong>${escapeHtml(String(autoSyncedItems))}</strong> مادة من مجلداتك تلقائياً.</p>`
              : "";

          return htmlPage(
            "تم ربط جوجل درايف بنجاح",
            `<span class="badge">اكتمل الربط بنجاح</span>
             <h1>تم ربط حساب جوجل درايف وإنشاء مجلدات حدائق تلقائياً!</h1>
             ${emailLine}
             ${syncLine}
             <ul>
               <li>المجلد الرئيسي: <strong>${escapeHtml(HADAIQ_DRIVE_FOLDER_NAMES.root)}</strong></li>
               <li>مجلد المرئيات: ${escapeHtml(HADAIQ_DRIVE_FOLDER_NAMES.videos)}</li>
               <li>مجلد القصص والكتب: ${escapeHtml(HADAIQ_DRIVE_FOLDER_NAMES.stories)}</li>
               <li>مجلد الألعاب: ${escapeHtml(HADAIQ_DRIVE_FOLDER_NAMES.games)}</li>
             </ul>
             <p>يمكنك إغلاق هذه النافذة الآن والعودة إلى بوابة ولي الأمر.</p>
             <a id="hadaiq-return-btn" class="btn" href="/parent/">العودة إلى حدائق</a>`,
            200,
            { enablePopupClose: true },
          );
        } catch (oauthFlowErr) {
          const msg =
            oauthFlowErr instanceof Error ? oauthFlowErr.message : String(oauthFlowErr);
          return htmlPage(
            "خطأ أثناء ربط جوجل درايف",
            `<span class="badge is-err">تعذر الإكمال</span>
             <h1>حدث خطأ أثناء إتمام ربط جوجل درايف</h1>
             <p>${escapeHtml(msg)}</p>
             <a class="btn" href="/parent/">العودة إلى بوابة ولي الأمر</a>`,
            502,
          );
        }
      }

      // 6. Parent Control Mini App REST API (`/api/parent/*`)
      if (path.startsWith("/api/parent/")) {
        const parentOrErr = await authenticateParent(req, env);
        if (parentOrErr instanceof Response) return parentOrErr;
        const parent = parentOrErr;

        // GET /api/parent/bootstrap
        if (path === "/api/parent/bootstrap" && req.method === "GET") {
          const [famRow, children, channels, storeRes, itemsRes, driveOAuthStatus, familyMembers, activeInvites] =
            await Promise.all([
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
              getFamilyDriveOAuthStatus(env.DB, env, parent.familyId),
              listFamilyMembers(env.DB, parent.familyId),
              parent.currentMember.isFamilyOwner
                ? listActiveFamilyInvites(env.DB, parent.familyId, env.BOT_USERNAME)
                : Promise.resolve([]),
            ]);

          return json({
            ok: true,
            isPlatformOwner: isPlatformOwner(parent.telegramUserId, env),
            currentMember: parent.currentMember,
            familyMembers,
            activeInvites,
            installUrl: `${appOrigin}/install`,
            driveOAuth: {
              configured: driveOAuthStatus.configured,
              connected: driveOAuthStatus.connected,
              googleEmail: driveOAuthStatus.googleEmail,
              folders: driveOAuthStatus.folders,
            },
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

        // GET /api/parent/members
        if (path === "/api/parent/members" && req.method === "GET") {
          const [familyMembers, activeInvites] = await Promise.all([
            listFamilyMembers(env.DB, parent.familyId),
            parent.currentMember.isFamilyOwner
              ? listActiveFamilyInvites(env.DB, parent.familyId, env.BOT_USERNAME)
              : Promise.resolve([]),
          ]);
          return json({
            ok: true,
            currentMember: parent.currentMember,
            familyMembers,
            activeInvites,
          });
        }

        // POST /api/parent/members/invite (OWNER only)
        if (path === "/api/parent/members/invite" && req.method === "POST") {
          const permErr = requirePermission(parent.currentMember, ["OWNER"]);
          if (permErr) return permErr;
          const body = (await req.json().catch(() => ({}))) as any;
          const invite = await createFamilyInvite(
            env.DB,
            env,
            parent.familyId,
            parent.telegramUserId,
            {
              relationLabel: body.relationLabel,
              permissionLevel: body.permissionLevel,
            },
          );
          return json({ ok: true, ...invite });
        }

        // POST /api/parent/members/update (OWNER only)
        if (path === "/api/parent/members/update" && req.method === "POST") {
          const permErr = requirePermission(parent.currentMember, ["OWNER"]);
          if (permErr) return permErr;
          const body = (await req.json().catch(() => ({}))) as any;
          const member = await updateFamilyMember(
            env.DB,
            parent.familyId,
            parent.telegramUserId,
            {
              telegramUserId: body.telegramUserId,
              permissionLevel: body.permissionLevel,
              relationLabel: body.relationLabel,
            },
          );
          return json({ ok: true, member });
        }

        // POST /api/parent/members/remove (OWNER only)
        if (path === "/api/parent/members/remove" && req.method === "POST") {
          const permErr = requirePermission(parent.currentMember, ["OWNER"]);
          if (permErr) return permErr;
          const body = (await req.json().catch(() => ({}))) as any;
          const removed = await removeFamilyMember(
            env.DB,
            parent.familyId,
            parent.telegramUserId,
            body.telegramUserId,
          );
          return json(removed);
        }

        // POST /api/parent/profile (any authenticated family member)
        if (path === "/api/parent/profile" && req.method === "POST") {
          const body = (await req.json().catch(() => ({}))) as any;
          const updatedProfile = await updateOwnMemberProfile(
            env.DB,
            parent.familyId,
            parent.telegramUserId,
            {
              displayName: body.displayName,
              relationLabel: body.relationLabel,
            },
          );
          return json({ ok: true, currentMember: updatedProfile, member: updatedProfile });
        }

        // POST /api/parent/children (OWNER only)
        if (path === "/api/parent/children" && req.method === "POST") {
          const permErr = requirePermission(parent.currentMember, ["OWNER"]);
          if (permErr) return permErr;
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
            const permErr = requirePermission(
              parent.currentMember,
              ["OWNER", "FULL"],
              "صلاحيات حسابك لا تسمح بتعديل إعدادات الطفل ومهامه.",
            );
            if (permErr) return permErr;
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
            const permErr = requirePermission(parent.currentMember, ["OWNER"]);
            if (permErr) return permErr;
            await deleteChildProfile(env.DB, parent.familyId, childId);
            return json({ ok: true });
          }
        }

        // POST /api/parent/pair (OWNER only)
        if (path === "/api/parent/pair" && req.method === "POST") {
          const permErr = requirePermission(parent.currentMember, ["OWNER"]);
          if (permErr) return permErr;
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

        // POST /api/parent/unlink (OWNER only)
        if (path === "/api/parent/unlink" && req.method === "POST") {
          const permErr = requirePermission(parent.currentMember, ["OWNER"]);
          if (permErr) return permErr;
          const body = (await req.json().catch(() => ({}))) as any;
          await unlinkKidDevice(
            env.DB,
            parent.familyId,
            String(body.childId ?? ""),
            String(body.deviceId ?? ""),
          );
          return json({ ok: true });
        }

        // POST /api/parent/confirm-task (all family members)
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

        // POST /api/parent/item-permission (OWNER, FULL, CONTENT)
        if (path === "/api/parent/item-permission" && req.method === "POST") {
          const permErr = requirePermission(
            parent.currentMember,
            ["OWNER", "FULL", "CONTENT"],
            "صلاحيات حسابك لا تسمح بتعديل مكتبة الطفل.",
          );
          if (permErr) return permErr;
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

        // POST /api/parent/store/install (OWNER, FULL, CONTENT)
        if (path === "/api/parent/store/install" && req.method === "POST") {
          const permErr = requirePermission(
            parent.currentMember,
            ["OWNER", "FULL", "CONTENT"],
            "صلاحيات حسابك لا تسمح بإدارة محتوى المتجر.",
          );
          if (permErr) return permErr;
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

        // POST /api/parent/shares (OWNER, FULL, CONTENT)
        if (path === "/api/parent/shares" && req.method === "POST") {
          const permErr = requirePermission(
            parent.currentMember,
            ["OWNER", "FULL", "CONTENT"],
            "صلاحيات حسابك لا تسمح بمشاركة المحتوى.",
          );
          if (permErr) return permErr;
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

        // POST /api/parent/shares/import (OWNER, FULL, CONTENT)
        if (path === "/api/parent/shares/import" && req.method === "POST") {
          const permErr = requirePermission(
            parent.currentMember,
            ["OWNER", "FULL", "CONTENT"],
            "صلاحيات حسابك لا تسمح باستيراد حزم المشاركة.",
          );
          if (permErr) return permErr;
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

        // GET /api/parent/drive/oauth/status
        if (path === "/api/parent/drive/oauth/status" && req.method === "GET") {
          const status = await getFamilyDriveOAuthStatus(env.DB, env, parent.familyId);
          return json(status);
        }

        // GET /api/parent/drive/oauth/start (OWNER only)
        if (path === "/api/parent/drive/oauth/start" && req.method === "GET") {
          const permErr = requirePermission(parent.currentMember, ["OWNER"]);
          if (permErr) return permErr;
          if (!isGoogleOAuthConfigured(env)) {
            return json({
              ok: false,
              configured: false,
              message:
                "لم يتم تفعيل ربط جوجل درايف على الخادم بعد؛ يمكنك لصق رابط المجلد العام يدوياً.",
            });
          }
          const { stateToken } = await createOAuthState(env.DB, parent.familyId, 600);
          const redirectUri = `${appOrigin}/api/drive/oauth/callback`;
          const authUrl = buildGoogleOAuthStartUrl(env, redirectUri, stateToken);
          return json({
            ok: true,
            configured: true,
            authUrl,
          });
        }

        // POST /api/parent/drive/oauth/disconnect (OWNER only)
        if (path === "/api/parent/drive/oauth/disconnect" && req.method === "POST") {
          const permErr = requirePermission(parent.currentMember, ["OWNER"]);
          if (permErr) return permErr;
          await disconnectFamilyDriveAuth(env.DB, parent.familyId);
          return json({ ok: true, connected: false });
        }

        // POST /api/parent/drive-sync (connecting a new URL requires OWNER; re-syncing existing requires OWNER/FULL/CONTENT)
        if (path === "/api/parent/drive-sync" && req.method === "POST") {
          const body = (await req.json().catch(() => ({}))) as any;
          const roleRaw = String(body.role ?? "ROOT").toUpperCase();
          const role =
            roleRaw === "VIDEOS" || roleRaw === "STORIES" || roleRaw === "GAMES" ? roleRaw : "ROOT";
          const rawInput = typeof body.driveUrlOrId === "string" ? body.driveUrlOrId.trim() : "";
          const permErr = rawInput
            ? requirePermission(parent.currentMember, ["OWNER"])
            : requirePermission(
                parent.currentMember,
                ["OWNER", "FULL", "CONTENT"],
                "صلاحيات حسابك لا تسمح بمزامنة مكتبة جوجل درايف.",
              );
          if (permErr) return permErr;
          let targetFolderId: string | null = null;
          if (rawInput) {
            const parsed = parseGoogleDriveIdFromInput(rawInput);
            if (!parsed) {
              return errJson(400, "INVALID_DRIVE_LINK", "يرجى لصق رابط مجلد جوجل درايف صحيح.");
            }
            targetFolderId = parsed.id;
          } else {
            const famFolders = await env.DB
              .prepare(
                `SELECT drive_root_folder_id, drive_videos_folder_id,
                        drive_stories_folder_id, drive_games_folder_id
                 FROM families WHERE id = ?1 LIMIT 1`,
              )
              .bind(parent.familyId)
              .first<{
                drive_root_folder_id: string | null;
                drive_videos_folder_id: string | null;
                drive_stories_folder_id: string | null;
                drive_games_folder_id: string | null;
              }>();
            const savedFolderMap = {
              ROOT: famFolders?.drive_root_folder_id,
              VIDEOS: famFolders?.drive_videos_folder_id,
              STORIES: famFolders?.drive_stories_folder_id,
              GAMES: famFolders?.drive_games_folder_id,
            } as const;
            targetFolderId = savedFolderMap[role] ?? null;
          }
          if (!targetFolderId) {
            return errJson(400, "INVALID_DRIVE_LINK", "يرجى لصق رابط مجلد جوجل درايف صحيح.");
          }
          const oauthAccessToken = await getValidFamilyDriveAccessToken(env.DB, env, parent.familyId);
          const syncRes = await syncFamilyDriveFolder(
            env.DB,
            parent.familyId,
            targetFolderId,
            role,
            env.GOOGLE_DRIVE_API_KEY,
            oauthAccessToken,
          );
          return json({
            ok: true,
            ...syncRes,
            importedCount: syncRes.syncedItems,
          });
        }

        // POST /api/parent/library-item (OWNER, FULL, CONTENT)
        if (path === "/api/parent/library-item" && req.method === "POST") {
          const permErr = requirePermission(
            parent.currentMember,
            ["OWNER", "FULL", "CONTENT"],
            "صلاحيات حسابك لا تسمح بإضافة مواد إلى المكتبة.",
          );
          if (permErr) return permErr;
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

        // DELETE /api/parent/library-item/:itemId (OWNER, FULL, CONTENT)
        const delLibMatch = path.match(/^\/api\/parent\/library-item\/([^/]+)$/);
        if (delLibMatch && req.method === "DELETE") {
          const permErr = requirePermission(
            parent.currentMember,
            ["OWNER", "FULL", "CONTENT"],
            "صلاحيات حسابك لا تسمح بحذف مواد من المكتبة.",
          );
          if (permErr) return permErr;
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
        if (!isPlatformOwner(parentOrErr.telegramUserId, env)) {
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

      // 7C. Owner Content Studio (`GET /api/admin/store/items`, `POST /api/admin/store/upsert`, `POST /api/admin/store/toggle`)
      if (path === "/api/admin/store/items" && req.method === "GET") {
        const parentOrErr = await authenticateParent(req, env);
        if (parentOrErr instanceof Response) return parentOrErr;
        if (!isPlatformOwner(parentOrErr.telegramUserId, env)) {
          return errJson(403, "OWNER_ONLY", "هذا الإجراء مخصص لمالك المنصة فقط.");
        }
        const items = await listAllOfficialStoreItemsForOwner(parentOrErr.telegramUserId, env);
        return json({ ok: true, items });
      }

      if (path === "/api/admin/store/upsert" && req.method === "POST") {
        const parentOrErr = await authenticateParent(req, env);
        if (parentOrErr instanceof Response) return parentOrErr;
        if (!isPlatformOwner(parentOrErr.telegramUserId, env)) {
          return errJson(403, "OWNER_ONLY", "هذا الإجراء مخصص لمالك المنصة فقط.");
        }
        const body = (await req.json().catch(() => ({}))) as any;
        const res = await upsertOfficialStoreItemForOwner(parentOrErr.telegramUserId, env, body);
        return json(res);
      }

      if (path === "/api/admin/store/toggle" && req.method === "POST") {
        const parentOrErr = await authenticateParent(req, env);
        if (parentOrErr instanceof Response) return parentOrErr;
        if (!isPlatformOwner(parentOrErr.telegramUserId, env)) {
          return errJson(403, "OWNER_ONLY", "هذا الإجراء مخصص لمالك المنصة فقط.");
        }
        const body = (await req.json().catch(() => ({}))) as any;
        const rawPub = body.isPublished !== undefined ? body.isPublished : body.is_published;
        if (rawPub === undefined || rawPub === null) {
          return errJson(400, "BAD_REQUEST", "حالة النشر مطلوبة.");
        }
        const isPublished =
          rawPub === true ||
          rawPub === 1 ||
          String(rawPub).toLowerCase() === "true" ||
          String(rawPub) === "1";
        const res = await toggleOfficialStorePublishForOwner(
          parentOrErr.telegramUserId,
          env,
          String(body.itemId ?? body.id ?? ""),
          isPublished,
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
