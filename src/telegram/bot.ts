import {
  checkAndRecordRateLimit,
  escapeHtml,
  extractPairingCode6,
  normalizeDigits,
  nowIso,
  randomId,
  sha256Hex,
  timingSafeEqualHex,
} from "../core/crypto";
import {
  FamilyServiceError,
  acceptFamilyInvite,
  addFamilyMediaItem,
  confirmChildTaskToday,
  createChildProfile,
  createFamilySharePack,
  deleteChildProfile,
  ensureFamilyForParent,
  getCurrentFamilyMember,
  getFamilySharePackByCode,
  importFamilySharePack,
  installStoreItem,
  linkKidDeviceByCode,
  listFamilyChannels,
  listFamilyChildren,
  listFamilySharePacks,
  listStoreAndFamilyLibraryForChild,
  permissionLevelArabicLabel,
  reviewOfficialStoreSubmission,
  safeJsonParse,
  setChildItemPermission,
  submitSharePackForOfficialReview,
  uninstallStoreItem,
  updateChildProfile,
  updateOwnMemberProfile,
  type FamilyChildProfile,
  type FamilySharePack,
  type ParentTaskNotification,
  type PublicFamilySharePack,
} from "../core/family-service";
import {
  buildDirectDriveMediaUrl,
  parseGoogleDriveIdFromInput,
  syncFamilyDriveFolder,
  type FamilyDriveFolderRole,
} from "../drive/connector";
import {
  buildGoogleOAuthStartUrl,
  createOAuthState,
  getFamilyDriveOAuthStatus,
  getValidFamilyDriveAccessToken,
  isGoogleOAuthConfigured,
  uploadFileToFamilyDrive,
  type DriveUploadRole,
} from "../drive/oauth";
import {
  CHILD_PROFILE_COLORS,
  type ChildPlaces,
  type Env,
  type FamilyMemberProfile,
  type FamilyPermissionLevel,
  type PlaceKey,
  type StoreItemKind,
} from "../types";
import {
  answerCallbackQuery,
  answerWidgetQuery,
  downloadTelegramFile,
  editMessageText,
  editMessageWidgetData,
  sendMessage,
  sendWidgetWithFallback,
  type TelegramButtonStyle,
  type TelegramCallbackQuery,
  type TelegramInlineKeyboardButton,
  type TelegramInlineKeyboardMarkup,
  type TelegramMessage,
  type TelegramUpdate,
  type TelegramUser,
  type TelegramWidgetQuery,
} from "./api";
import {
  HADAIQ_HOME_WIDGET_HTML,
  buildHadaiqWidgetState,
} from "./widget";

type PendingDetectedKind =
  | "VIDEO"
  | "IMAGE"
  | "PDF_STORY"
  | "HTML_GAME"
  | "DRIVE_LINK";

interface PendingUploadRow {
  id: string;
  family_id: string;
  telegram_user_id: number;
  chat_id: string;
  detected_kind: PendingDetectedKind;
  suggested_role: string;
  suggested_category: string;
  suggested_title: string;
  telegram_file_id: string | null;
  drive_id_or_url: string | null;
  mime_type: string | null;
  file_name: string | null;
  duration_sec: number;
  byte_size: number;
  expires_at: string;
  created_at: string;
}

const PAIRING_CODE_LINE_RE = /^\s*[0-9\u0660-\u0669\u06F0-\u06F9\s]{6,9}\s*$/;
const SHARE_CODE_LINE_RE = /^\s*HDQ[-\s]?[A-Z0-9\u0660-\u0669\u06F0-\u06F9]{4,12}\s*$/i;
const SHARE_CODE_EMBEDDED_RE = /\bHDQ-[A-Z0-9\u0660-\u0669\u06F0-\u06F9]{4,12}\b/i;
const GOOGLE_DRIVE_HINT_RE = /(?:drive|docs)\.google\.com\/\S+/i;

type StoreGateKey = "vid" | "sto" | "gam" | "tsk";

const STORE_GATES: ReadonlyArray<{
  key: StoreGateKey;
  label: string;
  kinds: readonly StoreItemKind[];
}> = [
  { key: "vid", label: "القنوات والمقاطع", kinds: ["VIDEO_CHANNEL", "VIDEO"] },
  { key: "sto", label: "الكتب والقصص", kinds: ["STORY"] },
  { key: "gam", label: "الألعاب", kinds: ["GAME"] },
  { key: "tsk", label: "مجموعات المهام", kinds: ["TASK_PACK"] },
];

function isStoreGateKey(raw: string): raw is StoreGateKey {
  return raw === "vid" || raw === "sto" || raw === "gam" || raw === "tsk";
}

function getStoreGateMeta(key: StoreGateKey) {
  return STORE_GATES.find((g) => g.key === key) || STORE_GATES[0];
}

function inferStoreGateFromKind(kind: StoreItemKind | "CHANNEL_LOGO"): StoreGateKey {
  if (kind === "STORY") return "sto";
  if (kind === "GAME") return "gam";
  if (kind === "TASK_PACK") return "tsk";
  return "vid";
}

function packKindArabicLabel(kind: StoreItemKind | "CHANNEL_LOGO"): string {
  if (kind === "VIDEO_CHANNEL") return "قناة مقاطع";
  if (kind === "VIDEO") return "مقطع مرئي";
  if (kind === "STORY") return "كتاب وقصة";
  if (kind === "GAME") return "لعبة تفاعلية";
  if (kind === "CHANNEL_LOGO") return "شعار قناة";
  return "مجموعة مهام";
}

function shareStatusArabicLabel(status: FamilySharePack["reviewStatus"]): string {
  if (status === "PENDING_STORE") return "قيد مراجعة المتجر الرسمي";
  if (status === "APPROVED") return "معتمدة في المتجر الرسمي";
  if (status === "REJECTED") return "مرفوضة من المتجر العام";
  return "مشاركة عائلية خاصة";
}

function extractShareCodeFromText(rawText: string): string | null {
  const trimmed = (rawText || "").trim();
  if (!trimmed) return null;
  if (SHARE_CODE_LINE_RE.test(trimmed)) {
    const clean = normalizeDigits(trimmed).toUpperCase().replace(/\s+/g, "");
    return clean.startsWith("HDQ-") ? clean : `HDQ-${clean.slice(3)}`;
  }
  const embedded = trimmed.match(SHARE_CODE_EMBEDDED_RE);
  if (embedded) {
    return normalizeDigits(embedded[0]).toUpperCase();
  }
  return null;
}

function buildAndroidApkReleaseUrl(githubRepo?: string): string | null {
  const raw = (githubRepo || "").trim();
  if (!raw) return null;
  const repoBase =
    raw.startsWith("https://") || raw.startsWith("http://")
      ? raw.replace(/\/+$/, "")
      : `https://github.com/${raw.replace(/^\/+|\/+$/g, "")}`;
  if (!repoBase.startsWith("https://")) return null;
  return `${repoBase}/releases/latest/download/hadaiq-kid.apk`;
}

const CATEGORY_PRESETS: Record<string, string> = {
  sci: "علوم",
  nat: "طبيعة",
  eth: "آداب",
  sto: "قصص",
  gen: "عام",
};

const NEW_VIDEO_CHANNEL_PRESETS: Record<string, string> = {
  nat: "قناة الطبيعة والعلوم",
  tal: "قناة الحكايات",
};

const ENCOURAGEMENT_PRESETS: Record<string, string> = {
  "1": "بارك الله فيك يا بطل، فخورون بإنجازك الجميل اليوم.",
  "2": "أحسنت العمل يا حبيبي، نبتتك تزداد تألقاً وجمالاً.",
  "3": "شكراً لاهتمامك ومثابرتك الطيبة اليوم.",
};

const PLACE_BUTTON_LABELS: Record<Exclude<PlaceKey, "channels">, string> = {
  watch: "المسرح",
  stories: "القراءة والحكايات",
  games: "الألعاب",
  seeds: "المهام اليومية",
};

const ROLE_KEY_TO_AR: Record<string, string> = {
  father: "أب",
  mother: "أم",
  brother: "أخ أكبر",
  grandparent: "جد أو جدة",
  relative: "قريب",
};

const TG_GET_FILE_MAX_BYTES = 20 * 1024 * 1024;

function memberHasPermission(
  member: FamilyMemberProfile,
  allowed: readonly FamilyPermissionLevel[]
): boolean {
  return allowed.includes(member.permissionLevel);
}

async function rejectBotMutationWithoutPermission(
  env: Env,
  callbackId: string,
  member: FamilyMemberProfile,
  allowed: readonly FamilyPermissionLevel[],
  message: string
): Promise<boolean> {
  if (memberHasPermission(member, allowed)) {
    return false;
  }
  await answerCallbackQuery(env, callbackId, message, true);
  return true;
}

function buildDriveFolderWebUrl(folderId: string | null | undefined): string | null {
  const clean = (folderId || "").trim();
  if (!clean) return null;
  return `https://drive.google.com/drive/folders/${encodeURIComponent(clean)}`;
}

const SPROUT_STAGE_LABELS = [
  "بذرة في التراب",
  "برعم أخضر",
  "نبتة مورقة",
  "نبتة مزهرة",
] as const;

function computeSproutStageLabel(child: FamilyChildProfile): string {
  const total = child.tasks.length;
  const doneCount = child.todayCompletedTasks.length;
  const confCount = child.todayConfirmedTasks.length;
  if (total === 0 || (doneCount === 0 && confCount === 0)) {
    return SPROUT_STAGE_LABELS[0];
  }
  if (confCount === 0) {
    return SPROUT_STAGE_LABELS[1];
  }
  if (confCount < total) {
    return SPROUT_STAGE_LABELS[2];
  }
  return SPROUT_STAGE_LABELS[3];
}

const ARABIC_DIGITS = ["0", "1", "2", "3", "4", "5", "6", "7", "8", "9"];
function toArabicDigits(input: number | string): string {
  return String(input);
}

const utf8Encoder = new TextEncoder();

function fitCallbackData(raw: string): string {
  if (utf8Encoder.encode(raw).length <= 64) {
    return raw;
  }
  let out = "";
  for (const ch of raw) {
    const next = out + ch;
    if (utf8Encoder.encode(next).length > 64) break;
    out = next;
  }
  return out;
}

function truncateText(input: string, maxChars: number): string {
  const chars = Array.from((input || "").trim());
  if (chars.length <= maxChars) return chars.join("");
  return `${chars.slice(0, Math.max(1, maxChars - 1)).join("")}…`;
}

function cleanOriginUrl(appOrigin: string): string {
  return (appOrigin || "").trim().replace(/\/+$/, "");
}

function buildWebAppUrl(appOrigin: string, pathAndQuery: string): string | null {
  const origin = cleanOriginUrl(appOrigin);
  if (!origin) return null;
  const suffix = pathAndQuery.startsWith("/") ? pathAndQuery : `/${pathAndQuery}`;
  const full = `${origin}${suffix}`;
  return full.startsWith("https://") ? full : null;
}

function safeWebAppButton(
  text: string,
  appOrigin: string,
  pathAndQuery: string,
  style?: TelegramButtonStyle
): TelegramInlineKeyboardButton | null {
  const url = buildWebAppUrl(appOrigin, pathAndQuery);
  if (!url) return null;
  return {
    text,
    web_app: { url },
    ...(style ? { style } : {}),
  };
}

function safeUrlButton(
  text: string,
  fullUrl: string,
  style?: TelegramButtonStyle
): TelegramInlineKeyboardButton | null {
  if (!fullUrl.startsWith("https://")) return null;
  return {
    text,
    url: fullUrl,
    ...(style ? { style } : {}),
  };
}

function buildActionFooterMarkup(
  appOrigin: string,
  tabQuery: string,
  backAction?: { text: string; callbackData: string }
): TelegramInlineKeyboardMarkup | undefined {
  const row: TelegramInlineKeyboardButton[] = [];
  if (backAction) {
    row.push({
      text: backAction.text,
      callback_data: fitCallbackData(backAction.callbackData),
    });
  }
  const portalBtn = safeWebAppButton(
    "بوابة ولي الأمر",
    appOrigin,
    `/parent/${tabQuery}`,
    "primary"
  );
  if (portalBtn) {
    row.push(portalBtn);
  }
  return row.length > 0 ? { inline_keyboard: [row] } : undefined;
}

async function createChildWithPalette(
  db: D1Database,
  familyId: string,
  existingCount: number,
  name?: string
): Promise<FamilyChildProfile> {
  const nextNum = toArabicDigits(existingCount + 1);
  const color = CHILD_PROFILE_COLORS[existingCount % CHILD_PROFILE_COLORS.length];
  return createChildProfile(db, familyId, {
    name: name || `الطفل ${nextNum}`,
    color,
  });
}

async function listChildrenWithOwnerOnlyStarterFallback(
  db: D1Database,
  familyId: string,
  member: FamilyMemberProfile
): Promise<{ children: FamilyChildProfile[]; active: FamilyChildProfile | null }> {
  const children = await listFamilyChildren(db, familyId);
  if (children.length > 0) {
    return { children, active: children[0] };
  }
  if (!member.isFamilyOwner) {
    return { children: [], active: null };
  }
  const starter = await createChildWithPalette(db, familyId, 0);
  return { children: [starter], active: starter };
}

function mintShortUploadId(): string {
  // Strictly 12 chars (`u_` + 10 chars) so every callback_data stays <= 42 bytes
  return `u_${randomId("").slice(0, 10)}`;
}

function inferArabicCategory(rawText: string): string {
  const s = (rawText || "").toLowerCase();
  if (
    /علوم|علم|فضاء|كواكب|تجرب|اختراع|ذرة|فيزياء|كيمياء|جسم|هندسة|حساب|أرقام|ارقام/.test(
      s
    )
  ) {
    return "علوم";
  }
  if (
    /طبيع|نبات|شجر|زهر|مطر|بحر|غاب|حيوان|طيور|نحل|بذر|حديق|جبل|سماء/.test(s)
  ) {
    return "طبيعة";
  }
  if (
    /آداب|اداب|صلاة|صلاه|قرآن|قران|أذكار|اذكار|أخلاق|اخلاق|صدق|بر|والد|دعاء|قيم|مسجد|رمضان/.test(
      s
    )
  ) {
    return "آداب";
  }
  if (/قصة|قصه|قصص|حكاي|مغامر|رحلة|رحله|فانوس|كتاب|رواية/.test(s)) {
    return "قصص";
  }
  return "قصص";
}

function classifyImageFromCaption(captionOrName: string): {
  role: "CHANNEL_LOGO" | "STORY_COVER" | "STORY_PAGE" | "UNSPECIFIED";
  hintAr: string;
} {
  const s = (captionOrName || "").toLowerCase();
  if (/شعار|ايقونة|أيقونة/.test(s)) {
    return {
      role: "CHANNEL_LOGO",
      hintAr: "يبدو من الوصف أنها <b>شعار لقناة مقاطع</b>.",
    };
  }
  if (/غلاف/.test(s)) {
    return {
      role: "STORY_COVER",
      hintAr: "يبدو من الوصف أنها <b>غلاف لقصة مصورة</b>.",
    };
  }
  if (/قصة|قصه|قصص|صفحة|صفحه|حكاية|حكايه/.test(s)) {
    return {
      role: "STORY_PAGE",
      hintAr: "يبدو من الوصف أنها <b>صفحة أو قصة مصورة</b>.",
    };
  }
  return { role: "UNSPECIFIED", hintAr: "" };
}

function extractCleanMediaTitle(
  caption: string | undefined,
  fileName: string | undefined,
  fallbackTitle: string
): string {
  const firstCaptionLine = (caption || "")
    .split(/\r?\n/)[0]
    .replace(/https?:\/\/\S+/gi, "")
    .trim();
  if (firstCaptionLine) {
    return firstCaptionLine.slice(0, 72);
  }
  if (fileName && fileName.trim()) {
    const stripped = fileName
      .trim()
      .replace(/\.[A-Za-z0-9]{1,6}$/, "")
      .replace(/[_-]+/g, " ")
      .replace(/\s+/g, " ")
      .trim();
    if (stripped) {
      return stripped.slice(0, 72);
    }
  }
  return fallbackTitle;
}

async function createPendingBotUpload(
  db: D1Database,
  row: {
    familyId: string;
    telegramUserId: number;
    chatId: number | string;
    detectedKind: PendingDetectedKind;
    suggestedRole: string;
    suggestedCategory: string;
    suggestedTitle: string;
    telegramFileId?: string | null;
    driveIdOrUrl?: string | null;
    mimeType?: string | null;
    fileName?: string | null;
    durationSec?: number;
    byteSize?: number;
  }
): Promise<string> {
  const id = mintShortUploadId();
  const now = new Date();
  const createdAt = now.toISOString();
  const expiresAt = new Date(now.getTime() + 24 * 60 * 60 * 1000).toISOString();

  await db
    .prepare(
      `INSERT INTO pending_bot_uploads (
        id, family_id, telegram_user_id, chat_id, detected_kind,
        suggested_role, suggested_category, suggested_title,
        telegram_file_id, drive_id_or_url, mime_type, file_name,
        duration_sec, byte_size, expires_at, created_at
      ) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?13, ?14, ?15, ?16)`
    )
    .bind(
      id,
      row.familyId,
      row.telegramUserId,
      String(row.chatId),
      row.detectedKind,
      row.suggestedRole,
      row.suggestedCategory || "عام",
      row.suggestedTitle,
      row.telegramFileId ?? null,
      row.driveIdOrUrl ?? null,
      row.mimeType ?? null,
      row.fileName ?? null,
      Math.max(0, Math.round(row.durationSec ?? 0)),
      Math.max(0, Math.round(row.byteSize ?? 0)),
      expiresAt,
      createdAt
    )
    .run();

  return id;
}

async function loadPendingBotUpload(
  db: D1Database,
  uploadId: string,
  familyId: string
): Promise<PendingUploadRow | null> {
  const row = await db
    .prepare(
      `SELECT id, family_id, telegram_user_id, chat_id, detected_kind,
              suggested_role, suggested_category, suggested_title,
              telegram_file_id, drive_id_or_url, mime_type, file_name,
              duration_sec, byte_size, expires_at, created_at
       FROM pending_bot_uploads
       WHERE id = ?1 AND family_id = ?2
       LIMIT 1`
    )
    .bind(uploadId, familyId)
    .first<PendingUploadRow>();

  if (!row) return null;
  if (row.expires_at <= nowIso()) {
    await db
      .prepare("DELETE FROM pending_bot_uploads WHERE id = ?1")
      .bind(uploadId)
      .run();
    return null;
  }
  return row;
}

async function consumePendingBotUpload(
  db: D1Database,
  uploadId: string,
  familyId: string
): Promise<void> {
  await db
    .prepare("DELETE FROM pending_bot_uploads WHERE id = ?1 AND family_id = ?2")
    .bind(uploadId, familyId)
    .run();
}

type BotAwaitingStateKind = "ADD_CHILD" | "RENAME_CHILD" | "PAIR_CHILD";

interface BotAwaitingState {
  id: string;
  kind: BotAwaitingStateKind;
  childId: string;
  messageId?: number;
}

const BOT_STATE_PREFIX = "BOT_STATE:";

async function clearBotAwaitingState(
  db: D1Database,
  familyId: string,
  telegramUserId: number,
  chatId: number | string
): Promise<void> {
  await db
    .prepare(
      `DELETE FROM pending_bot_uploads
       WHERE family_id = ?1 AND telegram_user_id = ?2 AND chat_id = ?3
         AND suggested_role LIKE 'BOT_STATE:%'`
    )
    .bind(familyId, telegramUserId, String(chatId))
    .run();
}

async function setBotAwaitingState(
  db: D1Database,
  params: {
    familyId: string;
    telegramUserId: number;
    chatId: number | string;
    kind: BotAwaitingStateKind;
    childId?: string;
    messageId?: number;
  }
): Promise<void> {
  await clearBotAwaitingState(
    db,
    params.familyId,
    params.telegramUserId,
    params.chatId
  );
  const id = mintShortUploadId();
  const now = new Date();
  const createdAt = now.toISOString();
  const expiresAt = new Date(now.getTime() + 10 * 60 * 1000).toISOString();

  await db
    .prepare(
      `INSERT INTO pending_bot_uploads (
        id, family_id, telegram_user_id, chat_id, detected_kind,
        suggested_role, suggested_category, suggested_title,
        telegram_file_id, drive_id_or_url, mime_type, file_name,
        duration_sec, byte_size, expires_at, created_at
      ) VALUES (?1, ?2, ?3, ?4, 'DRIVE_LINK', ?5, 'state', ?6, NULL, ?7, NULL, NULL, 0, 0, ?8, ?9)`
    )
    .bind(
      id,
      params.familyId,
      params.telegramUserId,
      String(params.chatId),
      `${BOT_STATE_PREFIX}${params.kind}`,
      params.childId || "",
      params.messageId ? String(params.messageId) : null,
      expiresAt,
      createdAt
    )
    .run();
}

async function loadBotAwaitingState(
  db: D1Database,
  familyId: string,
  telegramUserId: number,
  chatId: number | string
): Promise<BotAwaitingState | null> {
  const row = await db
    .prepare(
      `SELECT id, suggested_role, suggested_title, drive_id_or_url, expires_at
       FROM pending_bot_uploads
       WHERE family_id = ?1 AND telegram_user_id = ?2 AND chat_id = ?3
         AND suggested_role LIKE 'BOT_STATE:%'
       ORDER BY created_at DESC
       LIMIT 1`
    )
    .bind(familyId, telegramUserId, String(chatId))
    .first<{
      id: string;
      suggested_role: string;
      suggested_title: string;
      drive_id_or_url: string | null;
      expires_at: string;
    }>();

  if (!row) return null;
  if (row.expires_at <= nowIso()) {
    await db
      .prepare("DELETE FROM pending_bot_uploads WHERE id = ?1")
      .bind(row.id)
      .run();
    return null;
  }
  const rawKind = row.suggested_role.slice(BOT_STATE_PREFIX.length);
  if (
    rawKind !== "ADD_CHILD" &&
    rawKind !== "RENAME_CHILD" &&
    rawKind !== "PAIR_CHILD"
  ) {
    return null;
  }
  const parsedMsgId = row.drive_id_or_url ? Number(row.drive_id_or_url) : NaN;
  return {
    id: row.id,
    kind: rawKind,
    childId: row.suggested_title || "",
    ...(Number.isFinite(parsedMsgId) && parsedMsgId > 0
      ? { messageId: parsedMsgId }
      : {}),
  };
}

async function renderWidget(
  env: Env,
  chatId: number | string,
  messageId: number | undefined,
  text: string,
  replyMarkup?: TelegramInlineKeyboardMarkup
): Promise<void> {
  const opts = replyMarkup ? { reply_markup: replyMarkup } : undefined;
  if (messageId) {
    const res = await editMessageText(env, chatId, messageId, text, opts);
    if (res.ok) return;
    const desc = (res.description || "").toLowerCase();
    if (desc.includes("message is not modified")) return;
  }
  await sendMessage(env, chatId, text, opts);
}

function formatChildrenCountAr(count: number): string {
  if (count === 0) return "لا يوجد أطفال بعد";
  if (count === 1) return "طفل واحد";
  if (count === 2) return "طفلان";
  if (count <= 10) return `${toArabicDigits(count)} أطفال`;
  return `${toArabicDigits(count)} طفلاً`;
}

function formatDevicesCountAr(count: number): string {
  if (count === 0) return "لا توجد أجهزة مرتبطة";
  if (count === 1) return "جهاز واحد مرتبط";
  if (count === 2) return "جهازان مرتبطان";
  if (count <= 10) return `${toArabicDigits(count)} أجهزة مرتبطة`;
  return `${toArabicDigits(count)} جهازاً مرتبطاً`;
}

function formatChildDeviceBadgeAr(count: number): string {
  if (count === 0) return "غير مرتبط بعد";
  if (count === 1) return "جهاز مرتبط";
  if (count === 2) return "جهازان مرتبطان";
  return `${toArabicDigits(count)} أجهزة مرتبطة`;
}

/* -------------------- Keyboards & Views Builders -------------------- */

function buildWelcomeHomeMarkup(
  appOrigin: string,
  _githubRepo?: string,
  childrenCount?: number
): TelegramInlineKeyboardMarkup {
  const kidsLabel =
    typeof childrenCount === "number"
      ? `أطفالي (${toArabicDigits(childrenCount)})`
      : "أطفالي";

  const portalBtn: TelegramInlineKeyboardButton =
    safeWebAppButton("لوحة الأسرة", appOrigin, "/parent/", "primary") ?? {
      text: "لوحة الأسرة",
      callback_data: fitCallbackData("menu:garden"),
      style: "primary",
    };

  const rows: TelegramInlineKeyboardButton[][] = [
    [
      portalBtn,
      {
        text: "ربط جهاز الطفل",
        callback_data: fitCallbackData("kidlink"),
        style: "success",
      },
    ],
    [
      {
        text: kidsLabel,
        callback_data: fitCallbackData("child:list"),
      },
      {
        text: "المحتوى والدرايف",
        callback_data: fitCallbackData("menu:store"),
      },
    ],
  ];

  return { inline_keyboard: rows };
}

function buildHomeDashboardView(
  familyTitle: string,
  children: FamilyChildProfile[],
  appOrigin: string,
  githubRepo?: string
): { text: string; reply_markup: TelegramInlineKeyboardMarkup } {
  const childCount = children.length;
  const deviceCount = children.reduce((sum, ch) => sum + ch.devices.length, 0);
  const text =
    `<b>حدائق · ${escapeHtml(familyTitle)}</b>\n` +
    `مساحة أطفالك الهادئة بدون إعلانات — لديك <b>${formatChildrenCountAr(childCount)}</b> و<b>${formatDevicesCountAr(deviceCount)}</b>.\n` +
    `أرسل هنا رمز الربط (6 أرقام) أو أي مقطع أو كتاب لإضافته فوراً.`;
  return {
    text,
    reply_markup: buildWelcomeHomeMarkup(appOrigin, githubRepo, childCount),
  };
}

function buildChildrenListView(
  children: FamilyChildProfile[],
  member: FamilyMemberProfile,
  appOrigin: string
): { text: string; reply_markup: TelegramInlineKeyboardMarkup } {
  const deviceCount = children.reduce((sum, ch) => sum + ch.devices.length, 0);
  const listLines =
    children.length > 0
      ? children
          .map(
            (ch) =>
              `• <b>${escapeHtml(ch.name)}</b> — ${formatChildDeviceBadgeAr(ch.devices.length)}`
          )
          .join("\n")
      : "• لم يُضف أي طفل بعد. اضغط «إضافة طفل» للبدء.";

  const text =
    `<b>أطفالي (${toArabicDigits(children.length)})</b>\n\n` +
    `الأجهزة المرتبطة: <b>${formatDevicesCountAr(deviceCount)}</b>\n\n` +
    `${listLines}\n\n` +
    `اختر طفلاً للتحكم بإعداداته ووقته وربط أجهزته:`;

  const rows: TelegramInlineKeyboardButton[][] = [];
  for (const ch of children.slice(0, 8)) {
    rows.push([
      {
        text: `${truncateText(ch.name, 18)} · ${formatChildDeviceBadgeAr(ch.devices.length)}`,
        callback_data: fitCallbackData(`kidv:${ch.id}`),
      },
    ]);
  }

  if (member.isFamilyOwner) {
    rows.push([
      {
        text: "إضافة طفل",
        callback_data: fitCallbackData("child:add"),
        style: "primary",
      },
    ]);
  }

  const navRow: TelegramInlineKeyboardButton[] = [
    {
      text: "رجوع",
      callback_data: fitCallbackData("menu:home"),
    },
  ];
  const portalBtn = safeWebAppButton("لوحة الأسرة", appOrigin, "/parent/?tab=controls");
  if (portalBtn) {
    navRow.push(portalBtn);
  }
  rows.push(navRow);

  return { text, reply_markup: { inline_keyboard: rows } };
}

function buildOnboardingStep1View(
  familyTitle: string
): { text: string; reply_markup: TelegramInlineKeyboardMarkup } {
  return {
    text:
      `<b>أهلاً بك في «حدائق»</b>\n` +
      `مساحة هادئة لأطفالك بلا إعلانات، جاهزة الآن لـ <b>${escapeHtml(familyTitle)}</b>.\n\n` +
      `اختر صفتك في الأسرة للبدء:`,
    reply_markup: {
      inline_keyboard: [
        [
          { text: "أب", callback_data: fitCallbackData("onb:role:father") },
          { text: "أم", callback_data: fitCallbackData("onb:role:mother") },
        ],
        [
          { text: "أخ أكبر", callback_data: fitCallbackData("onb:role:brother") },
          { text: "جد أو جدة", callback_data: fitCallbackData("onb:role:grandparent") },
        ],
      ],
    },
  };
}

function buildOnboardingStep2View(
  relationLabel: string
): { text: string; reply_markup: TelegramInlineKeyboardMarkup } {
  return {
    text:
      `تم اعتماد صفتك: <b>${escapeHtml(relationLabel)}</b>\n\n` +
      `<b>ربط جوجل درايف (اختياري)</b>\n` +
      `اربط درايف بضغطة واحدة لتُحفظ ملفات أطفالك تلقائياً بمساحة 15 جيجابايت مجانية، أو أكمل مباشرة الآن.`,
    reply_markup: {
      inline_keyboard: [
        [
          {
            text: "ربط جوجل درايف",
            callback_data: fitCallbackData("drv:connect"),
            style: "success",
          },
        ],
        [
          {
            text: "لماذا نطلبه؟",
            callback_data: fitCallbackData("onb:why_drive"),
          },
          {
            text: "أكمل مباشرة",
            callback_data: fitCallbackData("onb:finish"),
            style: "primary",
          },
        ],
        [
          {
            text: "رجوع",
            callback_data: fitCallbackData("onb:step1"),
          },
        ],
      ],
    },
  };
}

function buildOnboardingWhyDriveView(): {
  text: string;
  reply_markup: TelegramInlineKeyboardMarkup;
} {
  return {
    text:
      `<b>لماذا نرشّح ربط جوجل درايف؟</b>\n\n` +
      `• <b>الخصوصية التامة:</b> نصل فقط لمجلد «حدائق» الخاص بعائلتك.\n` +
      `• <b>مقاطع كبيرة بسلاسة:</b> مساحة 15 جيجابايت مجانية لحفظ المقاطع والكتب تلقائياً.`,
    reply_markup: {
      inline_keyboard: [
        [
          {
            text: "ربط جوجل درايف",
            callback_data: fitCallbackData("drv:connect"),
            style: "success",
          },
        ],
        [
          {
            text: "أكمل مباشرة",
            callback_data: fitCallbackData("onb:finish"),
            style: "primary",
          },
        ],
        [
          {
            text: "رجوع",
            callback_data: fitCallbackData("onb:step2"),
          },
        ],
      ],
    },
  };
}

function buildOnboardingStep3View(
  appOrigin: string
): { text: string; reply_markup: TelegramInlineKeyboardMarkup } {
  const origin = cleanOriginUrl(appOrigin);
  const installUrl = origin ? `${origin}/install` : "";
  const installBtn = installUrl
    ? safeUrlButton("جهّز جهاز الطفل", installUrl, "primary")
    : null;
  const portalBtn = safeWebAppButton("افتح لوحة الأسرة", appOrigin, "/parent/", "primary");

  const row: TelegramInlineKeyboardButton[] = [];
  if (installBtn) {
    row.push(installBtn);
  } else {
    row.push({
      text: "جهّز جهاز الطفل",
      callback_data: fitCallbackData("kidlink"),
      style: "primary",
    });
  }
  if (portalBtn) {
    row.push(portalBtn);
  } else {
    row.push({
      text: "أطفالي",
      callback_data: fitCallbackData("child:list"),
    });
  }

  return {
    text:
      `<b>مساحة عائلتك جاهزة الآن!</b>\n\n` +
      `اضغط «جهّز جهاز الطفل» لفتح شاشة الطفل على التابلت أو الهاتف، أو افتح «لوحة الأسرة» للتحكم الكامل وإدارة المهام والمحتوى.`,
    reply_markup: {
      inline_keyboard: [
        row,
        [
          {
            text: "القائمة الرئيسية",
            callback_data: fitCallbackData("menu:home"),
          },
        ],
      ],
    },
  };
}

function buildKidsQuickControlView(
  children: FamilyChildProfile[],
  selectedChild: FamilyChildProfile,
  appOrigin: string,
  member?: FamilyMemberProfile
): { text: string; reply_markup: TelegramInlineKeyboardMarkup } {
  const doneCount = selectedChild.todayCompletedTasks.length;
  const confCount = selectedChild.todayConfirmedTasks.length;
  const watchedMin = Math.round((selectedChild.todayWatchedSec || 0) / 60);
  const quotaDay = selectedChild.rules.quota_min.day;
  const isQuiet = Boolean(selectedChild.rules.quiet_mode);

  const text =
    `<b>إعدادات «${escapeHtml(selectedChild.name)}» السريعة</b>\n\n` +
    `• الأجهزة المرتبطة: <b>${formatChildDeviceBadgeAr(selectedChild.devices.length)}</b>\n` +
    `• وقت الشاشة اليوم: <b>${toArabicDigits(watchedMin)} من ${toArabicDigits(quotaDay)} دقيقة</b>\n` +
    `• وضع الهدوء: <b>${isQuiet ? "مفعّل" : "متوقف"}</b>\n` +
    `• مهام اليوم: المنجز <b>${toArabicDigits(doneCount)}</b> · المؤكد <b>${toArabicDigits(confCount)}</b>\n\n` +
    `تحكّم بالأقسام والوقت ووضع الهدوء لشاشة «${escapeHtml(selectedChild.name)}»:`;

  const rows: TelegramInlineKeyboardButton[][] = [];

  if (children.length > 1) {
    const switcherRow: TelegramInlineKeyboardButton[] = children
      .slice(0, 4)
      .map((ch) => ({
        text:
          ch.id === selectedChild.id
            ? `المحدد: ${truncateText(ch.name, 12)}`
            : truncateText(ch.name, 16),
        callback_data: fitCallbackData(`kidv:${ch.id}`),
      }));
    rows.push(switcherRow);
  }

  const placeBtn = (
    key: Exclude<PlaceKey, "channels">
  ): TelegramInlineKeyboardButton => {
    const label = PLACE_BUTTON_LABELS[key];
    const isOn = selectedChild.places[key] !== false;
    return {
      text: `${label}: ${isOn ? "مفعّل" : "متوقف"}`,
      callback_data: fitCallbackData(`tab:${selectedChild.id}:${key}`),
      ...(isOn ? { style: "success" as const } : {}),
    };
  };

  rows.push([placeBtn("watch"), placeBtn("stories")]);
  rows.push([placeBtn("games"), placeBtn("seeds")]);

  const presetBtn = (mins: number): TelegramInlineKeyboardButton => ({
    text: `${toArabicDigits(mins)} د`,
    callback_data: fitCallbackData(`qtp:${selectedChild.id}:${mins}`),
    ...(quotaDay === mins ? { style: "primary" as const } : {}),
  });

  rows.push([
    {
      text: "−15 د",
      callback_data: fitCallbackData(`qtstep:${selectedChild.id}:-15`),
    },
    presetBtn(30),
    presetBtn(60),
    presetBtn(90),
    {
      text: "+15 د",
      callback_data: fitCallbackData(`qtstep:${selectedChild.id}:+15`),
    },
  ]);

  rows.push([
    {
      text: isQuiet ? "وضع الهدوء: مفعّل" : "وضع الهدوء: متوقف",
      callback_data: fitCallbackData(`quiet:${selectedChild.id}`),
      ...(isQuiet ? { style: "danger" as const } : {}),
    },
    {
      text: "حالة البستان",
      callback_data: fitCallbackData(`garden:${selectedChild.id}`),
    },
    {
      text: "رسالة تشجيع",
      callback_data: fitCallbackData(`enc:${selectedChild.id}`),
    },
  ]);

  const isOwner = !member || member.isFamilyOwner;
  const canRename = !member || memberHasPermission(member, ["OWNER", "FULL"]);
  const manageRow: TelegramInlineKeyboardButton[] = [];
  if (isOwner) {
    manageRow.push({
      text: "ربط جهاز",
      callback_data: fitCallbackData(`child:pair:${selectedChild.id}`),
      style: "primary",
    });
  }
  if (canRename) {
    manageRow.push({
      text: "تغيير الاسم",
      callback_data: fitCallbackData(`child:ren:${selectedChild.id}`),
    });
  }
  if (isOwner) {
    manageRow.push({
      text: "حذف الطفل",
      callback_data: fitCallbackData(`child:del:${selectedChild.id}`),
      style: "danger",
    });
  }
  if (manageRow.length > 0) {
    rows.push(manageRow);
  }

  const portalBtn = safeWebAppButton(
    "افتح لوحة الأسرة",
    appOrigin,
    `/parent/?tab=controls&child=${selectedChild.id}`,
    "primary"
  );
  if (portalBtn) {
    rows.push([portalBtn]);
  }

  rows.push([
    {
      text: "رجوع لقائمة الأطفال",
      callback_data: fitCallbackData("child:list"),
    },
    {
      text: "القائمة الرئيسية",
      callback_data: fitCallbackData("menu:home"),
    },
  ]);

  return { text, reply_markup: { inline_keyboard: rows } };
}

function buildGardenView(
  children: FamilyChildProfile[],
  selectedChild: FamilyChildProfile,
  appOrigin: string
): { text: string; reply_markup: TelegramInlineKeyboardMarkup } {
  const doneSet = new Set(selectedChild.todayCompletedTasks);
  const confSet = new Set(selectedChild.todayConfirmedTasks);
  const stageLabel = computeSproutStageLabel(selectedChild);

  const taskLines =
    selectedChild.tasks.length > 0
      ? selectedChild.tasks
          .map((t) => {
            const stateText = confSet.has(t.id)
              ? "مؤكدة"
              : doneSet.has(t.id)
              ? "بانتظار التأكيد"
              : "لم تُنجز بعد";
            return `• <b>${escapeHtml(t.title)}</b>: ${stateText}`;
          })
          .join("\n")
      : "• لا توجد مهام مسجلة لهذا اليوم.";

  const unconfirmedTasks = selectedChild.tasks.filter(
    (t) => !confSet.has(t.id)
  );

  const text =
    `<b>اليوم وبستان «${escapeHtml(selectedChild.name)}»</b>\n\n` +
    `• مرحلة النبتة الحالية: <b>${stageLabel}</b>\n` +
    `• المهام اليوم: المنجز <b>${toArabicDigits(doneSet.size)}</b> · المؤكد <b>${toArabicDigits(confSet.size)}</b> من <b>${toArabicDigits(selectedChild.tasks.length)}</b>\n\n` +
    `${taskLines}`;

  const rows: TelegramInlineKeyboardButton[][] = [];

  if (children.length > 1) {
    rows.push(
      children.slice(0, 4).map((ch) => ({
        text:
          ch.id === selectedChild.id
            ? `المحدد: ${truncateText(ch.name, 12)}`
            : truncateText(ch.name, 16),
        callback_data: fitCallbackData(`garden:${ch.id}`),
      }))
    );
  }

  for (const task of unconfirmedTasks.slice(0, 6)) {
    rows.push([
      {
        text: `تأكيد · ${truncateText(task.title, 26)}`,
        callback_data: fitCallbackData(`cf:${selectedChild.id}:${task.id}`),
        style: "success",
      },
    ]);
  }

  rows.push([
    {
      text: "رسالة تشجيع",
      callback_data: fitCallbackData(`enc:${selectedChild.id}`),
    },
    {
      text: "الإعدادات السريعة",
      callback_data: fitCallbackData(`kidv:${selectedChild.id}`),
    },
  ]);

  const portalBtn = safeWebAppButton(
    "بوابة ولي الأمر",
    appOrigin,
    `/parent/?tab=today&child=${selectedChild.id}`,
    "primary"
  );
  if (portalBtn) {
    rows.push([portalBtn]);
  }

  rows.push([
    {
      text: "رجوع",
      callback_data: fitCallbackData("menu:home"),
    },
  ]);

  return { text, reply_markup: { inline_keyboard: rows } };
}

function buildQuietControlView(
  children: FamilyChildProfile[],
  appOrigin: string
): { text: string; reply_markup: TelegramInlineKeyboardMarkup } {
  const statusLines = children
    .map((ch) => {
      const isQuiet = Boolean(ch.rules.quiet_mode);
      return `• <b>${escapeHtml(ch.name)}</b>: ${isQuiet ? "مفعّل" : "متوقف"}`;
    })
    .join("\n");

  const text =
    `<b>وضع الهدوء الفوري</b>\n\n` +
    `عند تفعيل وضع الهدوء الفوري يتوقف قسم المسرح والمقاطع والألعاب مؤقتاً لتهدئة وقت الشاشة، مع بقاء القراءة والحكايات والمهام اليومية متاحة.\n\n` +
    `${statusLines}`;

  const rows: TelegramInlineKeyboardButton[][] = children
    .slice(0, 6)
    .map((ch) => {
      const isQuiet = Boolean(ch.rules.quiet_mode);
      return [
        {
          text: `${isQuiet ? "إيقاف الهدوء (مفعّل)" : "تفعيل الهدوء (متوقف)"} · ${truncateText(ch.name, 14)}`,
          callback_data: fitCallbackData(`quiet:${ch.id}`),
          ...(isQuiet ? { style: "danger" as const } : {}),
        },
      ];
    });

  if (children[0]) {
    const portalBtn = safeWebAppButton(
      "بوابة ولي الأمر",
      appOrigin,
      `/parent/?tab=controls&child=${children[0].id}`,
      "primary"
    );
    if (portalBtn) {
      rows.push([portalBtn]);
    }
  }

  rows.push([
    {
      text: "رجوع",
      callback_data: fitCallbackData("menu:home"),
    },
  ]);

  return { text, reply_markup: { inline_keyboard: rows } };
}

async function buildStoreGatesHomeView(
  db: D1Database,
  familyId: string,
  children: FamilyChildProfile[],
  selectedChild: FamilyChildProfile,
  appOrigin: string
): Promise<{ text: string; reply_markup: TelegramInlineKeyboardMarkup }> {
  const lib = await listStoreAndFamilyLibraryForChild(
    db,
    familyId,
    selectedChild.id
  );
  const allItems = lib.allItems;

  const gateStats = STORE_GATES.map((gate) => {
    const items = allItems.filter((item) =>
      (gate.kinds as readonly string[]).includes(item.itemKind)
    );
    const enabledCount = items.filter((item) => item.enabled).length;
    return {
      ...gate,
      total: items.length,
      enabledCount,
    };
  });

  const summaryLines = gateStats
    .map(
      (g) =>
        `• <b>${g.label}</b>: ${toArabicDigits(g.enabledCount)} من ${toArabicDigits(g.total)}`
    )
    .join("\n");

  const text =
    `<b>المكتبة والمتجر · «${escapeHtml(selectedChild.name)}»</b>\n\n` +
    `اختر إحدى البوابات الأربع لإدارة المحتوى لطفلك أو تثبيته لجميع الأطفال:\n\n` +
    `${summaryLines}`;

  const rows: TelegramInlineKeyboardButton[][] = [];

  if (children.length > 1) {
    rows.push(
      children.slice(0, 4).map((ch) => ({
        text:
          ch.id === selectedChild.id
            ? `المحدد: ${truncateText(ch.name, 12)}`
            : truncateText(ch.name, 16),
        callback_data: fitCallbackData(`stv:${ch.id}`),
      }))
    );
  }

  rows.push([
    {
      text: `${gateStats[0].label} (${toArabicDigits(gateStats[0].total)})`,
      callback_data: fitCallbackData(`stcat:${selectedChild.id}:vid:0`),
    },
    {
      text: `${gateStats[1].label} (${toArabicDigits(gateStats[1].total)})`,
      callback_data: fitCallbackData(`stcat:${selectedChild.id}:sto:0`),
    },
  ]);
  rows.push([
    {
      text: `${gateStats[2].label} (${toArabicDigits(gateStats[2].total)})`,
      callback_data: fitCallbackData(`stcat:${selectedChild.id}:gam:0`),
    },
    {
      text: `${gateStats[3].label} (${toArabicDigits(gateStats[3].total)})`,
      callback_data: fitCallbackData(`stcat:${selectedChild.id}:tsk:0`),
    },
  ]);

  rows.push([
    {
      text: "شارك مع أهل أو أصدقاء بكود",
      callback_data: fitCallbackData("menu:share"),
    },
  ]);

  const portalBtn = safeWebAppButton(
    "المكتبة الكاملة في لوحة الأسرة",
    appOrigin,
    `/parent/?tab=library&child=${selectedChild.id}`,
    "primary"
  );
  if (portalBtn) {
    rows.push([portalBtn]);
  }

  rows.push([
    {
      text: "رجوع",
      callback_data: fitCallbackData("menu:home"),
    },
  ]);

  return { text, reply_markup: { inline_keyboard: rows } };
}

async function buildStoreGateItemsView(
  db: D1Database,
  familyId: string,
  children: FamilyChildProfile[],
  selectedChild: FamilyChildProfile,
  gateKey: StoreGateKey,
  appOrigin: string,
  page = 0
): Promise<{ text: string; reply_markup: TelegramInlineKeyboardMarkup }> {
  const gate = getStoreGateMeta(gateKey);
  const lib = await listStoreAndFamilyLibraryForChild(
    db,
    familyId,
    selectedChild.id
  );
  const filteredItems = lib.allItems.filter((i) =>
    (gate.kinds as readonly string[]).includes(i.itemKind)
  );
  const enabledCount = filteredItems.filter((i) => i.enabled).length;

  const PAGE_SIZE = 4;
  const totalPages = Math.max(1, Math.ceil(filteredItems.length / PAGE_SIZE));
  const safePage = Math.max(0, Math.min(page, totalPages - 1));
  const pageItems = filteredItems.slice(
    safePage * PAGE_SIZE,
    (safePage + 1) * PAGE_SIZE
  );

  const pageLine =
    totalPages > 1
      ? ` · صفحة <b>${toArabicDigits(safePage + 1)}</b> من <b>${toArabicDigits(totalPages)}</b>`
      : "";

  const text =
    filteredItems.length > 0
      ? `<b>${gate.label} · «${escapeHtml(selectedChild.name)}»</b>\n\n` +
        `المتاح لطفلك: <b>${toArabicDigits(enabledCount)}</b> من أصل <b>${toArabicDigits(filteredItems.length)}</b>${pageLine}\n` +
        `اضغط على العنوان لتفعيله أو إخفائه لـ «${escapeHtml(selectedChild.name)}»، أو ثبّته للجميع:`
      : `<b>${gate.label} · «${escapeHtml(selectedChild.name)}»</b>\n\n` +
        `لا توجد مواد في هذه البوابة حالياً. يمكنك إرسال ملفات أو روابط في المحادثة أو استيراد حزمة مشاركة عائلية.`;

  const rows: TelegramInlineKeyboardButton[][] = [];

  if (children.length > 1) {
    rows.push(
      children.slice(0, 4).map((ch) => ({
        text:
          ch.id === selectedChild.id
            ? `المحدد: ${truncateText(ch.name, 12)}`
            : truncateText(ch.name, 16),
        callback_data: fitCallbackData(`stcat:${ch.id}:${gateKey}:0`),
      }))
    );
  }

  for (const item of pageItems) {
    rows.push([
      {
        text: `${item.enabled ? "مفعّل" : "متوقف"} · ${truncateText(item.title, 22)} · ${truncateText(selectedChild.name, 10)}`,
        callback_data: fitCallbackData(
          `st:${selectedChild.id}:${gateKey}:${safePage}:${item.id}`
        ),
        ...(item.enabled ? { style: "success" as const } : {}),
      },
    ]);
    rows.push([
      {
        text: "تثبيت للجميع",
        callback_data: fitCallbackData(
          `sta:${selectedChild.id}:${gateKey}:${safePage}:${item.id}`
        ),
      },
      {
        text: "إزالة من الجميع",
        callback_data: fitCallbackData(
          `stu:${selectedChild.id}:${gateKey}:${safePage}:${item.id}`
        ),
      },
    ]);
  }

  if (totalPages > 1) {
    const navRow: TelegramInlineKeyboardButton[] = [];
    if (safePage > 0) {
      navRow.push({
        text: "السابق",
        callback_data: fitCallbackData(
          `stcat:${selectedChild.id}:${gateKey}:${safePage - 1}`
        ),
      });
    }
    if (safePage < totalPages - 1) {
      navRow.push({
        text: "التالي",
        callback_data: fitCallbackData(
          `stcat:${selectedChild.id}:${gateKey}:${safePage + 1}`
        ),
      });
    }
    if (navRow.length > 0) rows.push(navRow);
  }

  rows.push([
    {
      text: "رجوع للبوابات الأربع",
      callback_data: fitCallbackData(`stv:${selectedChild.id}`),
    },
    {
      text: "القائمة الرئيسية",
      callback_data: fitCallbackData("menu:home"),
    },
  ]);

  const portalBtn = safeWebAppButton(
    "المكتبة الكاملة في لوحة الأسرة",
    appOrigin,
    `/parent/?tab=library&child=${selectedChild.id}`,
    "primary"
  );
  if (portalBtn) {
    rows.push([portalBtn]);
  }

  return { text, reply_markup: { inline_keyboard: rows } };
}

async function buildShareHomeView(
  db: D1Database,
  familyId: string,
  appOrigin: string
): Promise<{ text: string; reply_markup: TelegramInlineKeyboardMarkup }> {
  const myPacks = await listFamilySharePacks(db, familyId);

  const packLines =
    myPacks.length > 0
      ? `\n\n<b>حزم المشاركة التي أنشأتها:</b>\n` +
        myPacks
          .slice(0, 5)
          .map(
            (p) =>
              `• <code>${escapeHtml(p.shareCode)}</code> · ${escapeHtml(p.title)} (${packKindArabicLabel(p.packKind)} · ${shareStatusArabicLabel(p.reviewStatus)})`
          )
          .join("\n")
      : "";

  const text =
    `<b>مشاركة عائلية — شارك مع أهل أو أصدقاء بكود</b>\n\n` +
    `يمكنك إنشاء رمز مشاركة لقنواتك أو قصصك أو ألعابك أو مجموعة مهام أطفالك وإرساله عبر واتساب أو تليجرام.\n` +
    `وللاستيراد من عائلة أخرى، <b>أرسل رمز المشاركة هنا مباشرة في المحادثة</b>.${packLines}`;

  const rows: TelegramInlineKeyboardButton[][] = [
    [
      {
        text: "إنشاء كود لقناة أو محتوى",
        callback_data: fitCallbackData("shnew:media"),
        style: "primary",
      },
      {
        text: "إنشاء كود لمجموعة مهام",
        callback_data: fitCallbackData("shnew:tasks"),
      },
    ],
    [
      {
        text: "استيراد رمز مشاركة",
        callback_data: fitCallbackData("shhelp:import"),
      },
      {
        text: "المكتبة والمتجر",
        callback_data: fitCallbackData("menu:store"),
      },
    ],
  ];

  for (const pack of myPacks.slice(0, 4)) {
    rows.push([
      {
        text: `${pack.shareCode} · ${truncateText(pack.title, 22)}`,
        callback_data: fitCallbackData(`shview:${pack.id}`),
      },
    ]);
  }

  const portalBtn = safeWebAppButton(
    "إدارة المشاركات في لوحة الأسرة",
    appOrigin,
    "/parent/?tab=library",
    "primary"
  );
  if (portalBtn) {
    rows.push([portalBtn]);
  }

  rows.push([
    {
      text: "رجوع",
      callback_data: fitCallbackData("menu:home"),
    },
  ]);

  return { text, reply_markup: { inline_keyboard: rows } };
}

function buildSharePackDetailView(
  pack: FamilySharePack,
  appOrigin: string
): { text: string; reply_markup: TelegramInlineKeyboardMarkup } {
  const statusLine = shareStatusArabicLabel(pack.reviewStatus);
  const text =
    `<b>حزمة مشاركة عائلية</b>\n\n` +
    `• العنوان: <b>${escapeHtml(pack.title)}</b>\n` +
    `• النوع: <b>${packKindArabicLabel(pack.packKind)}</b> · التصنيف: <b>${escapeHtml(pack.category)}</b>\n` +
    `• رمز المشاركة: <code>${escapeHtml(pack.shareCode)}</code>\n` +
    `• الحالة: <b>${statusLine}</b>\n\n` +
    `شارك الرمز <code>${escapeHtml(pack.shareCode)}</code> مع من تحب ليتمكن من تثبيت الحزمة فوراً في عائلته.`;

  const rows: TelegramInlineKeyboardButton[][] = [];
  if (pack.reviewStatus === "PRIVATE" || pack.reviewStatus === "REJECTED") {
    rows.push([
      {
        text: "اقتراح للمتجر الرسمي",
        callback_data: fitCallbackData(`shsub:${pack.id}`),
        style: "success",
      },
    ]);
  }
  rows.push([
    {
      text: "قائمة المشاركة العائلية",
      callback_data: fitCallbackData("menu:share"),
    },
    {
      text: "المكتبة والمتجر",
      callback_data: fitCallbackData("menu:store"),
    },
  ]);

  const portalBtn = safeWebAppButton(
    "بوابة ولي الأمر",
    appOrigin,
    "/parent/?tab=library",
    "primary"
  );
  if (portalBtn) {
    rows.push([portalBtn]);
  }

  return { text, reply_markup: { inline_keyboard: rows } };
}

function buildSharePreviewView(
  pack: PublicFamilySharePack,
  children: FamilyChildProfile[]
): { text: string; reply_markup: TelegramInlineKeyboardMarkup } {
  const tasksCount =
    pack.packKind === "TASK_PACK" && Array.isArray(pack.payload.tasks)
      ? pack.payload.tasks.length
      : 0;
  const videosCount =
    pack.packKind === "VIDEO_CHANNEL" && Array.isArray(pack.payload.videos)
      ? pack.payload.videos.length
      : 0;

  const extraDetail =
    tasksCount > 0
      ? `\n• عدد المهام: <b>${toArabicDigits(tasksCount)}</b>`
      : videosCount > 0
      ? `\n• عدد المقاطع: <b>${toArabicDigits(videosCount)}</b>`
      : "";

  const text =
    `مشاركة عائلية من: ${escapeHtml(pack.creatorName)} — ليست من المتجر الرسمي\n\n` +
    `• العنوان: <b>${escapeHtml(pack.title)}</b>\n` +
    `• النوع: <b>${packKindArabicLabel(pack.packKind)}</b> · التصنيف: <b>${escapeHtml(pack.category)}</b>\n` +
    `• الرمز: <code>${escapeHtml(pack.shareCode)}</code>${extraDetail}\n\n` +
    `اختر لمن تريد تثبيت هذه الحزمة في عائلتك:`;

  const rows: TelegramInlineKeyboardButton[][] = [
    [
      {
        text: "تثبيت للجميع",
        callback_data: fitCallbackData(`shimp:${pack.shareCode}:ALL`),
        style: "success",
      },
    ],
  ];

  for (const child of children.slice(0, 4)) {
    rows.push([
      {
        text: `تثبيت لـ ${truncateText(child.name, 18)}`,
        callback_data: fitCallbackData(`shimp:${pack.shareCode}:${child.id}`),
        style: "primary",
      },
    ]);
  }

  rows.push([
    {
      text: "تجاهل",
      callback_data: fitCallbackData(`shign:${pack.shareCode}`),
    },
  ]);

  return { text, reply_markup: { inline_keyboard: rows } };
}

function renderKidLinkScreen(
  appOrigin: string,
  githubRepo?: string
): {
  text: string;
  reply_markup: TelegramInlineKeyboardMarkup;
} {
  const origin = cleanOriginUrl(appOrigin);
  const installUrl = origin ? `${origin}/install` : "";
  const kidUrl = origin ? `${origin}/kid/` : "";
  const cleanBase = cleanOriginUrl(appOrigin);
  const apkUrl = cleanBase && buildAndroidApkReleaseUrl(githubRepo) ? `${cleanBase}/download/hadaiq-kid.apk` : null;

  const apkLine = apkUrl
    ? `\nأو حمّل <b>تطبيق أندرويد</b> مباشرة من الزر بالأسفل.`
    : "";

  const text =
    `<b>ربط جهاز الطفل في 3 خطوات</b>\n\n` +
    `1. افتح شاشة الطفل على جواله أو جهازه اللوحي.\n` +
    `2. سيظهر رمز من 6 أرقام على الشاشة.\n` +
    `3. أرسل الرمز هنا في المحادثة ليرتبط الجهاز فوراً.${apkLine}`;

  const rows: TelegramInlineKeyboardButton[][] = [];
  const openKidBtn = installUrl
    ? safeUrlButton("فتح شاشة الطفل", installUrl, "success")
    : kidUrl
    ? safeUrlButton("فتح شاشة الطفل", kidUrl, "success")
    : null;
  if (openKidBtn) {
    rows.push([openKidBtn]);
  }
  if (apkUrl) {
    const apkBtn = safeUrlButton("تطبيق أندرويد", apkUrl, "primary");
    if (apkBtn) {
      rows.push([apkBtn]);
    }
  }
  const pairPortalBtn = safeWebAppButton(
    "عرض الباركود (مسح بالكاميرا)",
    appOrigin,
    "/parent/?tab=pair",
    "success"
  );
  if (pairPortalBtn) {
    rows.push([pairPortalBtn]);
  }
  rows.push([
    {
      text: "رجوع",
      callback_data: fitCallbackData("menu:home"),
    },
  ]);
  return { text, reply_markup: { inline_keyboard: rows } };
}

function buildDriveGuideMessage(appOrigin: string): {
  text: string;
  reply_markup: TelegramInlineKeyboardMarkup;
} {
  const text =
    `<b>جوجل درايف — مساحة مجانية 15 جيجابايت</b>\n\n` +
    `• <b>ربط بضغطة واحدة:</b> اربط حساب جوجل درايف ليُحفظ كل مقطع أو كتاب أو صورة ترسلها هنا تلقائياً في مجلد عائلتك وتعمل المقاطع الكبيرة حتى 500 ميجابايت بسلاسة.\n` +
    `• <b>أو بدون تسجيل دخول:</b> الصق رابط أي مجلد أو ملف عام من جوجل درايف هنا مباشرة في المحادثة لإضافته فوراً.`;

  const rows: TelegramInlineKeyboardButton[][] = [
    [
      {
        text: "ربط جوجل درايف",
        callback_data: fitCallbackData("drv:connect"),
        style: "success",
      },
    ],
  ];
  const driveBtn = safeWebAppButton(
    "مكتبة العائلة في لوحة الأسرة",
    appOrigin,
    "/parent/?tab=drive",
    "primary"
  );
  if (driveBtn) {
    rows.push([driveBtn]);
  }
  rows.push([
    {
      text: "رجوع",
      callback_data: fitCallbackData("menu:home"),
    },
  ]);
  return { text, reply_markup: { inline_keyboard: rows } };
}

async function tryAutoUploadTelegramMediaToDrive(
  env: Env,
  params: {
    chatId: number;
    familyId: string;
    appOrigin: string;
    fileId: string;
    byteSize: number;
    driveRole: DriveUploadRole;
    itemKind: "VIDEO" | "STORY" | "GAME";
    title: string;
    category: string;
    fileName?: string;
    mimeType: string;
    durationSec?: number;
    isImage?: boolean;
  }
): Promise<{ handled: boolean }> {
  const driveStatus = await getFamilyDriveOAuthStatus(
    env.DB,
    env,
    params.familyId
  );

  const sendOversizedNotice = async () => {
    const folderId =
      params.driveRole === "VIDEOS"
        ? driveStatus.folders.videos || driveStatus.folders.root
        : params.driveRole === "GAMES"
        ? driveStatus.folders.games || driveStatus.folders.root
        : driveStatus.folders.stories || driveStatus.folders.root;
    const folderDisplayName =
      params.driveRole === "VIDEOS"
        ? "مقاطع الفيديو"
        : params.driveRole === "GAMES"
        ? "الألعاب"
        : "الكتب والقصص";
    const folderWebUrl = buildDriveFolderWebUrl(folderId);
    const rows: TelegramInlineKeyboardButton[][] = [];
    if (folderWebUrl) {
      const folderBtn = safeUrlButton(
        `فتح مجلد «${folderDisplayName}» في جوجل درايف`,
        folderWebUrl,
        "primary"
      );
      if (folderBtn) rows.push([folderBtn]);
      rows.push([
        {
          text: "مزامنة المكتبة الآن",
          callback_data: fitCallbackData("drv:sync"),
        },
      ]);
      await sendMessage(
        env,
        params.chatId,
        `<b>حجم الملف يتجاوز حد تيليجرام المباشر (20 ميجابايت)</b>\n\n` +
          `للملفات الكبيرة (حتى 500 ميجابايت)، ارفع الملف مباشرة داخل مجلد <b>${escapeHtml(folderDisplayName)}</b> في جوجل درايف عبر الرابط أدناه، ثم اضغط «مزامنة المكتبة الآن».`,
        { reply_markup: { inline_keyboard: rows } }
      );
      return;
    }

    rows.push([
      {
        text: "اربط جوجل درايف",
        callback_data: fitCallbackData("drv:connect"),
        style: "primary",
      },
    ]);
    const drivePortalBtn = safeWebAppButton(
      "فتح إعدادات درايف في البوابة",
      params.appOrigin,
      "/parent/?tab=drive"
    );
    if (drivePortalBtn) rows.push([drivePortalBtn]);
    await sendMessage(
      env,
      params.chatId,
      `<b>حجم الملف يتجاوز حد تيليجرام المباشر (20 ميجابايت)</b>\n\n` +
        `اربط حساب جوجل درايف أولاً لتتمكن من رفع المقاطع الكبيرة (حتى 500 ميجابايت — 15 جيجابايت مجانية) في مجلد <b>${escapeHtml(folderDisplayName)}</b>.`,
      { reply_markup: { inline_keyboard: rows } }
    );
  };

  if (params.byteSize > TG_GET_FILE_MAX_BYTES) {
    await sendOversizedNotice();
    return { handled: true };
  }

  if (!driveStatus.connected) {
    return { handled: false };
  }

  const dl = await downloadTelegramFile(env.TELEGRAM_BOT_TOKEN, params.fileId, {
    mimeTypeHint: params.mimeType,
  });
  if (dl.status === 413) {
    await sendOversizedNotice();
    return { handled: true };
  }
  if (!dl.ok) {
    await sendMessage(
      env,
      params.chatId,
      "تعذر تنزيل الملف من تيليجرام للحفظ التلقائي في جوجل درايف. أعد إرسال الملف بعد قليل."
    );
    return { handled: true };
  }
  if (dl.fileSize > TG_GET_FILE_MAX_BYTES) {
    await dl.body?.cancel().catch(() => {});
    await sendOversizedNotice();
    return { handled: true };
  }

  const bytes = new Uint8Array(await dl.arrayBuffer());
  if (bytes.byteLength > TG_GET_FILE_MAX_BYTES) {
    await sendOversizedNotice();
    return { handled: true };
  }
  if (bytes.byteLength === 0) {
    await sendMessage(
      env,
      params.chatId,
      "وصل الملف فارغاً ولم يُحفظ في جوجل درايف. أعد إرساله من فضلك."
    );
    return { handled: true };
  }

  const ext =
    params.itemKind === "VIDEO"
      ? ".mp4"
      : params.isImage
      ? ".jpg"
      : params.itemKind === "GAME"
      ? ".html"
      : ".pdf";
  const uploadName =
    (params.fileName || "").trim() || `${params.title.slice(0, 48)}${ext}`;

  const uploadRes = await uploadFileToFamilyDrive(
    env.DB,
    env,
    params.familyId,
    params.driveRole,
    uploadName,
    params.mimeType,
    bytes
  );
  if (!uploadRes.ok) {
    await sendMessage(
      env,
      params.chatId,
      "تعذر حفظ الملف تلقائياً في جوجل درايف. تحقق من استمرار ربط الحساب ثم أعد إرسال الملف."
    );
    return { handled: true };
  }

  let channelId: string | undefined;
  let newChannelTitle: string | undefined;
  if (params.itemKind === "VIDEO") {
    const channels = (await listFamilyChannels(env.DB, params.familyId)).filter(
      (c) => c.channelKind === "VIDEOS"
    );
    const matchedFolderChannel = driveStatus.folders.videos
      ? channels.find((c) => c.driveFolderId === driveStatus.folders.videos)
      : undefined;
    const chosen = matchedFolderChannel || channels[0];
    if (chosen) {
      channelId = chosen.id;
    } else {
      newChannelTitle = "فيديوهات العائلة";
    }
  }

  const coverUrl = params.isImage
    ? buildDirectDriveMediaUrl(uploadRes.fileId, "")
    : undefined;

  const added = await addFamilyMediaItem(env.DB, params.familyId, {
    ...(channelId ? { channelId } : {}),
    ...(newChannelTitle ? { newChannelTitle } : {}),
    itemKind: params.itemKind,
    title: params.title,
    category: params.category,
    ...(coverUrl ? { coverUrl } : {}),
    sourceMode: "GOOGLE_DRIVE",
    driveFileId: uploadRes.fileId,
    mimeType: params.mimeType,
    durationSec: params.durationSec ?? 0,
    payload: {
      ...(params.isImage
        ? { singleImageStory: true, captionText: params.title }
        : {}),
      originalName: uploadName,
      byteSize: bytes.byteLength,
      driveFolderId: uploadRes.folderId,
    },
    enableForAllChildren: true,
  });

  const sectionLabel =
    params.itemKind === "VIDEO"
      ? "المسرح والقنوات"
      : params.itemKind === "GAME"
      ? "ركن الألعاب"
      : "القراءة والحكايات";

  const rows: TelegramInlineKeyboardButton[][] = [];
  const portalBtn = safeWebAppButton(
    "المكتبة في بوابة ولي الأمر",
    params.appOrigin,
    "/parent/?tab=library",
    "primary"
  );
  if (portalBtn) {
    rows.push([portalBtn]);
  }

  await sendMessage(
    env,
    params.chatId,
    `تم حفظه تلقائياً في مجلد حدائق على جوجل درايف وأصبح جاهزاً في مكتبة الأسرة.\n\n` +
      `• العنوان: <b>${escapeHtml(added.title)}</b>\n` +
      `• القسم: <b>${escapeHtml(sectionLabel)}</b>`,
    { reply_markup: { inline_keyboard: rows } }
  );

  return { handled: true };
}

/* -------------------- Smart Message & Media Triage -------------------- */

async function handleIncomingMessage(
  env: Env,
  msg: TelegramMessage,
  appOrigin: string
): Promise<void> {
  if (!msg.from || msg.from.is_bot) return;
  if (msg.chat.type !== "private") return;

  const chatId = msg.chat.id;
  const tgUser: TelegramUser = msg.from;
  const rawText = (msg.text || "").trim();
  const caption = (msg.caption || "").trim();

  // 0. Handle `/start inv_<token>` BEFORE `ensureFamilyForParent` so invitees do not mint a stray empty solo family
  if (rawText.startsWith("/")) {
    const [rawCmd, ...argParts] = rawText.split(/\s+/);
    const cmd = rawCmd.toLowerCase().split("@")[0];
    const cmdArg = argParts.join(" ").trim();
    const inviteMatch =
      cmd === "/start" ? cmdArg.match(/^inv_([A-Za-z0-9_-]+)$/) : null;

    if (inviteMatch) {
      try {
        const joined = await acceptFamilyInvite(env.DB, env, inviteMatch[1], {
          id: tgUser.id,
          first_name: tgUser.first_name || "ولي الأمر",
        });

        if (joined.ownerTelegramId && joined.ownerTelegramId !== tgUser.id) {
          await sendMessage(
            env,
            joined.ownerTelegramId,
            `انضم فرد جديد إلى <b>${escapeHtml(joined.familyTitle)}</b>:\n` +
              `• الاسم: <b>${escapeHtml(joined.displayName)}</b>\n` +
              `• الصفة: <b>${escapeHtml(joined.relationLabel)}</b>\n` +
              `• الصلاحية: <b>${escapeHtml(permissionLevelArabicLabel(joined.permissionLevel))}</b>`
          ).catch(() => {});
        }

        const roleRows: TelegramInlineKeyboardButton[][] = [
          [
            { text: "أب", callback_data: fitCallbackData("role:father") },
            { text: "أم", callback_data: fitCallbackData("role:mother") },
            { text: "أخ أكبر", callback_data: fitCallbackData("role:brother") },
          ],
          [
            {
              text: "جد أو جدة",
              callback_data: fitCallbackData("role:grandparent"),
            },
            { text: "قريب", callback_data: fitCallbackData("role:relative") },
          ],
        ];
        const portalBtn = safeWebAppButton(
          "افتح لوحة الأسرة",
          appOrigin,
          "/parent/",
          "primary"
        );
        if (portalBtn) {
          roleRows.push([portalBtn]);
        }

        await sendMessage(
          env,
          chatId,
          `<b>مرحباً بك في «${escapeHtml(joined.familyTitle)}»</b>\n\n` +
            `تم قبول الدعوة بنجاح بصلاحية: <b>${escapeHtml(permissionLevelArabicLabel(joined.permissionLevel))}</b>.\n` +
            `أكّد صفتك في الأسرة بضغطة واحدة:`,
          { reply_markup: { inline_keyboard: roleRows } }
        );
      } catch (err) {
        const msgText =
          err instanceof FamilyServiceError
            ? err.message
            : "تعذر قبول رابط الدعوة، يرجى طلب رابط جديد من مدير العائلة.";
        await sendMessage(env, chatId, msgText);
      }
      return;
    }
  }

  const familyInfo = await ensureFamilyForParent(env.DB, env, {
    id: tgUser.id,
    first_name: tgUser.first_name || "ولي الأمر",
  });
  const familyId = familyInfo.familyId;
  const currentMember = await getCurrentFamilyMember(
    env.DB,
    familyId,
    tgUser.id,
    tgUser.first_name || "ولي الأمر"
  );

  // 1. Slash Commands (/start, /kids, /garden, /quiet, /store, /drive, /pair, /help)
  if (rawText.startsWith("/")) {
    await clearBotAwaitingState(env.DB, familyId, tgUser.id, chatId);
    const [rawCmd, ...argParts] = rawText.split(/\s+/);
    const cmd = rawCmd.toLowerCase().split("@")[0];
    const cmdArg = argParts.join(" ").trim();

    if (cmd === "/start") {
      // Support `/start pair_123456` deep-link if passed
      const normalizedArg = normalizeDigits(cmdArg);
      const pairArgMatch = normalizedArg.match(/^(?:pair[_-]?)?(\d{6})$/);
      if (pairArgMatch) {
        if (!currentMember.isFamilyOwner) {
          await sendMessage(
            env,
            chatId,
            "هذه الصلاحية مخصصة لمدير العائلة فقط: ربط أجهزة الأطفال."
          );
          return;
        }
        await handleSixDigitPairingCode(env, chatId, familyId, pairArgMatch[1]);
        return;
      }

      if (familyInfo.isNew) {
        const step1 = buildOnboardingStep1View(familyInfo.familyTitle);
        await sendMessage(env, chatId, step1.text, {
          reply_markup: step1.reply_markup,
        });
        return;
      }

      const children = await listFamilyChildren(env.DB, familyId);
      const home = buildHomeDashboardView(
        familyInfo.familyTitle,
        children,
        appOrigin,
        env.GITHUB_REPO
      );
      const widgetState = buildHadaiqWidgetState(
        familyInfo.familyTitle,
        children
      );
      await sendWidgetWithFallback(
        env,
        chatId,
        HADAIQ_HOME_WIDGET_HTML,
        {
          chat_data: JSON.stringify(widgetState),
          allow_queries: true,
          reply_markup: home.reply_markup,
        },
        home.text
      );
      return;
    }

    if (cmd === "/kids") {
      const { children, active } = await listChildrenWithOwnerOnlyStarterFallback(
        env.DB,
        familyId,
        currentMember
      );
      if (!active) {
        await sendMessage(env, chatId, "لا يوجد ملف طفل حالياً. اطلب من مدير العائلة إضافة طفل.");
        return;
      }
      const view = buildKidsQuickControlView(children, active, appOrigin, currentMember);
      await sendMessage(env, chatId, view.text, {
        reply_markup: view.reply_markup,
      });
      return;
    }

    if (cmd === "/garden") {
      const { children, active } = await listChildrenWithOwnerOnlyStarterFallback(
        env.DB,
        familyId,
        currentMember
      );
      if (!active) {
        await sendMessage(env, chatId, "لا يوجد ملف طفل حالياً. اطلب من مدير العائلة إضافة طفل.");
        return;
      }
      const view = buildGardenView(children, active, appOrigin);
      await sendMessage(env, chatId, view.text, {
        reply_markup: view.reply_markup,
      });
      return;
    }

    if (cmd === "/quiet") {
      const { children, active } = await listChildrenWithOwnerOnlyStarterFallback(
        env.DB,
        familyId,
        currentMember
      );
      if (!active) {
        await sendMessage(env, chatId, "لا يوجد ملف طفل حالياً. اطلب من مدير العائلة إضافة طفل.");
        return;
      }
      const view = buildQuietControlView(children, appOrigin);
      await sendMessage(env, chatId, view.text, {
        reply_markup: view.reply_markup,
      });
      return;
    }

    if (cmd === "/store") {
      const { children, active } = await listChildrenWithOwnerOnlyStarterFallback(
        env.DB,
        familyId,
        currentMember
      );
      if (!active) {
        await sendMessage(env, chatId, "لا يوجد ملف طفل حالياً. اطلب من مدير العائلة إضافة طفل.");
        return;
      }
      const view = await buildStoreGatesHomeView(
        env.DB,
        familyId,
        children,
        active,
        appOrigin
      );
      await sendMessage(env, chatId, view.text, {
        reply_markup: view.reply_markup,
      });
      return;
    }

    if (cmd === "/share") {
      const argCode = extractShareCodeFromText(cmdArg);
      if (argCode) {
        await handleShareCodeLookup(env, chatId, familyId, argCode);
        return;
      }
      const view = await buildShareHomeView(env.DB, familyId, appOrigin);
      await sendMessage(env, chatId, view.text, {
        reply_markup: view.reply_markup,
      });
      return;
    }

    if (cmd === "/kidlink") {
      const guide = renderKidLinkScreen(appOrigin, env.GITHUB_REPO);
      await sendMessage(env, chatId, guide.text, {
        reply_markup: guide.reply_markup,
      });
      return;
    }

    if (cmd === "/drive") {
      if (cmdArg && GOOGLE_DRIVE_HINT_RE.test(cmdArg)) {
        if (!currentMember.isFamilyOwner) {
          await sendMessage(
            env,
            chatId,
            "هذه الصلاحية مخصصة لمدير العائلة فقط: ربط جوجل درايف."
          );
          return;
        }
        await handleDriveLinkDrop(env, chatId, tgUser.id, familyId, cmdArg, "");
        return;
      }
      const guide = buildDriveGuideMessage(appOrigin);
      await sendMessage(env, chatId, guide.text, {
        reply_markup: guide.reply_markup,
      });
      return;
    }

    if (cmd === "/pair") {
      if (!currentMember.isFamilyOwner) {
        await sendMessage(
          env,
          chatId,
          "هذه الصلاحية مخصصة لمدير العائلة فقط: ربط أجهزة الأطفال."
        );
        return;
      }
      const cmdCode6 = cmdArg ? extractPairingCode6(cmdArg) : null;
      if (cmdCode6) {
        await handleSixDigitPairingCode(env, chatId, familyId, cmdCode6);
        return;
      }
      const pairRows: TelegramInlineKeyboardButton[][] = [
        [
          {
            text: "عرض رابط تثبيت شاشة الطفل",
            callback_data: fitCallbackData("kidlink"),
          },
        ],
      ];
      const pairPortalBtn = safeWebAppButton(
        "ربط الأجهزة في بوابة ولي الأمر",
        appOrigin,
        "/parent/?tab=pair",
        "primary"
      );
      if (pairPortalBtn) {
        pairRows.push([pairPortalBtn]);
      }
      await sendMessage(
        env,
        chatId,
        `<b>ربط أجهزة الأطفال في ثوانٍ</b>\n\n` +
          `افتح شاشة الطفل على التابلت، ثم <b>أرسل الرمز المكوّن من 6 أرقام هنا مباشرة في المحادثة</b> (مثال: <code>482910</code>).`,
        {
          reply_markup: {
            inline_keyboard: pairRows,
          },
        }
      );
      return;
    }

    // /help or any unknown command
    const helpChildren = await listFamilyChildren(env.DB, familyId);
    await sendMessage(
      env,
      chatId,
      `<b>دليل الاستخدام السريع في «حدائق»</b>\n\n` +
        `أرسل مباشرةً في المحادثة أياً مما يلي:\n` +
        `• <b>رمز من 6 أرقام:</b> لربط جهاز طفلك فوراً.\n` +
        `• <b>رمز مشاركة عائلية:</b> لمعاينة وتثبيت مجموعات الأهل والأصدقاء.\n` +
        `• <b>جوجل درايف (15 جيجابايت مجانية):</b> اربط حسابك بضغطة واحدة للحفظ التلقائي للمقاطع الكبيرة، أو الصق رابط أي مجلد عام مباشرة.\n` +
        `• <b>مقطع فيديو:</b> لإضافته إلى القناة التي تختارها في المسرح.\n` +
        `• <b>كتاب أو قصة:</b> لإضافته إلى قسم القراءة والحكايات.\n` +
        `• <b>لعبة تفاعلية:</b> لإضافتها إلى ركن الألعاب.\n` +
        `• <b>صورة:</b> لجعلها شعار قناة، أو قصة مصورة، أو رسالة تشجيع.`,
      {
        reply_markup: buildWelcomeHomeMarkup(
          appOrigin,
          env.GITHUB_REPO,
          helpChildren.length
        ),
      }
    );
    return;
  }

  // 1B. Check interactive awaiting state (Add child / Rename child / Pair device for specific child)
  if (rawText && !msg.video && !msg.photo && !msg.document) {
    const awaiting = await loadBotAwaitingState(env.DB, familyId, tgUser.id, chatId);
    if (awaiting) {
      if (awaiting.kind === "ADD_CHILD") {
        if (!currentMember.isFamilyOwner) {
          await clearBotAwaitingState(env.DB, familyId, tgUser.id, chatId);
          await sendMessage(env, chatId, "إضافة الأطفال مخصصة لمدير العائلة فقط.");
          return;
        }
        const cleanName = rawText.replace(/\s+/g, " ").trim();
        if (cleanName.length < 1 || cleanName.length > 40) {
          await sendMessage(
            env,
            chatId,
            `يرجى كتابة اسم قصير للطفل (من حرف واحد إلى 40 حرفاً):`,
            {
              reply_markup: {
                inline_keyboard: [
                  [{ text: "إلغاء ورجوع", callback_data: fitCallbackData("child:cancel") }],
                ],
              },
            }
          );
          return;
        }
        await clearBotAwaitingState(env.DB, familyId, tgUser.id, chatId);
        const existing = await listFamilyChildren(env.DB, familyId);
        const created = await createChildWithPalette(
          env.DB,
          familyId,
          existing.length,
          cleanName
        );
        await sendMessage(
          env,
          chatId,
          `<b>تم إنشاء ملف «${escapeHtml(created.name)}» بنجاح</b>\n\n` +
            `يمكنك الآن ربط جهاز لطفلك أو ضبط أقسامه ووقته اليومي:`,
          {
            reply_markup: {
              inline_keyboard: [
                [
                  {
                    text: `ربط جهاز لـ «${truncateText(created.name, 16)}»`,
                    callback_data: fitCallbackData(`child:pair:${created.id}`),
                    style: "primary",
                  },
                ],
                [
                  {
                    text: `إعدادات «${truncateText(created.name, 16)}»`,
                    callback_data: fitCallbackData(`kidv:${created.id}`),
                  },
                  {
                    text: "رجوع لقائمة الأطفال",
                    callback_data: fitCallbackData("child:list"),
                  },
                ],
              ],
            },
          }
        );
        return;
      }

      if (awaiting.kind === "RENAME_CHILD" && awaiting.childId) {
        if (!memberHasPermission(currentMember, ["OWNER", "FULL"])) {
          await clearBotAwaitingState(env.DB, familyId, tgUser.id, chatId);
          await sendMessage(env, chatId, "صلاحيات حسابك لا تسمح بتعديل اسم الطفل.");
          return;
        }
        const cleanName = rawText.replace(/\s+/g, " ").trim();
        if (cleanName.length < 1 || cleanName.length > 40) {
          await sendMessage(
            env,
            chatId,
            `يرجى كتابة اسم جديد مناسب للطفل (من حرف واحد إلى 40 حرفاً):`,
            {
              reply_markup: {
                inline_keyboard: [
                  [
                    {
                      text: "إلغاء ورجوع",
                      callback_data: fitCallbackData(`kidv:${awaiting.childId}`),
                    },
                  ],
                ],
              },
            }
          );
          return;
        }
        await clearBotAwaitingState(env.DB, familyId, tgUser.id, chatId);
        try {
          const updated = await updateChildProfile(env.DB, familyId, awaiting.childId, {
            name: cleanName,
          });
          const allChildren = await listFamilyChildren(env.DB, familyId);
          const view = buildKidsQuickControlView(
            allChildren,
            updated,
            appOrigin,
            currentMember
          );
          await sendMessage(
            env,
            chatId,
            `تم تحديث الاسم إلى «<b>${escapeHtml(updated.name)}</b>».\n\n${view.text}`,
            { reply_markup: view.reply_markup }
          );
        } catch (err) {
          const msgErr =
            err instanceof FamilyServiceError
              ? err.message
              : "تعذر تحديث اسم الطفل، يرجى المحاولة من جديد.";
          await sendMessage(env, chatId, msgErr);
        }
        return;
      }

      const awaitingCode6 = awaiting.kind === "PAIR_CHILD" && awaiting.childId ? extractPairingCode6(rawText) : null;
      if (awaitingCode6) {
        const code6 = awaitingCode6;
        if (code6) {
          await clearBotAwaitingState(env.DB, familyId, tgUser.id, chatId);
          if (!currentMember.isFamilyOwner) {
            await sendMessage(
              env,
              chatId,
              "هذه الصلاحية مخصصة لمدير العائلة فقط: ربط أجهزة الأطفال."
            );
            return;
          }
          const children = await listFamilyChildren(env.DB, familyId);
          const targetChild = children.find((c) => c.id === awaiting.childId);
          if (targetChild) {
            try {
              await linkKidDeviceByCode(
                env.DB,
                familyId,
                targetChild.id,
                code6,
                `جهاز ${targetChild.name}`
              );
              const footer = buildActionFooterMarkup(
                appOrigin,
                `?tab=pair&child=${targetChild.id}`,
                { text: "إعدادات الطفل", callbackData: `kidv:${targetChild.id}` }
              );
              await sendMessage(
                env,
                chatId,
                `<b>تم ربط جهاز «${escapeHtml(targetChild.name)}» بنجاح</b>\n\n` +
                  `ستنتقل شاشة الطفل الآن تلقائياً إلى حديقته الآمنة مع القصص والألعاب والمهام اليومية.`,
                { ...(footer ? { reply_markup: footer } : {}) }
              );
            } catch (err) {
              const msgErr =
                err instanceof FamilyServiceError
                  ? err.message
                  : "رمز الربط غير صحيح أو منتهي الصلاحية. تحقق من الرمز وأرسله مجدداً.";
              await sendMessage(env, chatId, msgErr, {
                reply_markup: {
                  inline_keyboard: [
                    [
                      {
                        text: "رجوع",
                        callback_data: fitCallbackData(`kidv:${targetChild.id}`),
                      },
                    ],
                  ],
                },
              });
            }
            return;
          }
        }
      }
    }
  }

  // 2. Triage Case 1: 6-Digit Pairing Code
  const triageCode6 = rawText ? extractPairingCode6(rawText) : null;
  if (triageCode6) {
    const code6 = triageCode6;
    if (code6) {
      if (!currentMember.isFamilyOwner) {
        await sendMessage(
          env,
          chatId,
          "هذه الصلاحية مخصصة لمدير العائلة فقط: ربط أجهزة الأطفال."
        );
        return;
      }
      await handleSixDigitPairingCode(env, chatId, familyId, code6);
      return;
    }
  }

  // 3. Triage Case 2: Google Drive Link (in text or caption)
  const textForLink = rawText || caption;
  const driveUrlMatch = textForLink.match(GOOGLE_DRIVE_HINT_RE);
  if (driveUrlMatch) {
    if (!currentMember.isFamilyOwner) {
      await sendMessage(
        env,
        chatId,
        "هذه الصلاحية مخصصة لمدير العائلة فقط: ربط مجلدات جوجل درايف."
      );
      return;
    }
    await handleDriveLinkDrop(
      env,
      chatId,
      tgUser.id,
      familyId,
      driveUrlMatch[0],
      caption || rawText
    );
    return;
  }

  // 3B. Decentralized Family Share Code (`HDQ-XXXX`) sent directly in chat
  if (rawText && !msg.video && !msg.photo && !msg.document) {
    const shareCode = extractShareCodeFromText(rawText);
    if (shareCode) {
      await handleShareCodeLookup(env, chatId, familyId, shareCode);
      return;
    }
  }

  // Also check if parent pasted a bare Google Drive ID when no media attached
  if (rawText && !msg.video && !msg.photo && !msg.document) {
    const bareDrive = parseGoogleDriveIdFromInput(rawText);
    if (bareDrive) {
      if (!currentMember.isFamilyOwner) {
        await sendMessage(
          env,
          chatId,
          "هذه الصلاحية مخصصة لمدير العائلة فقط: ربط مجلدات جوجل درايف."
        );
        return;
      }
      await handleDriveLinkDrop(
        env,
        chatId,
        tgUser.id,
        familyId,
        rawText,
        ""
      );
      return;
    }
  }

  // 4. Triage Case 3: Video (`msg.video` or video `msg.document`)
  const docMime = (msg.document?.mime_type || "").toLowerCase();
  const docName = msg.document?.file_name || "";
  const isVideoDoc =
    Boolean(msg.document) &&
    (docMime.startsWith("video/") ||
      /\.(mp4|webm|mov|m4v|mkv)$/i.test(docName));

  if (msg.video || isVideoDoc) {
    if (!memberHasPermission(currentMember, ["OWNER", "FULL", "CONTENT"])) {
      await sendMessage(
        env,
        chatId,
        "صلاحية إضافة المحتوى مخصصة لمدير الأسرة أو من لديه صلاحية المحتوى."
      );
      return;
    }
    const fileId = msg.video ? msg.video.file_id : msg.document!.file_id;
    const fileName = msg.video ? msg.video.file_name : msg.document!.file_name;
    const mimeType =
      (msg.video ? msg.video.mime_type : msg.document!.mime_type) ||
      "video/mp4";
    const durationSec = msg.video ? msg.video.duration : 0;
    const byteSize =
      (msg.video ? msg.video.file_size : msg.document!.file_size) || 0;

    const title = extractCleanMediaTitle(caption, fileName, "مقطع مرئي للعائلة");
    const category = inferArabicCategory(`${caption} ${fileName || ""}`);

    const autoDrive = await tryAutoUploadTelegramMediaToDrive(env, {
      chatId,
      familyId,
      appOrigin,
      fileId,
      byteSize,
      driveRole: "VIDEOS",
      itemKind: "VIDEO",
      title,
      category,
      fileName,
      mimeType,
      durationSec,
    });
    if (autoDrive.handled) {
      return;
    }

    const uploadId = await createPendingBotUpload(env.DB, {
      familyId,
      telegramUserId: tgUser.id,
      chatId,
      detectedKind: "VIDEO",
      suggestedRole: "VIDEO_CHANNEL",
      suggestedCategory: category,
      suggestedTitle: title,
      telegramFileId: fileId,
      mimeType,
      fileName: fileName ?? null,
      durationSec,
      byteSize,
    });

    const channels = (await listFamilyChannels(env.DB, familyId)).filter(
      (c) => c.channelKind === "VIDEOS"
    );

    const rows: TelegramInlineKeyboardButton[][] = [];
    for (const ch of channels.slice(0, 6)) {
      rows.push([
        {
          text: truncateText(ch.title, 28),
          callback_data: fitCallbackData(`upv:${uploadId}:${ch.id}`),
        },
      ]);
    }
    rows.push([
      {
        text: "قناة الطبيعة والعلوم (جديدة)",
        callback_data: fitCallbackData(`upvn:${uploadId}:nat`),
      },
    ]);
    rows.push([
      {
        text: "قناة الحكايات (جديدة)",
        callback_data: fitCallbackData(`upvn:${uploadId}:tal`),
      },
    ]);
    rows.push([
      {
        text: "اربط جوجل درايف",
        callback_data: fitCallbackData("drv:connect"),
      },
    ]);

    await sendMessage(
      env,
      chatId,
      `وصل المقطع «<b>${escapeHtml(title)}</b>» · في أي قناة تريد وضعه لأطفالك؟\n\n<i>تلميح: اربط جوجل درايف بضغطة واحدة للحفظ التلقائي وتخزين المقاطع الكبيرة (15 جيجا مجانية).</i>`,
      { reply_markup: { inline_keyboard: rows } }
    );
    return;
  }

  // 5. Triage Case 5: PDF (`application/pdf`) or `.html` / `.zip` file
  const isPdfDoc =
    Boolean(msg.document) &&
    (docMime === "application/pdf" || /\.pdf$/i.test(docName));
  const isHtmlOrZipGame =
    Boolean(msg.document) &&
    (docMime === "text/html" ||
      docMime === "application/zip" ||
      docMime === "application/x-zip-compressed" ||
      /\.(html|htm|zip)$/i.test(docName));

  if (isPdfDoc || isHtmlOrZipGame) {
    if (!memberHasPermission(currentMember, ["OWNER", "FULL", "CONTENT"])) {
      await sendMessage(
        env,
        chatId,
        "صلاحية إضافة المحتوى مخصصة لمدير الأسرة أو من لديه صلاحية المحتوى."
      );
      return;
    }
    const doc = msg.document!;
    const detectedKind: PendingDetectedKind = isPdfDoc
      ? "PDF_STORY"
      : "HTML_GAME";
    const fallbackTitle = isPdfDoc ? "قصة مصورة جميلة" : "لعبة تفاعلية نافعة";
    const title = extractCleanMediaTitle(caption, doc.file_name, fallbackTitle);
    const category = inferArabicCategory(`${caption} ${doc.file_name || ""}`);
    const mimeType =
      doc.mime_type || (isPdfDoc ? "application/pdf" : "text/html");
    const byteSize = doc.file_size || 0;

    const autoDrive = await tryAutoUploadTelegramMediaToDrive(env, {
      chatId,
      familyId,
      appOrigin,
      fileId: doc.file_id,
      byteSize,
      driveRole: isPdfDoc ? "STORIES" : "GAMES",
      itemKind: isPdfDoc ? "STORY" : "GAME",
      title,
      category,
      fileName: doc.file_name,
      mimeType,
    });
    if (autoDrive.handled) {
      return;
    }

    const uploadId = await createPendingBotUpload(env.DB, {
      familyId,
      telegramUserId: tgUser.id,
      chatId,
      detectedKind,
      suggestedRole: detectedKind,
      suggestedCategory: category,
      suggestedTitle: title,
      telegramFileId: doc.file_id,
      mimeType,
      fileName: doc.file_name ?? null,
      byteSize,
    });

    if (isPdfDoc) {
      await sendMessage(
        env,
        chatId,
        `وصل كتاب مصور جاهز للإضافة («<b>${escapeHtml(title)}</b>» · ${escapeHtml(category)}) · هل نضيفه إلى قسم القراءة والحكايات؟\n\n<i>تلميح: اربط جوجل درايف للحفظ التلقائي للكتب والقصص في مساحتك السحابية.</i>`,
        {
          reply_markup: {
            inline_keyboard: [
              [
                {
                  text: "نعم، أضفه لقسم القراءة",
                  callback_data: fitCallbackData(`upf:${uploadId}:add`),
                  style: "success",
                },
              ],
              [
                {
                  text: "تغيير التصنيف",
                  callback_data: fitCallbackData(`upf:${uploadId}:cat`),
                },
                {
                  text: "ربط جوجل درايف",
                  callback_data: fitCallbackData("drv:connect"),
                },
              ],
            ],
          },
        }
      );
    } else {
      await sendMessage(
        env,
        chatId,
        `وصل ملف لعبة تفاعلية جاهز للإضافة («<b>${escapeHtml(title)}</b>» · ${escapeHtml(category)}) · هل نضيفها إلى ركن الألعاب؟`,
        {
          reply_markup: {
            inline_keyboard: [
              [
                {
                  text: "نعم، أضفها لركن الألعاب",
                  callback_data: fitCallbackData(`upf:${uploadId}:add`),
                  style: "success",
                },
              ],
              [
                {
                  text: "تغيير التصنيف",
                  callback_data: fitCallbackData(`upf:${uploadId}:cat`),
                },
                {
                  text: "اربط جوجل درايف",
                  callback_data: fitCallbackData("drv:connect"),
                },
              ],
            ],
          },
        }
      );
    }
    return;
  }

  // 6. Triage Case 4: Image (`msg.photo` or image `msg.document`)
  const isImageDoc =
    Boolean(msg.document) &&
    (docMime.startsWith("image/") || /\.(png|jpe?g|webp)$/i.test(docName));

  if ((msg.photo && msg.photo.length > 0) || isImageDoc) {
    if (!memberHasPermission(currentMember, ["OWNER", "FULL", "CONTENT"])) {
      await sendMessage(
        env,
        chatId,
        "صلاحية إضافة المحتوى مخصصة لمدير الأسرة أو من لديه صلاحية المحتوى."
      );
      return;
    }
    const bestPhoto =
      msg.photo && msg.photo.length > 0
        ? msg.photo[msg.photo.length - 1]
        : null;
    const fileId = bestPhoto ? bestPhoto.file_id : msg.document!.file_id;
    const byteSize =
      (bestPhoto ? bestPhoto.file_size : msg.document!.file_size) || 0;
    const fileName = bestPhoto ? undefined : msg.document?.file_name;
    const mimeType = bestPhoto
      ? "image/jpeg"
      : msg.document?.mime_type || "image/png";

    const imgHint = classifyImageFromCaption(`${caption} ${fileName || ""}`);
    const title = extractCleanMediaTitle(caption, fileName, "صورة عائلية");
    const category = inferArabicCategory(`${caption} ${fileName || ""}`);

    const autoDrive = await tryAutoUploadTelegramMediaToDrive(env, {
      chatId,
      familyId,
      appOrigin,
      fileId,
      byteSize,
      driveRole: "STORIES",
      itemKind: "STORY",
      title,
      category,
      fileName,
      mimeType,
      isImage: true,
    });
    if (autoDrive.handled) {
      return;
    }

    const uploadId = await createPendingBotUpload(env.DB, {
      familyId,
      telegramUserId: tgUser.id,
      chatId,
      detectedKind: "IMAGE",
      suggestedRole: imgHint.role,
      suggestedCategory: category,
      suggestedTitle: title,
      telegramFileId: fileId,
      mimeType,
      fileName: fileName ?? null,
      byteSize,
    });

    const hintLine = imgHint.hintAr ? `\n${imgHint.hintAr}\n` : "\n";
    await sendMessage(
      env,
      chatId,
      `وصلت الصورة${caption ? ` («<b>${escapeHtml(title)}</b>»)` : ""} · اختر مكانها المناسب:${hintLine}`,
      {
        reply_markup: {
          inline_keyboard: [
            [
              {
                text: "شعار لقناة مقاطع",
                callback_data: fitCallbackData(`upi:${uploadId}:logo`),
                ...(imgHint.role === "CHANNEL_LOGO"
                  ? { style: "primary" as const }
                  : {}),
              },
            ],
            [
              {
                text: "قصة مصورة جديدة",
                callback_data: fitCallbackData(`upi:${uploadId}:story`),
                ...(imgHint.role === "STORY_COVER" ||
                imgHint.role === "STORY_PAGE"
                  ? { style: "primary" as const }
                  : {}),
              },
            ],
            [
              {
                text: "رسالة تشجيع لشاشة طفلي",
                callback_data: fitCallbackData(`upi:${uploadId}:enc`),
              },
            ],
            [
              {
                text: "اربط جوجل درايف",
                callback_data: fitCallbackData("drv:connect"),
              },
            ],
          ],
        },
      }
    );
    return;
  }

  // Fallback friendly guidance for plain text messages
  const fallbackChildren = await listFamilyChildren(env.DB, familyId);
  await sendMessage(
    env,
    chatId,
    `<b>أهلاً بك في «حدائق»</b>\n\n` +
      `أرسل <b>رمز الربط المكوّن من 6 أرقام</b> الظاهر على جهاز طفلك، أو رمز مشاركة عائلية، أو أي <b>مقطع فيديو أو كتاب أو صورة أو رابط جوجل درايف</b>، أو اختر من الأزرار أدناه:`,
    {
      reply_markup: buildWelcomeHomeMarkup(
        appOrigin,
        env.GITHUB_REPO,
        fallbackChildren.length
      ),
    }
  );
}

async function handleShareCodeLookup(
  env: Env,
  chatId: number,
  familyId: string,
  shareCode: string
): Promise<void> {
  const rl = await checkAndRecordRateLimit(
    env.DB,
    `share_lookup:${familyId}`,
    20,
    600
  );
  if (!rl.allowed) {
    await sendMessage(
      env,
      chatId,
      `<b>تم تجاوز الحد المسموح مؤقتاً</b>\n\nمحاولات كثيرة للبحث عن رموز المشاركة، يرجى الانتظار بضع دقائق ثم المحاولة مجدداً.`
    );
    return;
  }

  try {
    const pack = await getFamilySharePackByCode(env.DB, shareCode);
    const children = await listFamilyChildren(env.DB, familyId);
    if (children.length === 0) {
      await sendMessage(
        env,
        chatId,
        "لا يوجد ملف طفل لتثبيت الحزمة عليه. اطلب من مدير العائلة إضافة طفل أولاً."
      );
      return;
    }
    const preview = buildSharePreviewView(pack, children);
    await sendMessage(env, chatId, preview.text, {
      reply_markup: preview.reply_markup,
    });
  } catch (err) {
    const msg =
      err instanceof FamilyServiceError
        ? err.message
        : "تعذر العثور على حزمة مشاركة بهذا الرمز.";
    await sendMessage(
      env,
      chatId,
      `<b>لم يتم العثور على الحزمة</b>\n\n${escapeHtml(msg)} (<code>${escapeHtml(shareCode)}</code>).`,
      {
        reply_markup: {
          inline_keyboard: [
            [
              {
                text: "فتح المشاركة العائلية",
                callback_data: fitCallbackData("menu:share"),
              },
            ],
          ],
        },
      }
    );
  }
}

async function handleSixDigitPairingCode(
  env: Env,
  chatId: number,
  familyId: string,
  code6: string
): Promise<void> {
  let children = await listFamilyChildren(env.DB, familyId);
  if (children.length === 0) {
    const starter = await createChildWithPalette(env.DB, familyId, 0);
    children = [starter];
  }

  if (children.length === 1) {
    const onlyChild = children[0];
    await sendMessage(
      env,
      chatId,
      `تم استلام رمز الربط <code>${escapeHtml(toArabicDigits(code6))}</code>\n\n` +
        `هل تريد ربط هذا الجهاز بملف <b>«${escapeHtml(onlyChild.name)}»</b> أم إنشاء ملف لطفل جديد؟`,
      {
        reply_markup: {
          inline_keyboard: [
            [
              {
                text: `ربط بـ «${truncateText(onlyChild.name, 16)}»`,
                callback_data: fitCallbackData(`pair:${code6}:${onlyChild.id}`),
                style: "primary",
              },
              {
                text: "طفل جديد",
                callback_data: fitCallbackData(`pairnew:${code6}`),
              },
            ],
          ],
        },
      }
    );
    return;
  }

  const rows: TelegramInlineKeyboardButton[][] = children.map((child) => [
    {
      text: `ربط بـ «${truncateText(child.name, 20)}»`,
      callback_data: fitCallbackData(`pair:${code6}:${child.id}`),
    },
  ]);
  rows.push([
    {
      text: "إنشاء ملف طفل جديد وربطه",
      callback_data: fitCallbackData(`pairnew:${code6}`),
    },
  ]);

  await sendMessage(
    env,
    chatId,
    `تم استلام رمز الربط <code>${escapeHtml(toArabicDigits(code6))}</code> · اختر الطفل الذي يستخدم هذا الجهاز:`,
    { reply_markup: { inline_keyboard: rows } }
  );
}

async function handleDriveLinkDrop(
  env: Env,
  chatId: number,
  telegramUserId: number,
  familyId: string,
  rawDriveInput: string,
  captionText: string
): Promise<void> {
  const parsed = parseGoogleDriveIdFromInput(rawDriveInput);
  if (!parsed) {
    await sendMessage(
      env,
      chatId,
      `تعذر قراءة معرّف جوجل درايف من الرابط المرسل. يرجى التأكد من نسخ رابط المجلد أو الملف كاملاً من جوجل درايف.`
    );
    return;
  }

  const cleanCaption = captionText
    .replace(GOOGLE_DRIVE_HINT_RE, "")
    .trim()
    .slice(0, 72);

  const uploadId = await createPendingBotUpload(env.DB, {
    familyId,
    telegramUserId,
    chatId,
    detectedKind: "DRIVE_LINK",
    suggestedRole: parsed.kindHint,
    suggestedCategory: inferArabicCategory(cleanCaption),
    suggestedTitle: cleanCaption || "مكتبة جوجل درايف",
    driveIdOrUrl: parsed.id,
  });

  await sendMessage(
    env,
    chatId,
    `تم استلام رابط جوجل درايف · أين نربطه في مكتبة العائلة؟`,
    {
      reply_markup: {
        inline_keyboard: [
          [
            {
              text: "مجلد المسرح والقنوات",
              callback_data: fitCallbackData(`upd:${uploadId}:VIDEOS`),
            },
            {
              text: "مجلد القراءة والحكايات",
              callback_data: fitCallbackData(`upd:${uploadId}:STORIES`),
            },
          ],
          [
            {
              text: "مجلد ركن الألعاب",
              callback_data: fitCallbackData(`upd:${uploadId}:GAMES`),
            },
            {
              text: "المجلد الرئيسي الشامل",
              callback_data: fitCallbackData(`upd:${uploadId}:ROOT`),
            },
          ],
        ],
      },
    }
  );
}

/* -------------------- Callback Query Handler -------------------- */

async function handleCallbackQuery(
  env: Env,
  cb: TelegramCallbackQuery,
  appOrigin: string
): Promise<void> {
  const data = (cb.data || "").trim();
  const chatId = cb.message?.chat.id;
  const messageId = cb.message?.message_id;

  if (!data || !chatId) {
    await answerCallbackQuery(env, cb.id);
    return;
  }

  // 0. Platform Owner Official Store Review (`own_app:<shareId>` / `own_rej:<shareId>`)
  if (data.startsWith("own_app:") || data.startsWith("own_rej:")) {
    const approve = data.startsWith("own_app:");
    const shareId = data.slice(8).trim();
    const ownerId = String(env.PLATFORM_OWNER_TELEGRAM_ID || "").trim();
    if (!ownerId || String(cb.from.id) !== ownerId) {
      await answerCallbackQuery(
        env,
        cb.id,
        "هذا الإجراء مخصص لمالك المنصة فقط.",
        true
      );
      return;
    }
    try {
      const res = await reviewOfficialStoreSubmission(
        cb.from.id,
        env,
        shareId,
        approve
      );
      await answerCallbackQuery(
        env,
        cb.id,
        res.approved
          ? "تم اعتماد الحزمة في المتجر العام بنجاح"
          : "تم رفض طلب النشر"
      );
      if (messageId) {
        await editMessageText(
          env,
          chatId,
          messageId,
          res.approved
            ? `<b>تم اعتماد الحزمة في المتجر العام</b>\n• معرّف الطلب: <code>${escapeHtml(res.shareId)}</code>\n• معرّف العنصر الرسمي: <code>${escapeHtml(res.storeItemId || "")}</code>`
            : `<b>تم رفض طلب الاعتماد في المتجر العام</b>\n• معرّف الطلب: <code>${escapeHtml(res.shareId)}</code>`
        );
      }
    } catch (err) {
      const arMsg =
        err instanceof FamilyServiceError
          ? err.message
          : "تعذر تنفيذ المراجعة، يرجى المحاولة مجدداً.";
      await answerCallbackQuery(env, cb.id, arMsg, true);
    }
    return;
  }

  const familyInfo = await ensureFamilyForParent(env.DB, env, {
    id: cb.from.id,
    first_name: cb.from.first_name || "ولي الأمر",
  });
  const familyId = familyInfo.familyId;
  const actorName = (cb.from.first_name || "").trim() || "ولي الأمر";
  const currentMember = await getCurrentFamilyMember(
    env.DB,
    familyId,
    cb.from.id,
    actorName
  );

  try {
    // 1. Guided owner onboarding and invited-member relation selection.
    if (data === "onb:step1") {
      await answerCallbackQuery(env, cb.id);
      const step1 = buildOnboardingStep1View(familyInfo.familyTitle);
      await renderWidget(env, chatId, messageId, step1.text, step1.reply_markup);
      return;
    }

    if (data === "onb:step2") {
      await answerCallbackQuery(env, cb.id);
      const step2 = buildOnboardingStep2View(currentMember.relationLabel || "ولي الأمر");
      await renderWidget(env, chatId, messageId, step2.text, step2.reply_markup);
      return;
    }

    if (data.startsWith("onb:role:") || data.startsWith("role:")) {
      const relationKey = data.startsWith("onb:role:")
        ? data.slice("onb:role:".length)
        : data.slice("role:".length);
      const relationLabel = ROLE_KEY_TO_AR[relationKey];
      if (!relationLabel) {
        await answerCallbackQuery(env, cb.id, "الصفة المختارة غير صالحة.", true);
        return;
      }

      const updated = await updateOwnMemberProfile(
        env.DB,
        familyId,
        cb.from.id,
        { relationLabel }
      );
      await answerCallbackQuery(env, cb.id, `تم اعتماد صفتك: ${relationLabel}`);

      if (data.startsWith("onb:role:")) {
        const step2 = buildOnboardingStep2View(updated.relationLabel);
        await renderWidget(env, chatId, messageId, step2.text, step2.reply_markup);
        return;
      }

      const portalBtn = safeWebAppButton(
        "افتح لوحة الأسرة",
        appOrigin,
        "/parent/",
        "primary"
      );
      const text =
        `<b>تم اعتماد صفتك: ${escapeHtml(updated.relationLabel)}</b>\n\n` +
        `أصبحت عضواً في «${escapeHtml(familyInfo.familyTitle)}» بصلاحية <b>${escapeHtml(permissionLevelArabicLabel(updated.permissionLevel))}</b>.`;
      const replyRows: TelegramInlineKeyboardButton[][] = [];
      if (portalBtn) replyRows.push([portalBtn]);
      replyRows.push([
        { text: "القائمة الرئيسية", callback_data: fitCallbackData("menu:home") },
      ]);
      await renderWidget(env, chatId, messageId, text, {
        inline_keyboard: replyRows,
      });
      return;
    }

    if (data === "onb:why_drive") {
      await answerCallbackQuery(env, cb.id);
      const view = buildOnboardingWhyDriveView();
      await renderWidget(env, chatId, messageId, view.text, view.reply_markup);
      return;
    }

    if (data === "onb:finish") {
      await answerCallbackQuery(env, cb.id, "اكتمل الإعداد الأساسي");
      const view = buildOnboardingStep3View(appOrigin);
      await renderWidget(env, chatId, messageId, view.text, view.reply_markup);
      return;
    }

    // 2. OAuth connection and re-sync actions.
    if (data === "drv:connect") {
      if (
        await rejectBotMutationWithoutPermission(
          env,
          cb.id,
          currentMember,
          ["OWNER"],
          "ربط جوجل درايف مخصص لمدير العائلة فقط."
        )
      ) {
        return;
      }
      if (!isGoogleOAuthConfigured(env)) {
        await answerCallbackQuery(
          env,
          cb.id,
          "ربط جوجل درايف غير مهيأ على الخادم حالياً.",
          true
        );
        return;
      }

      const { stateToken } = await createOAuthState(env.DB, familyId, 600);
      const authUrl = buildGoogleOAuthStartUrl(
        env,
        `${cleanOriginUrl(appOrigin)}/api/drive/oauth/callback`,
        stateToken
      );
      const connectBtn = safeUrlButton(
        "متابعة الربط الآمن مع جوجل",
        authUrl,
        "success"
      );
      const rows: TelegramInlineKeyboardButton[][] = [];
      if (connectBtn) rows.push([connectBtn]);
      rows.push([
        {
          text: "أكمل الإعداد لاحقاً",
          callback_data: fitCallbackData("onb:finish"),
        },
        {
          text: "رجوع",
          callback_data: fitCallbackData("menu:home"),
        },
      ]);
      const text =
        `<b>ربط جوجل درايف</b>\n\n` +
        `اضغط الزر التالي وأكمل موافقة جوجل. تنتهي صلاحية رابط الربط بعد 10 دقائق ويُستخدم مرة واحدة.\n` +
        `كما يمكنك دائماً لصق رابط أي مجلد عام من جوجل درايف هنا مباشرة دون تسجيل دخول.`;
      await answerCallbackQuery(env, cb.id, "رابط الربط جاهز");
      await renderWidget(env, chatId, messageId, text, { inline_keyboard: rows });
      return;
    }

    if (data === "drv:sync") {
      if (
        await rejectBotMutationWithoutPermission(
          env,
          cb.id,
          currentMember,
          ["OWNER", "FULL", "CONTENT"],
          "صلاحيات حسابك لا تسمح بمزامنة مكتبة جوجل درايف."
        )
      ) {
        return;
      }
      const driveStatus = await getFamilyDriveOAuthStatus(env.DB, env, familyId);
      const rootFolderId = driveStatus.folders.root;
      const accessToken = await getValidFamilyDriveAccessToken(env.DB, env, familyId);
      if (!driveStatus.connected || !rootFolderId || !accessToken) {
        await answerCallbackQuery(
          env,
          cb.id,
          "اربط جوجل درايف أولاً ثم أعد المحاولة.",
          true
        );
        return;
      }
      const synced = await syncFamilyDriveFolder(
        env.DB,
        familyId,
        rootFolderId,
        "ROOT",
        env.GOOGLE_DRIVE_API_KEY,
        accessToken
      );
      await answerCallbackQuery(
        env,
        cb.id,
        `تمت مزامنة ${toArabicDigits(synced.syncedItems)} مادة`
      );
      return;
    }

    // 3. Kid Install Link (in-place widget)
    if (data === "kidlink") {
      await answerCallbackQuery(env, cb.id);
      const guide = renderKidLinkScreen(appOrigin, env.GITHUB_REPO);
      await renderWidget(env, chatId, messageId, guide.text, guide.reply_markup);
      return;
    }

    // 4. Quick Menu Navigation (`menu:home`, `menu:store`, `menu:share`, `menu:drive`, `menu:kids`, `menu:garden`, `menu:quiet`)
    if (data.startsWith("menu:")) {
      const sub = data.slice(5);
      await clearBotAwaitingState(env.DB, familyId, cb.from.id, chatId);
      await answerCallbackQuery(env, cb.id);

      if (sub === "home") {
        const children = await listFamilyChildren(env.DB, familyId);
        const home = buildHomeDashboardView(
          familyInfo.familyTitle,
          children,
          appOrigin,
          env.GITHUB_REPO
        );
        await renderWidget(env, chatId, messageId, home.text, home.reply_markup);
        return;
      }

      if (sub === "drive") {
        const guide = buildDriveGuideMessage(appOrigin);
        await renderWidget(env, chatId, messageId, guide.text, guide.reply_markup);
        return;
      }

      if (sub === "share") {
        const view = await buildShareHomeView(env.DB, familyId, appOrigin);
        await renderWidget(env, chatId, messageId, view.text, view.reply_markup);
        return;
      }

      const { children, active } = await listChildrenWithOwnerOnlyStarterFallback(
        env.DB,
        familyId,
        currentMember
      );
      if (!active) {
        await renderWidget(
          env,
          chatId,
          messageId,
          "لا يوجد ملف طفل حالياً. اطلب من مدير العائلة إضافة طفل.",
          {
            inline_keyboard: [
              [{ text: "رجوع", callback_data: fitCallbackData("menu:home") }],
            ],
          }
        );
        return;
      }

      if (sub === "store") {
        const view = await buildStoreGatesHomeView(
          env.DB,
          familyId,
          children,
          active,
          appOrigin
        );
        await renderWidget(env, chatId, messageId, view.text, view.reply_markup);
        return;
      }

      if (sub === "garden") {
        const view = buildGardenView(children, active, appOrigin);
        await renderWidget(env, chatId, messageId, view.text, view.reply_markup);
        return;
      }

      if (sub === "quiet") {
        const view = buildQuietControlView(children, appOrigin);
        await renderWidget(env, chatId, messageId, view.text, view.reply_markup);
        return;
      }

      const view = buildKidsQuickControlView(children, active, appOrigin, currentMember);
      await renderWidget(env, chatId, messageId, view.text, view.reply_markup);
      return;
    }

    // 4B. Full Child Management Widget (`child:list`, `child:add`, `child:cancel`, `child:ren:<id>`, `child:pair:<id>`, `child:del:<id>`, `child:delok:<id>`, legacy `addchild`)
    if (data === "child:list" || data === "child:cancel") {
      await clearBotAwaitingState(env.DB, familyId, cb.from.id, chatId);
      await answerCallbackQuery(env, cb.id, data === "child:cancel" ? "تم الإلغاء" : undefined);
      const children = await listFamilyChildren(env.DB, familyId);
      const view = buildChildrenListView(children, currentMember, appOrigin);
      await renderWidget(env, chatId, messageId, view.text, view.reply_markup);
      return;
    }

    if (data === "child:add" || data === "addchild") {
      if (
        await rejectBotMutationWithoutPermission(
          env,
          cb.id,
          currentMember,
          ["OWNER"],
          "إضافة الأطفال مخصصة لمدير العائلة فقط."
        )
      ) {
        return;
      }
      await setBotAwaitingState(env.DB, {
        familyId,
        telegramUserId: cb.from.id,
        chatId,
        kind: "ADD_CHILD",
        messageId,
      });
      await answerCallbackQuery(env, cb.id);
      await renderWidget(
        env,
        chatId,
        messageId,
        `<b>إضافة طفل جديد</b>\n\nاكتب اسم الطفل الجديد الآن في المحادثة (مثال: سارة أو عمر):`,
        {
          inline_keyboard: [
            [
              {
                text: "إلغاء ورجوع",
                callback_data: fitCallbackData("child:cancel"),
              },
            ],
          ],
        }
      );
      return;
    }

    if (data.startsWith("child:ren:")) {
      if (
        await rejectBotMutationWithoutPermission(
          env,
          cb.id,
          currentMember,
          ["OWNER", "FULL"],
          "صلاحيات حسابك لا تسمح بتعديل اسم الطفل."
        )
      ) {
        return;
      }
      const childId = data.slice("child:ren:".length).trim();
      const children = await listFamilyChildren(env.DB, familyId);
      const target = children.find((c) => c.id === childId);
      if (!target) {
        await answerCallbackQuery(env, cb.id, "لم يتم العثور على ملف الطفل", true);
        return;
      }
      await setBotAwaitingState(env.DB, {
        familyId,
        telegramUserId: cb.from.id,
        chatId,
        kind: "RENAME_CHILD",
        childId: target.id,
        messageId,
      });
      await answerCallbackQuery(env, cb.id);
      await renderWidget(
        env,
        chatId,
        messageId,
        `<b>تغيير اسم «${escapeHtml(target.name)}»</b>\n\nاكتب الاسم الجديد الآن في المحادثة:`,
        {
          inline_keyboard: [
            [
              {
                text: "إلغاء ورجوع",
                callback_data: fitCallbackData(`kidv:${target.id}`),
              },
            ],
          ],
        }
      );
      return;
    }

    if (data.startsWith("child:pair:")) {
      if (
        await rejectBotMutationWithoutPermission(
          env,
          cb.id,
          currentMember,
          ["OWNER"],
          "ربط أجهزة الأطفال مخصص لمدير العائلة فقط."
        )
      ) {
        return;
      }
      const childId = data.slice("child:pair:".length).trim();
      const children = await listFamilyChildren(env.DB, familyId);
      const target = children.find((c) => c.id === childId);
      if (!target) {
        await answerCallbackQuery(env, cb.id, "لم يتم العثور على ملف الطفل", true);
        return;
      }
      await setBotAwaitingState(env.DB, {
        familyId,
        telegramUserId: cb.from.id,
        chatId,
        kind: "PAIR_CHILD",
        childId: target.id,
        messageId,
      });
      await answerCallbackQuery(env, cb.id);
      const origin = cleanOriginUrl(appOrigin);
      const installUrl = origin ? `${origin}/install` : "";
      const apkUrl = origin && buildAndroidApkReleaseUrl(env.GITHUB_REPO) ? `${origin}/download/hadaiq-kid.apk` : null;
      const pairRows: TelegramInlineKeyboardButton[][] = [];
      const openKidBtn = installUrl
        ? safeUrlButton("فتح شاشة الطفل", installUrl, "primary")
        : null;
      if (openKidBtn) {
        pairRows.push([openKidBtn]);
      }
      if (apkUrl) {
        const apkBtn = safeUrlButton("تطبيق أندرويد", apkUrl);
        if (apkBtn) pairRows.push([apkBtn]);
      }
      pairRows.push([
        {
          text: "رجوع",
          callback_data: fitCallbackData(`kidv:${target.id}`),
        },
      ]);
      await renderWidget(
        env,
        chatId,
        messageId,
        `<b>ربط جهاز لـ «${escapeHtml(target.name)}»</b>\n\n` +
          `1. افتح شاشة الطفل على التابلت أو الهاتف عبر الزر أدناه.\n` +
          `2. اختر من قائمة المتصفح <b>«إضافة إلى الشاشة الرئيسية»</b> لتعمل بملء الجهاز.\n` +
          `3. أرسل <b>رمز الربط المكوّن من 6 أرقام</b> هنا في المحادثة ليرتبط الجهاز فوراً بـ «${escapeHtml(target.name)}».`,
        { inline_keyboard: pairRows }
      );
      return;
    }

    if (data.startsWith("child:del:")) {
      if (
        await rejectBotMutationWithoutPermission(
          env,
          cb.id,
          currentMember,
          ["OWNER"],
          "حذف ملف الطفل مخصص لمدير العائلة فقط."
        )
      ) {
        return;
      }
      const childId = data.slice("child:del:".length).trim();
      const children = await listFamilyChildren(env.DB, familyId);
      const target = children.find((c) => c.id === childId);
      if (!target) {
        await answerCallbackQuery(env, cb.id, "لم يتم العثور على ملف الطفل", true);
        return;
      }
      await answerCallbackQuery(env, cb.id);
      await renderWidget(
        env,
        chatId,
        messageId,
        `<b>تأكيد حذف «${escapeHtml(target.name)}»</b>\n\n` +
          `سيتم حذف ملف الطفل وفك ربط أجهزته المرتبطة نهائياً. هل أنت متأكد؟`,
        {
          inline_keyboard: [
            [
              {
                text: `نعم، احذف «${truncateText(target.name, 16)}»`,
                callback_data: fitCallbackData(`child:delok:${target.id}`),
                style: "danger",
              },
            ],
            [
              {
                text: "رجوع",
                callback_data: fitCallbackData(`kidv:${target.id}`),
              },
            ],
          ],
        }
      );
      return;
    }

    if (data.startsWith("child:delok:")) {
      if (
        await rejectBotMutationWithoutPermission(
          env,
          cb.id,
          currentMember,
          ["OWNER"],
          "حذف ملف الطفل مخصص لمدير العائلة فقط."
        )
      ) {
        return;
      }
      const childId = data.slice("child:delok:".length).trim();
      await clearBotAwaitingState(env.DB, familyId, cb.from.id, chatId);
      await deleteChildProfile(env.DB, familyId, childId);
      await answerCallbackQuery(env, cb.id, "تم حذف ملف الطفل");
      const remaining = await listFamilyChildren(env.DB, familyId);
      const view = buildChildrenListView(remaining, currentMember, appOrigin);
      await renderWidget(env, chatId, messageId, view.text, view.reply_markup);
      return;
    }

    // 4C. Child Switcher (`kidv:<childId>`), Tab Toggle (`tab:<childId>:<placeKey>`), Quota (`qtp:` / `qtstep:`), Quiet (`quiet:`), Garden (`garden:`)
    if (
      data.startsWith("kidv:") ||
      data.startsWith("tab:") ||
      data.startsWith("qtp:") ||
      data.startsWith("qtstep:") ||
      data.startsWith("quiet:") ||
      data.startsWith("garden:")
    ) {
      await clearBotAwaitingState(env.DB, familyId, cb.from.id, chatId);
      const parts = data.split(":");
      const childId = parts[1];
      let children = await listFamilyChildren(env.DB, familyId);
      let target = children.find((c) => c.id === childId) || children[0];
      if (!target) {
        await answerCallbackQuery(env, cb.id, "لم يتم العثور على ملف الطفل");
        return;
      }

      const changesChildSettings =
        data.startsWith("tab:") ||
        data.startsWith("qtp:") ||
        data.startsWith("qtstep:") ||
        data.startsWith("quiet:");
      if (
        changesChildSettings &&
        (await rejectBotMutationWithoutPermission(
          env,
          cb.id,
          currentMember,
          ["OWNER", "FULL"],
          "صلاحيات حسابك لا تسمح بتعديل إعدادات الطفل."
        ))
      ) {
        return;
      }

      if (data.startsWith("tab:")) {
        const placeKey = parts[2] as Exclude<PlaceKey, "channels">;
        if (placeKey in PLACE_BUTTON_LABELS) {
          const nextVal = !(target.places[placeKey] !== false);
          const patchPlaces: Partial<ChildPlaces> = {
            [placeKey]: nextVal,
            ...(placeKey === "watch" ? { channels: nextVal } : {}),
          };
          target = await updateChildProfile(env.DB, familyId, target.id, {
            places: patchPlaces,
          });
          children = await listFamilyChildren(env.DB, familyId);
          const label = PLACE_BUTTON_LABELS[placeKey];
          await answerCallbackQuery(
            env,
            cb.id,
            nextVal
              ? `تم إظهار قسم ${label} لـ «${target.name}»`
              : `تم إخفاء قسم ${label} عن «${target.name}»`
          );
        } else {
          await answerCallbackQuery(env, cb.id);
        }
      } else if (data.startsWith("qtp:") || data.startsWith("qtstep:")) {
        const rawVal = Number(parts[2]);
        if (Number.isFinite(rawVal)) {
          const nextDay = data.startsWith("qtstep:")
            ? Math.max(15, Math.min(180, target.rules.quota_min.day + rawVal))
            : Math.max(15, Math.min(180, rawVal));
          target = await updateChildProfile(env.DB, familyId, target.id, {
            rules: {
              quota_min: { day: nextDay, week: nextDay * 6 },
              windows: target.rules.windows,
              ...(target.rules.quiet_mode !== undefined
                ? { quiet_mode: target.rules.quiet_mode }
                : {}),
            },
          });
          children = await listFamilyChildren(env.DB, familyId);
          await answerCallbackQuery(
            env,
            cb.id,
            `تم ضبط الحصة اليومية لـ «${target.name}» على ${toArabicDigits(nextDay)} دقيقة`
          );
        } else {
          await answerCallbackQuery(env, cb.id);
        }
      } else if (data.startsWith("quiet:")) {
        const nextQuiet = !Boolean(target.rules.quiet_mode);
        target = await updateChildProfile(env.DB, familyId, target.id, {
          rules: {
            quota_min: target.rules.quota_min,
            windows: target.rules.windows,
            quiet_mode: nextQuiet,
          },
        });
        children = await listFamilyChildren(env.DB, familyId);
        await answerCallbackQuery(
          env,
          cb.id,
          nextQuiet
            ? `تم تفعيل وضع الهدوء لـ «${target.name}»`
            : `تم إيقاف وضع الهدوء لـ «${target.name}»`
        );

        const isQuietCard = Boolean(
          cb.message?.text?.includes("وضع الهدوء الفوري")
        );
        const view = isQuietCard
          ? buildQuietControlView(children, appOrigin)
          : buildKidsQuickControlView(children, target, appOrigin, currentMember);
        await renderWidget(env, chatId, messageId, view.text, view.reply_markup);
        return;
      } else if (data.startsWith("garden:")) {
        await answerCallbackQuery(env, cb.id);
        const view = buildGardenView(children, target, appOrigin);
        await renderWidget(env, chatId, messageId, view.text, view.reply_markup);
        return;
      } else {
        await answerCallbackQuery(env, cb.id);
      }

      const view = buildKidsQuickControlView(children, target, appOrigin, currentMember);
      await renderWidget(env, chatId, messageId, view.text, view.reply_markup);
      return;
    }

    // 5. 4-Gate Store Navigation, Child/ALL Install & Uninstall (`stv:`, `stcat:`, `stp:`, `st:`, `sta:`, `stu:`)
    if (
      data.startsWith("stv:") ||
      data.startsWith("stcat:") ||
      data.startsWith("stp:") ||
      data.startsWith("st:") ||
      data.startsWith("sta:") ||
      data.startsWith("stu:")
    ) {
      const parts = data.split(":");
      const childId = parts[1];
      const children = await listFamilyChildren(env.DB, familyId);
      const target = children.find((c) => c.id === childId) || children[0];
      if (!target) {
        await answerCallbackQuery(env, cb.id, "لم يتم العثور على ملف الطفل");
        return;
      }

      if (data.startsWith("stv:")) {
        await answerCallbackQuery(env, cb.id);
        const view = await buildStoreGatesHomeView(
          env.DB,
          familyId,
          children,
          target,
          appOrigin
        );
        await renderWidget(env, chatId, messageId, view.text, view.reply_markup);
        return;
      }

      let gateKey: StoreGateKey = "vid";
      let page = 0;

      if (data.startsWith("stcat:")) {
        gateKey = isStoreGateKey(parts[2] || "") ? (parts[2] as StoreGateKey) : "vid";
        page = Math.max(0, Number(parts[3]) || 0);
        await answerCallbackQuery(env, cb.id);
      } else if (data.startsWith("stp:")) {
        page = Math.max(0, Number(parts[2]) || 0);
        await answerCallbackQuery(env, cb.id);
      } else if (
        data.startsWith("st:") ||
        data.startsWith("sta:") ||
        data.startsWith("stu:")
      ) {
        if (
          await rejectBotMutationWithoutPermission(
            env,
            cb.id,
            currentMember,
            ["OWNER", "FULL", "CONTENT"],
            "صلاحيات حسابك لا تسمح بإدارة محتوى المتجر."
          )
        ) {
          return;
        }
        const isAllInstall = data.startsWith("sta:");
        const isAllUninstall = data.startsWith("stu:");
        const hasGateAndPage =
          parts.length >= 5 && isStoreGateKey(parts[2] || "") && /^\d+$/.test(parts[3] || "");
        const hasLegacyPage =
          !hasGateAndPage && parts.length >= 4 && /^\d+$/.test(parts[2] || "");

        const itemId = hasGateAndPage
          ? parts.slice(4).join(":")
          : hasLegacyPage
          ? parts.slice(3).join(":")
          : parts.slice(2).join(":");

        page = hasGateAndPage
          ? Math.max(0, Number(parts[3]) || 0)
          : hasLegacyPage
          ? Math.max(0, Number(parts[2]) || 0)
          : 0;

        const currentLib = await listStoreAndFamilyLibraryForChild(
          env.DB,
          familyId,
          target.id
        );
        const found = currentLib.allItems.find((i) => i.id === itemId);
        gateKey = hasGateAndPage
          ? (parts[2] as StoreGateKey)
          : found
          ? inferStoreGateFromKind(found.itemKind)
          : "vid";

        const source = found?.itemSource ?? "STORE";

        if (isAllInstall) {
          if (source === "STORE") {
            const res = await installStoreItem(env.DB, familyId, itemId, "ALL");
            const taskSuffix =
              res.addedTaskCount > 0
                ? ` (أضيفت ${toArabicDigits(res.addedTaskCount)} مهام)`
                : "";
            await answerCallbackQuery(
              env,
              cb.id,
              `تم التثبيت لجميع الأطفال${taskSuffix}`
            );
          } else {
            for (const ch of children) {
              await setChildItemPermission(
                env.DB,
                familyId,
                ch.id,
                "FAMILY",
                itemId,
                true
              );
            }
            await answerCallbackQuery(env, cb.id, "تمت الإتاحة لجميع الأطفال");
          }
        } else if (isAllUninstall) {
          if (source === "STORE") {
            await uninstallStoreItem(env.DB, familyId, itemId, "ALL");
          } else {
            for (const ch of children) {
              await setChildItemPermission(
                env.DB,
                familyId,
                ch.id,
                "FAMILY",
                itemId,
                false
              );
            }
          }
          await answerCallbackQuery(env, cb.id, "تمت الإزالة من جميع الأطفال");
        } else {
          const nextEnabled = found ? !found.enabled : true;
          if (source === "STORE") {
            if (nextEnabled) {
              const res = await installStoreItem(
                env.DB,
                familyId,
                itemId,
                target.id
              );
              const taskSuffix =
                res.addedTaskCount > 0
                  ? ` (أضيفت ${toArabicDigits(res.addedTaskCount)} مهام)`
                  : "";
              await answerCallbackQuery(
                env,
                cb.id,
                `تمت إتاحة المحتوى على شاشة «${target.name}»${taskSuffix}`
              );
            } else {
              await uninstallStoreItem(env.DB, familyId, itemId, target.id);
              await answerCallbackQuery(
                env,
                cb.id,
                `تم إخفاء المحتوى عن شاشة «${target.name}»`
              );
            }
          } else {
            await setChildItemPermission(
              env.DB,
              familyId,
              target.id,
              "FAMILY",
              itemId,
              nextEnabled
            );
            await answerCallbackQuery(
              env,
              cb.id,
              nextEnabled
                ? `تمت إتاحة المحتوى على شاشة «${target.name}»`
                : `تم إخفاء المحتوى عن شاشة «${target.name}»`
            );
          }
        }
      }

      const view = await buildStoreGateItemsView(
        env.DB,
        familyId,
        children,
        target,
        gateKey,
        appOrigin,
        page
      );
      await renderWidget(env, chatId, messageId, view.text, view.reply_markup);
      return;
    }

    // 5B. Decentralized Family Sharing Callbacks (`shhelp:`, `shnew:`, `shmk:`, `shview:`, `shsub:`, `shimp:`, `shign:`)
    const changesSharedContent =
      data.startsWith("shnew:") ||
      data.startsWith("shmk:") ||
      data.startsWith("shsub:") ||
      data.startsWith("shimp:");
    if (
      changesSharedContent &&
      (await rejectBotMutationWithoutPermission(
        env,
        cb.id,
        currentMember,
        ["OWNER", "FULL", "CONTENT"],
        "صلاحيات حسابك لا تسمح بإدارة المحتوى المشترك."
      ))
    ) {
      return;
    }

    if (data === "shhelp:import") {
      await answerCallbackQuery(env, cb.id);
      await renderWidget(
        env,
        chatId,
        messageId,
        `<b>استيراد حزمة مشاركة عائلية</b>\n\n` +
          `أرسل الآن رمز المشاركة الذي وصلك مباشرة في هذه المحادثة، وسأعرض لك معاينة الحزمة قبل تثبيتها.`,
        {
          inline_keyboard: [
            [
              {
                text: "رجوع",
                callback_data: fitCallbackData("menu:share"),
              },
            ],
          ],
        }
      );
      return;
    }

    if (data === "shnew:tasks") {
      const children = await listFamilyChildren(env.DB, familyId);
      if (children.length === 0) {
        await answerCallbackQuery(env, cb.id, "لا يوجد ملف طفل حالياً", true);
        return;
      }
      if (children.length === 1) {
        const ch = children[0];
        if (ch.tasks.length === 0) {
          await answerCallbackQuery(
            env,
            cb.id,
            "لا توجد مهام مسجلة لدى هذا الطفل للمشاركة",
            true
          );
          return;
        }
        const pack = await createFamilySharePack(env.DB, familyId, actorName, {
          packKind: "TASK_PACK",
          title: `مجموعة مهام ${ch.name}`,
          category: "مهام يومية",
          payload: {
            tasks: ch.tasks,
            description: `مجموعة مهام يومية من ${familyInfo.familyTitle}`,
          },
        });
        await answerCallbackQuery(env, cb.id, `تم إنشاء الرمز ${pack.shareCode}`);
        const detail = buildSharePackDetailView(pack, appOrigin);
        await renderWidget(env, chatId, messageId, detail.text, detail.reply_markup);
        return;
      }

      await answerCallbackQuery(env, cb.id);
      const rows: TelegramInlineKeyboardButton[][] = children
        .slice(0, 6)
        .map((ch) => [
          {
            text: `مشاركة مهام «${truncateText(ch.name, 20)}»`,
            callback_data: fitCallbackData(`shmk:t:${ch.id}`),
          },
        ]);
      rows.push([
        {
          text: "رجوع",
          callback_data: fitCallbackData("menu:share"),
        },
      ]);
      await renderWidget(
        env,
        chatId,
        messageId,
        `اختر الطفل الذي تريد مشاركة مجموعة مهامه اليومية:`,
        { inline_keyboard: rows }
      );
      return;
    }

    if (data === "shnew:media") {
      await answerCallbackQuery(env, cb.id);
      const [channels, children] = await Promise.all([
        listFamilyChannels(env.DB, familyId),
        listFamilyChildren(env.DB, familyId),
      ]);
      const child0 = children[0];
      const lib = child0
        ? await listStoreAndFamilyLibraryForChild(env.DB, familyId, child0.id)
        : null;
      const familyItems = lib ? lib.familyItems : [];

      if (channels.length === 0 && familyItems.length === 0) {
        const emptyRows: TelegramInlineKeyboardButton[][] = [
          [
            {
              text: "إنشاء كود لمجموعة مهام",
              callback_data: fitCallbackData("shnew:tasks"),
            },
          ],
          [
            {
              text: "رجوع",
              callback_data: fitCallbackData("menu:share"),
            },
          ],
        ];
        const emptyText =
          `<b>لا توجد قنوات أو مواد عائلية مخصصة بعد</b>\n\n` +
          `أرسل أي مقطع فيديو أو كتاب أو لعبة أو رابط جوجل درايف في المحادثة أولاً لتتمكن من مشاركتها برمز مع الأهل والأصدقاء، أو أنشئ رمزاً لمجموعة المهام اليومية.`;
        await renderWidget(env, chatId, messageId, emptyText, {
          inline_keyboard: emptyRows,
        });
        return;
      }

      const rows: TelegramInlineKeyboardButton[][] = [];
      for (const ch of channels.slice(0, 6)) {
        rows.push([
          {
            text: `قناة: ${truncateText(ch.title, 26)}`,
            callback_data: fitCallbackData(`shmk:c:${ch.id}`),
          },
        ]);
      }
      for (const item of familyItems.slice(0, 6)) {
        rows.push([
          {
            text: `${packKindArabicLabel(item.itemKind)}: ${truncateText(item.title, 22)}`,
            callback_data: fitCallbackData(`shmk:i:${item.id}`),
          },
        ]);
      }
      rows.push([
        {
          text: "رجوع",
          callback_data: fitCallbackData("menu:share"),
        },
      ]);
      await renderWidget(
        env,
        chatId,
        messageId,
        `اختر القناة أو المادة العائلية التي تريد إنشاء رمز مشاركة لها:`,
        { inline_keyboard: rows }
      );
      return;
    }

    if (data.startsWith("shmk:")) {
      const [, kindFlag, targetId] = data.split(":");
      let pack: FamilySharePack | null = null;

      if (kindFlag === "t") {
        const children = await listFamilyChildren(env.DB, familyId);
        const child = children.find((c) => c.id === targetId);
        if (!child || child.tasks.length === 0) {
          await answerCallbackQuery(
            env,
            cb.id,
            "تعذر العثور على مهام لهذا الطفل",
            true
          );
          return;
        }
        pack = await createFamilySharePack(env.DB, familyId, actorName, {
          packKind: "TASK_PACK",
          title: `مجموعة مهام ${child.name}`,
          category: "مهام يومية",
          payload: {
            tasks: child.tasks,
            description: `مجموعة مهام يومية من ${familyInfo.familyTitle}`,
          },
        });
      } else if (kindFlag === "c") {
        const ch = await env.DB.prepare(
          `SELECT id, channel_kind, title, cover_url, drive_folder_id
           FROM family_channels
           WHERE id = ?1 AND family_id = ?2
           LIMIT 1`
        )
          .bind(targetId, familyId)
          .first<{
            id: string;
            channel_kind: "VIDEOS" | "STORIES" | "GAMES";
            title: string;
            cover_url: string;
            drive_folder_id: string | null;
          }>();
        if (!ch) {
          await answerCallbackQuery(env, cb.id, "القناة غير موجودة", true);
          return;
        }
        const itemsRes = await env.DB.prepare(
          `SELECT id, item_kind, title, category, cover_url, drive_file_id,
                  telegram_file_id, mime_type, duration_sec, payload_json
           FROM family_items
           WHERE family_id = ?1 AND channel_id = ?2 AND item_kind != 'CHANNEL_LOGO'
           ORDER BY created_at ASC, rowid ASC`
        )
          .bind(familyId, ch.id)
          .all<{
            id: string;
            item_kind: StoreItemKind;
            title: string;
            category: string;
            cover_url: string;
            drive_file_id: string | null;
            telegram_file_id: string | null;
            mime_type: string;
            duration_sec: number;
            payload_json: string;
          }>();
        const chItems = itemsRes.results || [];
        if (ch.channel_kind === "VIDEOS") {
          pack = await createFamilySharePack(env.DB, familyId, actorName, {
            packKind: "VIDEO_CHANNEL",
            title: ch.title,
            category: chItems[0]?.category || "قنوات",
            payload: {
              coverUrl: ch.cover_url,
              ...(ch.drive_folder_id ? { driveFolderId: ch.drive_folder_id } : {}),
              videos: chItems.map((it) => ({
                title: it.title,
                coverUrl: it.cover_url,
                ...(it.drive_file_id ? { driveFileId: it.drive_file_id } : {}),
                ...(it.telegram_file_id
                  ? { telegramFileId: it.telegram_file_id }
                  : {}),
                mimeType: it.mime_type,
                durationSec: it.duration_sec,
              })),
            },
          });
        } else {
          const first = chItems[0];
          if (!first) {
            await answerCallbackQuery(
              env,
              cb.id,
              "هذه القناة لا تحتوي على مواد للمشاركة بعد",
              true
            );
            return;
          }
          const extra = safeJsonParse<Record<string, unknown>>(
            first.payload_json,
            {}
          );
          pack = await createFamilySharePack(env.DB, familyId, actorName, {
            packKind: first.item_kind,
            title: ch.title,
            category: first.category || "عام",
            payload: {
              ...extra,
              channelTitle: ch.title,
              coverUrl: first.cover_url,
              ...(first.drive_file_id ? { driveFileId: first.drive_file_id } : {}),
              ...(first.telegram_file_id
                ? { telegramFileId: first.telegram_file_id }
                : {}),
              mimeType: first.mime_type,
            },
          });
        }
      } else if (kindFlag === "i") {
        const item = await env.DB.prepare(
          `SELECT id, item_kind, title, category, cover_url, drive_file_id,
                  telegram_file_id, mime_type, duration_sec, payload_json
           FROM family_items
           WHERE id = ?1 AND family_id = ?2 AND item_kind != 'CHANNEL_LOGO'
           LIMIT 1`
        )
          .bind(targetId, familyId)
          .first<{
            id: string;
            item_kind: StoreItemKind;
            title: string;
            category: string;
            cover_url: string;
            drive_file_id: string | null;
            telegram_file_id: string | null;
            mime_type: string;
            duration_sec: number;
            payload_json: string;
          }>();
        if (!item) {
          await answerCallbackQuery(env, cb.id, "المادة غير موجودة", true);
          return;
        }
        const extra = safeJsonParse<Record<string, unknown>>(
          item.payload_json,
          {}
        );
        pack = await createFamilySharePack(env.DB, familyId, actorName, {
          packKind: item.item_kind,
          title: item.title,
          category: item.category || "عام",
          payload: {
            ...extra,
            coverUrl: item.cover_url,
            ...(item.drive_file_id ? { driveFileId: item.drive_file_id } : {}),
            ...(item.telegram_file_id
              ? { telegramFileId: item.telegram_file_id }
              : {}),
            mimeType: item.mime_type,
            durationSec: item.duration_sec,
          },
        });
      }

      if (!pack) {
        await answerCallbackQuery(env, cb.id, "تعذر إنشاء حزمة المشاركة", true);
        return;
      }

      await answerCallbackQuery(env, cb.id, `تم إنشاء الرمز ${pack.shareCode}`);
      const detail = buildSharePackDetailView(pack, appOrigin);
      await renderWidget(env, chatId, messageId, detail.text, detail.reply_markup);
      return;
    }

    if (data.startsWith("shview:")) {
      const shareId = data.slice(7).trim();
      const myPacks = await listFamilySharePacks(env.DB, familyId);
      const pack = myPacks.find((p) => p.id === shareId);
      if (!pack) {
        await answerCallbackQuery(env, cb.id, "الحزمة غير موجودة", true);
        return;
      }
      await answerCallbackQuery(env, cb.id);
      const detail = buildSharePackDetailView(pack, appOrigin);
      await renderWidget(env, chatId, messageId, detail.text, detail.reply_markup);
      return;
    }

    if (data.startsWith("shsub:")) {
      const shareId = data.slice(6).trim();
      const pack = await submitSharePackForOfficialReview(
        env.DB,
        familyId,
        shareId
      );
      await answerCallbackQuery(
        env,
        cb.id,
        "تم إرسال الاقتراح لمراجعة المتجر الرسمي"
      );

      const ownerId = String(env.PLATFORM_OWNER_TELEGRAM_ID || "").trim();
      if (ownerId && /^\d+$/.test(ownerId)) {
        await sendMessage(
          env,
          Number(ownerId),
          `<b>اقتراح جديد للمتجر الرسمي</b>\n\n` +
            `• العنوان: <b>${escapeHtml(pack.title)}</b>\n` +
            `• النوع: <b>${packKindArabicLabel(pack.packKind)}</b> · التصنيف: <b>${escapeHtml(pack.category)}</b>\n` +
            `• من: <b>${escapeHtml(pack.creatorName)}</b>\n` +
            `• رمز المشاركة: <code>${escapeHtml(pack.shareCode)}</code>\n` +
            `• معرّف الحزمة: <code>${escapeHtml(pack.id)}</code>`,
          {
            reply_markup: {
              inline_keyboard: [
                [
                  {
                    text: "اعتماد في المتجر العام",
                    callback_data: fitCallbackData(`own_app:${pack.id}`),
                    style: "success",
                  },
                  {
                    text: "رفض",
                    callback_data: fitCallbackData(`own_rej:${pack.id}`),
                    style: "danger",
                  },
                ],
              ],
            },
          }
        );
      }

      const detail = buildSharePackDetailView(pack, appOrigin);
      await renderWidget(env, chatId, messageId, detail.text, detail.reply_markup);
      return;
    }

    if (data.startsWith("shimp:")) {
      const rl = await checkAndRecordRateLimit(
        env.DB,
        `share_lookup:${familyId}`,
        20,
        600
      );
      if (!rl.allowed) {
        await answerCallbackQuery(
          env,
          cb.id,
          "محاولات كثيرة، يرجى الانتظار بضع دقائق",
          true
        );
        return;
      }
      const [, shareCode, target] = data.split(":");
      const res = await importFamilySharePack(
        env.DB,
        familyId,
        shareCode || "",
        target || "ALL"
      );
      await answerCallbackQuery(env, cb.id, "تم تثبيت الحزمة العائلية بنجاح");

      const children = await listFamilyChildren(env.DB, familyId);
      const targetChild =
        res.target === "ALL"
          ? null
          : children.find((c) => c.id === res.target) || null;
      const targetLabel = targetChild
        ? `لـ «${escapeHtml(targetChild.name)}»`
        : "لجميع الأطفال";
      const countLine =
        res.packKind === "TASK_PACK"
          ? `\n• المهام المضافة: <b>${toArabicDigits(res.addedTaskCount)}</b>`
          : `\n• العناصر المضافة: <b>${toArabicDigits(res.createdItemIds.length)}</b>`;

      const footer = buildActionFooterMarkup(appOrigin, "?tab=library", {
        text: "المكتبة والمتجر",
        callbackData: "menu:store",
      });
      await renderWidget(
        env,
        chatId,
        messageId,
        `<b>تم تثبيت «${escapeHtml(res.title)}» (${targetLabel})</b>\n` +
          `مشاركة عائلية من: ${escapeHtml(res.sharedBy)} — ليست من المتجر الرسمي${countLine}`,
        footer
      );
      return;
    }

    if (data.startsWith("shign:")) {
      const shareCode = data.slice(6).trim();
      await answerCallbackQuery(env, cb.id, "تم التجاهل");
      await renderWidget(
        env,
        chatId,
        messageId,
        `تم تجاهل رمز المشاركة <code>${escapeHtml(shareCode)}</code>.`,
        {
          inline_keyboard: [
            [
              {
                text: "رجوع",
                callback_data: fitCallbackData("menu:share"),
              },
            ],
          ],
        }
      );
      return;
    }

    // 6. Pairing Callbacks (`pair:<code6>:<childId>` and `pairnew:<code6>`)
    if (data.startsWith("pair:") || data.startsWith("pairnew:")) {
      if (
        await rejectBotMutationWithoutPermission(
          env,
          cb.id,
          currentMember,
          ["OWNER"],
          "ربط أجهزة الأطفال مخصص لمدير العائلة فقط."
        )
      ) {
        return;
      }
      let code6 = "";
      let targetChild: FamilyChildProfile | undefined;

      if (data.startsWith("pairnew:")) {
        code6 = normalizeDigits(data.slice(8)).replace(/\s+/g, "");
        const nowStr = nowIso();
        const validPairing = /^\d{6}$/.test(code6)
          ? await env.DB.prepare(
              `SELECT code FROM pairing_codes
               WHERE code = ?1 AND status = 'WAITING' AND one_time_token IS NULL AND expires_at > ?2
               LIMIT 1`
            )
              .bind(code6, nowStr)
              .first<{ code: string }>()
          : null;
        if (!validPairing) {
          await answerCallbackQuery(
            env,
            cb.id,
            "رمز الإقران غير صحيح أو منتهي الصلاحية",
            true
          );
          return;
        }
        const existing = await listFamilyChildren(env.DB, familyId);
        targetChild = await createChildWithPalette(
          env.DB,
          familyId,
          existing.length
        );
      } else {
        const [, rawCode, childId] = data.split(":");
        code6 = rawCode;
        const children = await listFamilyChildren(env.DB, familyId);
        targetChild = children.find((c) => c.id === childId);
      }

      if (!targetChild) {
        await answerCallbackQuery(env, cb.id, "ملف الطفل غير موجود", true);
        return;
      }

      await linkKidDeviceByCode(
        env.DB,
        familyId,
        targetChild.id,
        code6,
        `جهاز ${targetChild.name}`
      );
      await answerCallbackQuery(env, cb.id, "تم ربط الجهاز بنجاح");

      const doneText =
        `<b>تم ربط جهاز «${escapeHtml(targetChild.name)}» بنجاح</b>\n\n` +
        `ستنتقل شاشة الطفل الآن تلقائياً إلى حديقته الآمنة مع القصص والألعاب والمهام اليومية.`;
      const footer = buildActionFooterMarkup(
        appOrigin,
        `?tab=pair&child=${targetChild.id}`,
        { text: "إعدادات الطفل", callbackData: `kidv:${targetChild.id}` }
      );
      await renderWidget(env, chatId, messageId, doneText, footer);
      return;
    }

    // 7. Instant Task Confirmation (`cf:<childId>:<taskId>`)
    if (data.startsWith("cf:")) {
      const [, childId, ...taskParts] = data.split(":");
      const taskId = taskParts.join(":");
      const children = await listFamilyChildren(env.DB, familyId);
      const child = children.find((c) => c.id === childId);
      if (!child) {
        await answerCallbackQuery(env, cb.id, "ملف الطفل غير موجود", true);
        return;
      }

      await confirmChildTaskToday(env.DB, familyId, child.id, taskId, true);
      const taskTitle =
        child.tasks.find((t) => t.id === taskId)?.title || "المهمة اليومية";

      await answerCallbackQuery(
        env,
        cb.id,
        `تم تأكيد المهمة في سجل «${child.name}»`
      );

      if (cb.message?.text?.includes("بستان")) {
        const updatedChildren = await listFamilyChildren(env.DB, familyId);
        const updatedChild =
          updatedChildren.find((c) => c.id === child.id) || child;
        const view = buildGardenView(updatedChildren, updatedChild, appOrigin);
        if (messageId) {
          await editMessageText(env, chatId, messageId, view.text, {
            reply_markup: view.reply_markup,
          });
        }
        return;
      }

      // Preserve any remaining unconfirmed `cf:` task buttons if this came from a batched push alert
      const existingRows = (cb.message as { reply_markup?: TelegramInlineKeyboardMarkup } | undefined)
        ?.reply_markup?.inline_keyboard ?? [];
      const remainingTaskRows = existingRows.filter((row) =>
        row.some(
          (btn) =>
            btn.callback_data?.startsWith("cf:") &&
            btn.callback_data !== data
        )
      );

      const confirmedMsg =
        remainingTaskRows.length > 0
          ? `<b>تم تأكيد «${escapeHtml(taskTitle)}» في سجل «${escapeHtml(child.name)}»</b>\n` +
            `تبقّى <b>${toArabicDigits(remainingTaskRows.length)}</b> مهام بانتظار تأكيدك:`
          : `<b>تم تأكيد المهمة في سجل «${escapeHtml(child.name)}»</b>\n` +
            `المهمة المؤكدة: «<b>${escapeHtml(taskTitle)}</b>»`;

      const replyRows: TelegramInlineKeyboardButton[][] = [
        ...remainingTaskRows,
        [
          {
            text: "حالة البستان",
            callback_data: fitCallbackData(`garden:${child.id}`),
          },
          {
            text: "رسالة تشجيع",
            callback_data: fitCallbackData(`enc:${child.id}`),
          },
        ],
      ];
      const portalBtn = safeWebAppButton(
        "بوابة ولي الأمر",
        appOrigin,
        `/parent/?tab=today&child=${child.id}`,
        "primary"
      );
      if (portalBtn) {
        replyRows.push([portalBtn]);
      }

      if (messageId) {
        await editMessageText(env, chatId, messageId, confirmedMsg, {
          reply_markup: { inline_keyboard: replyRows },
        });
      }
      return;
    }

    // 8. Warm Encouragement Picker & Sender (`enc:<childId>` & `encm:<childId>:<presetKey>`)
    if (data.startsWith("enc:")) {
      const childId = data.slice(4);
      const children = await listFamilyChildren(env.DB, familyId);
      const child = children.find((c) => c.id === childId) || children[0];
      if (!child) {
        await answerCallbackQuery(env, cb.id, "ملف الطفل غير موجود", true);
        return;
      }
      await answerCallbackQuery(env, cb.id);
      const encRows: TelegramInlineKeyboardButton[][] = [
        [
          {
            text: "بارك الله فيك يا بطل، فخورون بك",
            callback_data: fitCallbackData(`encm:${child.id}:1`),
          },
        ],
        [
          {
            text: "أحسنت العمل، نبتتك تزداد تألقاً",
            callback_data: fitCallbackData(`encm:${child.id}:2`),
          },
        ],
        [
          {
            text: "شكراً لاهتمامك ومثابرتك الطيبة اليوم",
            callback_data: fitCallbackData(`encm:${child.id}:3`),
          },
        ],
      ];
      const customPortalBtn = safeWebAppButton(
        "كتابة رسالة خاصة في لوحة الأسرة",
        appOrigin,
        `/parent/?tab=today&child=${child.id}`,
        "primary"
      );
      if (customPortalBtn) {
        encRows.push([customPortalBtn]);
      }
      encRows.push([
        {
          text: "رجوع",
          callback_data: fitCallbackData(`kidv:${child.id}`),
        },
      ]);
      await renderWidget(
        env,
        chatId,
        messageId,
        `اختر رسالة التشجيع التي تود إظهارها الآن على شاشة «<b>${escapeHtml(child.name)}</b>»:`,
        { inline_keyboard: encRows }
      );
      return;
    }

    if (data.startsWith("encm:")) {
      if (
        await rejectBotMutationWithoutPermission(
          env,
          cb.id,
          currentMember,
          ["OWNER", "FULL"],
          "صلاحيات حسابك لا تسمح بإرسال رسائل إلى شاشة الطفل."
        )
      ) {
        return;
      }
      const [, childId, presetKey] = data.split(":");
      const msgText =
        ENCOURAGEMENT_PRESETS[presetKey] || ENCOURAGEMENT_PRESETS["1"];
      const updated = await updateChildProfile(env.DB, familyId, childId, {
        appendMessage: msgText,
      });
      await answerCallbackQuery(env, cb.id, "وصلت رسالة التشجيع");
      const footer = buildActionFooterMarkup(
        appOrigin,
        `?tab=today&child=${updated.id}`,
        { text: "حالة البستان", callbackData: `garden:${updated.id}` }
      );
      if (messageId) {
        await editMessageText(
          env,
          chatId,
          messageId,
          `<b>وصلت رسالة التشجيع إلى شاشة «${escapeHtml(updated.name)}»:</b>\n«${escapeHtml(msgText)}»`,
          { ...(footer ? { reply_markup: footer } : {}) }
        );
      }
      return;
    }

    // 9. Google Drive Pending Upload Placement (`upd:<uploadId>:<ROLE>`)
    if (data.startsWith("upd:")) {
      if (
        await rejectBotMutationWithoutPermission(
          env,
          cb.id,
          currentMember,
          ["OWNER"],
          "ربط مجلدات جوجل درايف مخصص لمدير العائلة فقط."
        )
      ) {
        return;
      }
      const [, uploadId, roleRaw] = data.split(":");
      const role: FamilyDriveFolderRole =
        roleRaw === "VIDEOS" ||
        roleRaw === "STORIES" ||
        roleRaw === "GAMES" ||
        roleRaw === "ROOT"
          ? roleRaw
          : "ROOT";

      const pending = await loadPendingBotUpload(env.DB, uploadId, familyId);
      if (!pending || !pending.drive_id_or_url) {
        await answerCallbackQuery(
          env,
          cb.id,
          "انتهت صلاحية هذا الطلب، أرسل الرابط مرة أخرى",
          true
        );
        return;
      }

      const roleArMap: Record<FamilyDriveFolderRole, string> = {
        VIDEOS: "مجلد المسرح والقنوات",
        STORIES: "مجلد القراءة والحكايات",
        GAMES: "مجلد ركن الألعاب",
        ROOT: "المجلد الرئيسي الشامل",
      };

      // If parent dropped a direct single Drive FILE link (/file/d/<id>) and picked VIDEOS/STORIES/GAMES:
      if (pending.suggested_role === "FILE" && role !== "ROOT") {
        const itemKind =
          role === "STORIES" ? "STORY" : role === "GAMES" ? "GAME" : "VIDEO";
        await addFamilyMediaItem(env.DB, familyId, {
          itemKind,
          title: pending.suggested_title,
          category: pending.suggested_category,
          sourceMode: "GOOGLE_DRIVE",
          driveFileId: pending.drive_id_or_url,
          enableForAllChildren: true,
        });
        await consumePendingBotUpload(env.DB, uploadId, familyId);
        await answerCallbackQuery(env, cb.id, "تمت إضافة الملف بنجاح");
        const footer = buildActionFooterMarkup(appOrigin, "?tab=drive", {
          text: "المكتبة والمتجر",
          callbackData: "menu:store",
        });
        if (messageId) {
          await editMessageText(
            env,
            chatId,
            messageId,
            `تمت إضافة «<b>${escapeHtml(pending.suggested_title)}</b>» من جوجل درايف إلى <b>${roleArMap[role]}</b> في مكتبة العائلة.`,
            { ...(footer ? { reply_markup: footer } : {}) }
          );
        }
        return;
      }

      const syncRes = await syncFamilyDriveFolder(
        env.DB,
        familyId,
        pending.drive_id_or_url,
        role,
        env.GOOGLE_DRIVE_API_KEY
      );

      // If link had ambiguous `?id=` (`UNKNOWN`) and folder scan failed as non-folder while parent picked VIDEOS/STORIES/GAMES, save as single Drive file
      if (
        pending.suggested_role === "UNKNOWN" &&
        role !== "ROOT" &&
        syncRes.syncedItems === 0 &&
        syncRes.error &&
        syncRes.error !== "missing_google_drive_api_key"
      ) {
        const itemKind =
          role === "STORIES" ? "STORY" : role === "GAMES" ? "GAME" : "VIDEO";
        await addFamilyMediaItem(env.DB, familyId, {
          itemKind,
          title: pending.suggested_title,
          category: pending.suggested_category,
          sourceMode: "GOOGLE_DRIVE",
          driveFileId: pending.drive_id_or_url,
          enableForAllChildren: true,
        });
        await consumePendingBotUpload(env.DB, uploadId, familyId);
        await answerCallbackQuery(env, cb.id, "تمت إضافة الملف بنجاح");
        const footer = buildActionFooterMarkup(appOrigin, "?tab=drive", {
          text: "المكتبة والمتجر",
          callbackData: "menu:store",
        });
        if (messageId) {
          await editMessageText(
            env,
            chatId,
            messageId,
            `تمت إضافة «<b>${escapeHtml(pending.suggested_title)}</b>» من جوجل درايف إلى <b>${roleArMap[role]}</b> في مكتبة العائلة.`,
            { ...(footer ? { reply_markup: footer } : {}) }
          );
        }
        return;
      }

      const driveAccessBlocked =
        Boolean(syncRes.error) ||
        (!env.GOOGLE_DRIVE_API_KEY && syncRes.syncedItems === 0);

      if (driveAccessBlocked) {
        await answerCallbackQuery(
          env,
          cb.id,
          "تعذر قراءة ملفات المجلد، تحقق من إعدادات المشاركة"
        );
        const retryFooter = buildActionFooterMarkup(appOrigin, "?tab=drive", {
          text: "إعادة الفحص",
          callbackData: `upd:${uploadId}:${role}`,
        });
        if (messageId) {
          await editMessageText(
            env,
            chatId,
            messageId,
            `حُفظ المجلد، لكن تعذّرت قراءة ملفاته حالياً. إن كنت نسخت الرابط يدوياً فتأكد من إتاحة العرض بالرابط، أو اربط جوجل درايف بضغطة واحدة من بوابة ولي الأمر ثم أعد المحاولة.`,
            { ...(retryFooter ? { reply_markup: retryFooter } : {}) }
          );
        }
        return;
      }

      if (syncRes.syncedItems === 0) {
        await answerCallbackQuery(
          env,
          cb.id,
          "تم ربط المجلد لكنه لا يحتوي ملفات مدعومة حالياً"
        );
        const retryFooter = buildActionFooterMarkup(appOrigin, "?tab=drive", {
          text: "إعادة الفحص",
          callbackData: `upd:${uploadId}:${role}`,
        });
        await renderWidget(
          env,
          chatId,
          messageId,
          `تم ربط المجلد، لكنه فارغ حالياً أو لا يحتوي على مقاطع فيديو أو كتب أو ألعاب أو صور مدعومة.`,
          retryFooter
        );
        return;
      }

      await consumePendingBotUpload(env.DB, uploadId, familyId);
      await answerCallbackQuery(env, cb.id, "تمت مزامنة مجلد جوجل درايف");

      const footer = buildActionFooterMarkup(appOrigin, "?tab=drive", {
        text: "المكتبة والمتجر",
        callbackData: "menu:store",
      });
      if (messageId) {
        await editMessageText(
          env,
          chatId,
          messageId,
          `<b>تم ربط ${roleArMap[role]} بجوجل درايف</b>\nتمت مزامنة <b>${toArabicDigits(syncRes.syncedItems)}</b> مادة داخل <b>${toArabicDigits(syncRes.syncedChannels)}</b> قنوات أو أقسام.`,
          { ...(footer ? { reply_markup: footer } : {}) }
        );
      }
      return;
    }

    // 10. Video Pending Upload Placement (`upv:<uploadId>:<channelId>` or `upvn:<uploadId>:<preset>`)
    if (data.startsWith("upv:") || data.startsWith("upvn:")) {
      if (
        await rejectBotMutationWithoutPermission(
          env,
          cb.id,
          currentMember,
          ["OWNER", "FULL", "CONTENT"],
          "صلاحيات حسابك لا تسمح بإضافة المحتوى."
        )
      ) {
        return;
      }
      const isNew = data.startsWith("upvn:");
      const [, uploadId, targetKey] = data.split(":");
      const pending = await loadPendingBotUpload(env.DB, uploadId, familyId);
      if (!pending || !pending.telegram_file_id) {
        await answerCallbackQuery(
          env,
          cb.id,
          "انتهت صلاحية هذا المقطع المؤقت، أرسله مجدداً",
          true
        );
        return;
      }

      const newChannelTitle = isNew
        ? NEW_VIDEO_CHANNEL_PRESETS[targetKey] || "قناة البيت الآمنة"
        : undefined;

      const added = await addFamilyMediaItem(env.DB, familyId, {
        channelId: isNew ? null : targetKey,
        ...(newChannelTitle ? { newChannelTitle } : {}),
        itemKind: "VIDEO",
        title: pending.suggested_title,
        category: pending.suggested_category,
        sourceMode: "TELEGRAM_FILE",
        telegramFileId: pending.telegram_file_id,
        mimeType: pending.mime_type || "video/mp4",
        durationSec: pending.duration_sec,
        enableForAllChildren: true,
      });

      await consumePendingBotUpload(env.DB, uploadId, familyId);
      await answerCallbackQuery(env, cb.id, "تمت إضافة المقطع للقناة");

      let channelLabel = newChannelTitle || "القناة المختارة";
      if (!isNew) {
        const chs = await listFamilyChannels(env.DB, familyId);
        const found = chs.find((c) => c.id === added.channelId);
        if (found) channelLabel = found.title;
      }

      const footer = buildActionFooterMarkup(appOrigin, "?tab=library", {
        text: "المكتبة والمتجر",
        callbackData: "menu:store",
      });
      if (messageId) {
        await editMessageText(
          env,
          chatId,
          messageId,
          `<b>تمت إضافة المقطع «${escapeHtml(added.title)}»</b> إلى <b>«${escapeHtml(channelLabel)}»</b> وأصبح متاحاً لأطفالك.`,
          { ...(footer ? { reply_markup: footer } : {}) }
        );
      }
      return;
    }

    // 11. Image Pending Upload Placement (`upi:<uploadId>:logo|story|enc` and `upil:<uploadId>:<channelId>`)
    if (data.startsWith("upi:") || data.startsWith("upil:")) {
      if (
        await rejectBotMutationWithoutPermission(
          env,
          cb.id,
          currentMember,
          ["OWNER", "FULL", "CONTENT"],
          "صلاحيات حسابك لا تسمح بإضافة المحتوى."
        )
      ) {
        return;
      }
      const parts = data.split(":");
      const uploadId = parts[1];
      const pending = await loadPendingBotUpload(env.DB, uploadId, familyId);
      if (!pending || !pending.telegram_file_id) {
        await answerCallbackQuery(
          env,
          cb.id,
          "انتهت صلاحية الصورة المؤقتة، أرسلها مجدداً",
          true
        );
        return;
      }

      if (data.startsWith("upil:")) {
        const channelId = parts[2];
        await addFamilyMediaItem(env.DB, familyId, {
          channelId,
          itemKind: "CHANNEL_LOGO",
          title: pending.suggested_title,
          sourceMode: "TELEGRAM_FILE",
          telegramFileId: pending.telegram_file_id,
          mimeType: pending.mime_type || "image/jpeg",
        });
        await consumePendingBotUpload(env.DB, uploadId, familyId);
        await answerCallbackQuery(env, cb.id, "تم تحديث شعار القناة");
        const footer = buildActionFooterMarkup(appOrigin, "?tab=library", {
          text: "المكتبة والمتجر",
          callbackData: "menu:store",
        });
        if (messageId) {
          await editMessageText(
            env,
            chatId,
            messageId,
            `<b>تم اعتماد الصورة شعاراً للقناة بنجاح.</b>`,
            { ...(footer ? { reply_markup: footer } : {}) }
          );
        }
        return;
      }

      const choice = parts[2];
      if (choice === "logo") {
        const videoChannels = (
          await listFamilyChannels(env.DB, familyId)
        ).filter((c) => c.channelKind === "VIDEOS");

        if (videoChannels.length === 0) {
          await addFamilyMediaItem(env.DB, familyId, {
            newChannelTitle:
              pending.suggested_title !== "صورة عائلية"
                ? pending.suggested_title
                : "قناة البيت",
            itemKind: "CHANNEL_LOGO",
            title: pending.suggested_title,
            sourceMode: "TELEGRAM_FILE",
            telegramFileId: pending.telegram_file_id,
            mimeType: pending.mime_type || "image/jpeg",
          });
          await consumePendingBotUpload(env.DB, uploadId, familyId);
          await answerCallbackQuery(env, cb.id, "تم إنشاء القناة وتعيين الشعار");
          const footer = buildActionFooterMarkup(appOrigin, "?tab=library", {
            text: "المكتبة والمتجر",
            callbackData: "menu:store",
          });
          if (messageId) {
            await editMessageText(
              env,
              chatId,
              messageId,
              `<b>تم إنشاء قناة جديدة وتعيين الصورة شعاراً لها بنجاح.</b>`,
              { ...(footer ? { reply_markup: footer } : {}) }
            );
          }
          return;
        }

        if (videoChannels.length === 1) {
          await addFamilyMediaItem(env.DB, familyId, {
            channelId: videoChannels[0].id,
            itemKind: "CHANNEL_LOGO",
            title: pending.suggested_title,
            sourceMode: "TELEGRAM_FILE",
            telegramFileId: pending.telegram_file_id,
            mimeType: pending.mime_type || "image/jpeg",
          });
          await consumePendingBotUpload(env.DB, uploadId, familyId);
          await answerCallbackQuery(env, cb.id, "تم تعيين شعار القناة");
          const footer = buildActionFooterMarkup(appOrigin, "?tab=library", {
            text: "المكتبة والمتجر",
            callbackData: "menu:store",
          });
          if (messageId) {
            await editMessageText(
              env,
              chatId,
              messageId,
              `<b>تم تعيين الصورة شعاراً لقناة «${escapeHtml(videoChannels[0].title)}».</b>`,
              { ...(footer ? { reply_markup: footer } : {}) }
            );
          }
          return;
        }

        await answerCallbackQuery(env, cb.id);
        const logoRows: TelegramInlineKeyboardButton[][] = videoChannels
          .slice(0, 6)
          .map((ch) => [
            {
              text: truncateText(ch.title, 28),
              callback_data: fitCallbackData(`upil:${uploadId}:${ch.id}`),
            },
          ]);
        logoRows.push([
          {
            text: "رجوع",
            callback_data: fitCallbackData("menu:home"),
          },
        ]);
        await renderWidget(
          env,
          chatId,
          messageId,
          `اختر القناة التي تريد وضع هذا الشعار لها:`,
          { inline_keyboard: logoRows }
        );
        return;
      }

      if (choice === "story") {
        const added = await addFamilyMediaItem(env.DB, familyId, {
          itemKind: "STORY",
          title:
            pending.suggested_title !== "صورة عائلية"
              ? pending.suggested_title
              : "لوحة قصصية مصورة",
          category: pending.suggested_category || "قصص",
          sourceMode: "TELEGRAM_FILE",
          telegramFileId: pending.telegram_file_id,
          mimeType: pending.mime_type || "image/jpeg",
          payload: {
            singleImageStory: true,
            captionText: pending.suggested_title,
          },
          enableForAllChildren: true,
        });
        await consumePendingBotUpload(env.DB, uploadId, familyId);
        await answerCallbackQuery(env, cb.id, "تمت إضافة القصة المصورة");
        const footer = buildActionFooterMarkup(appOrigin, "?tab=library", {
          text: "المكتبة والمتجر",
          callbackData: "menu:store",
        });
        if (messageId) {
          await editMessageText(
            env,
            chatId,
            messageId,
            `<b>تمت إضافة «${escapeHtml(added.title)}» إلى قسم القراءة والحكايات.</b>`,
            { ...(footer ? { reply_markup: footer } : {}) }
          );
        }
        return;
      }

      if (choice === "enc") {
        if (
          await rejectBotMutationWithoutPermission(
            env,
            cb.id,
            currentMember,
            ["OWNER", "FULL"],
            "صلاحيات حسابك لا تسمح بإرسال رسائل التشجيع."
          )
        ) {
          return;
        }
        const children = await listFamilyChildren(env.DB, familyId);
        const encText =
          pending.suggested_title && pending.suggested_title !== "صورة عائلية"
            ? pending.suggested_title
            : "رسالة محبة وتشجيع من والديك.";
        for (const ch of children) {
          await updateChildProfile(env.DB, familyId, ch.id, {
            appendMessage: encText,
          });
        }
        await consumePendingBotUpload(env.DB, uploadId, familyId);
        await answerCallbackQuery(env, cb.id, "وصلت رسالة التشجيع");
        const footer = buildActionFooterMarkup(appOrigin, "?tab=today", {
          text: "اليوم والبستان",
          callbackData: "menu:garden",
        });
        if (messageId) {
          await editMessageText(
            env,
            chatId,
            messageId,
            `<b>تم إرسال رسالة التشجيع إلى شاشة أطفالك بنجاح:</b>\n«${escapeHtml(encText)}»`,
            { ...(footer ? { reply_markup: footer } : {}) }
          );
        }
        return;
      }
    }

    // 12. PDF Story & HTML/ZIP Game Confirmation & Category Change (`upf:<uploadId>:add|cat` & `upfc:<uploadId>:<catCode>`)
    if (data.startsWith("upf:") || data.startsWith("upfc:")) {
      if (
        await rejectBotMutationWithoutPermission(
          env,
          cb.id,
          currentMember,
          ["OWNER", "FULL", "CONTENT"],
          "صلاحيات حسابك لا تسمح بإضافة المحتوى."
        )
      ) {
        return;
      }
      const parts = data.split(":");
      const uploadId = parts[1];
      const pending = await loadPendingBotUpload(env.DB, uploadId, familyId);
      if (!pending || !pending.telegram_file_id) {
        await answerCallbackQuery(
          env,
          cb.id,
          "انتهت صلاحية الملف المؤقت، أرسله مجدداً",
          true
        );
        return;
      }

      if (data.startsWith("upf:") && parts[2] === "cat") {
        await answerCallbackQuery(env, cb.id);
        await renderWidget(
          env,
          chatId,
          messageId,
          `اختر التصنيف المناسب لـ «<b>${escapeHtml(pending.suggested_title)}</b>» لإضافته فوراً:`,
          {
            inline_keyboard: [
              [
                {
                  text: "علوم",
                  callback_data: fitCallbackData(`upfc:${uploadId}:sci`),
                },
                {
                  text: "طبيعة",
                  callback_data: fitCallbackData(`upfc:${uploadId}:nat`),
                },
              ],
              [
                {
                  text: "آداب",
                  callback_data: fitCallbackData(`upfc:${uploadId}:eth`),
                },
                {
                  text: "قصص",
                  callback_data: fitCallbackData(`upfc:${uploadId}:sto`),
                },
              ],
              [
                {
                  text: "رجوع",
                  callback_data: fitCallbackData("menu:home"),
                },
              ],
            ],
          }
        );
        return;
      }

      const chosenCategory = data.startsWith("upfc:")
        ? CATEGORY_PRESETS[parts[2]] || pending.suggested_category
        : pending.suggested_category;

      const isStory = pending.detected_kind === "PDF_STORY";
      const added = await addFamilyMediaItem(env.DB, familyId, {
        itemKind: isStory ? "STORY" : "GAME",
        title: pending.suggested_title,
        category: chosenCategory,
        sourceMode: "TELEGRAM_FILE",
        telegramFileId: pending.telegram_file_id,
        mimeType:
          pending.mime_type ||
          (isStory ? "application/pdf" : "text/html"),
        payload: {
          fileName: pending.file_name,
          byteSize: pending.byte_size,
        },
        enableForAllChildren: true,
      });

      await consumePendingBotUpload(env.DB, uploadId, familyId);
      await answerCallbackQuery(
        env,
        cb.id,
        isStory ? "تمت إضافة القصة المصورة" : "تمت إضافة اللعبة التفاعلية"
      );

      const footer = buildActionFooterMarkup(appOrigin, "?tab=library", {
        text: "المكتبة والمتجر",
        callbackData: "menu:store",
      });
      if (messageId) {
        await editMessageText(
          env,
          chatId,
          messageId,
          isStory
            ? `<b>تمت إضافة «${escapeHtml(added.title)}»</b> (تصنيف: <b>${escapeHtml(chosenCategory)}</b>) إلى قسم القراءة والحكايات.`
            : `<b>تمت إضافة اللعبة التفاعلية «${escapeHtml(added.title)}»</b> (تصنيف: <b>${escapeHtml(chosenCategory)}</b>) إلى ركن الألعاب لأطفالك.`,
          { ...(footer ? { reply_markup: footer } : {}) }
        );
      }
      return;
    }

    await answerCallbackQuery(env, cb.id);
  } catch (err) {
    const arMsg =
      err instanceof FamilyServiceError
        ? err.message
        : "تعذر إتمام الإجراء، يرجى المحاولة من جديد.";
    await answerCallbackQuery(env, cb.id, arMsg, true);
  }
}

/* -------------------- Public Exports -------------------- */

/**
 * Instant Task Confirmation Push:
 * Called whenever a kid device syncs a `task_done` event. Sends a warm Arabic notification
 * to every parent in `family_parents` with 1-tap confirmation & encouragement buttons.
 */
export async function notifyParentsOfTaskDone(
  env: Env,
  notifications: ParentTaskNotification[],
  appOrigin = ""
): Promise<number> {
  if (!Array.isArray(notifications) || notifications.length === 0) {
    return 0;
  }
  let sentCount = 0;

  interface GroupedChildBatch {
    familyId: string;
    childId: string;
    childName: string;
    parentIds: Set<number>;
    tasks: Array<{ taskId: string; taskTitle: string }>;
    seenTaskIds: Set<string>;
  }

  const batches = new Map<string, GroupedChildBatch>();
  for (const item of notifications) {
    const key = `${item.familyId}::${item.childId}`;
    let group = batches.get(key);
    if (!group) {
      group = {
        familyId: item.familyId,
        childId: item.childId,
        childName: item.childName,
        parentIds: new Set<number>(),
        tasks: [],
        seenTaskIds: new Set<string>(),
      };
      batches.set(key, group);
    }
    if (Array.isArray(item.parentTelegramIds)) {
      for (const pid of item.parentTelegramIds) {
        if (Number.isFinite(pid) && pid > 0) {
          group.parentIds.add(pid);
        }
      }
    }
    if (!group.seenTaskIds.has(item.taskId)) {
      group.seenTaskIds.add(item.taskId);
      group.tasks.push({ taskId: item.taskId, taskTitle: item.taskTitle });
    }
  }

  for (const group of batches.values()) {
    if (group.parentIds.size === 0 && group.familyId) {
      const rows = await env.DB.prepare(
        "SELECT telegram_user_id FROM family_parents WHERE family_id = ?1"
      )
        .bind(group.familyId)
        .all<{ telegram_user_id: number }>();
      for (const r of rows.results || []) {
        if (Number.isFinite(r.telegram_user_id) && r.telegram_user_id > 0) {
          group.parentIds.add(r.telegram_user_id);
        }
      }
    }

    const text =
      group.tasks.length === 1
        ? `خبر مفرح · أنجز «<b>${escapeHtml(group.childName)}</b>» مهمة: «<b>${escapeHtml(group.tasks[0].taskTitle)}</b>»`
        : `خبر مفرح · أنجز «<b>${escapeHtml(group.childName)}</b>» ${toArabicDigits(group.tasks.length)} مهام اليوم (أكّد كل مهمة لإضاءة نبتته):\n` +
          group.tasks.map((t) => `• ${escapeHtml(t.taskTitle)}`).join("\n");

    const inlineRows: TelegramInlineKeyboardButton[][] = group.tasks
      .slice(0, 6)
      .map((t) => [
        {
          text: `تأكيد · ${truncateText(t.taskTitle, 26)}`,
          callback_data: fitCallbackData(`cf:${group.childId}:${t.taskId}`),
          style: "success",
        },
      ]);

    inlineRows.push([
      {
        text: "رسالة تشجيع",
        callback_data: fitCallbackData(`enc:${group.childId}`),
      },
      {
        text: "حالة البستان",
        callback_data: fitCallbackData(`garden:${group.childId}`),
      },
    ]);

    const portalBtn = safeWebAppButton(
      "بوابة ولي الأمر",
      appOrigin,
      `/parent/?tab=today&child=${group.childId}`,
      "primary"
    );
    if (portalBtn) {
      inlineRows.push([portalBtn]);
    }

    for (const parentTgId of group.parentIds) {
      const res = await sendMessage(env, parentTgId, text, {
        reply_markup: { inline_keyboard: inlineRows },
      });
      if (res.ok) sentCount += 1;
    }
  }

  return sentCount;
}

async function handleWidgetQuery(
  env: Env,
  wq: TelegramWidgetQuery
): Promise<void> {
  const from = wq.from;
  const chatId = wq.chat?.id ?? from?.id;
  if (!from || !chatId) {
    await answerWidgetQuery(env, {
      widget_query_id: wq.id,
      data: JSON.stringify({ ok: false }),
    });
    return;
  }

  try {
    const familyInfo = await ensureFamilyForParent(env.DB, env, {
      id: from.id,
      first_name: from.first_name ?? "ولي الأمر",
    });
    const familyId = familyInfo.familyId;
    const currentMember = await getCurrentFamilyMember(env.DB, familyId, from.id);
    let children = await listFamilyChildren(env.DB, familyId);

    if (
      wq.data === "hadaiq:quiet_toggle" &&
      memberHasPermission(currentMember, ["OWNER", "FULL"]) &&
      children.length > 0
    ) {
      const anyQuiet = children.some((ch) => Boolean(ch.rules.quiet_mode));
      const nextQuiet = !anyQuiet;
      for (const child of children) {
        await updateChildProfile(env.DB, familyId, child.id, {
          rules: {
            quota_min: child.rules.quota_min,
            windows: child.rules.windows,
            quiet_mode: nextQuiet,
          },
        });
      }
      children = await listFamilyChildren(env.DB, familyId);
    }

    const nextState = buildHadaiqWidgetState(familyInfo.familyTitle, children);
    const payload = JSON.stringify(nextState);

    if (wq.chat?.id && wq.message_id) {
      await editMessageWidgetData(env, {
        chat_id: wq.chat.id,
        message_id: wq.message_id,
        chat_data: payload,
      }).catch(() => undefined);
    } else if (wq.inline_message_id) {
      await editMessageWidgetData(env, {
        inline_message_id: wq.inline_message_id,
        chat_data: payload,
      }).catch(() => undefined);
    }

    await answerWidgetQuery(env, {
      widget_query_id: wq.id,
      data: payload,
    });
  } catch (err) {
    console.error("[hadaiq:widget_query] error:", err);
    await answerWidgetQuery(env, {
      widget_query_id: wq.id,
      data: JSON.stringify({ ok: false }),
    }).catch(() => undefined);
  }
}

/**
 * Processes a parsed Telegram Update with idempotent D1 `processed_webhooks` deduplication.
 */
export async function handleTelegramUpdate(
  env: Env,
  update: TelegramUpdate,
  appOrigin: string
): Promise<{ ok: true; duplicate?: boolean }> {
  if (!update || typeof update.update_id !== "number") {
    return { ok: true };
  }

  const dedupKey = `tg_update:${update.update_id}`;
  const insertRes = await env.DB.prepare(
    `INSERT OR IGNORE INTO processed_webhooks (dedup_key, processed_at)
     VALUES (?1, ?2)`
  )
    .bind(dedupKey, nowIso())
    .run();

  if ((insertRes.meta?.changes ?? 1) === 0) {
    return { ok: true, duplicate: true };
  }

  if (update.callback_query) {
    await handleCallbackQuery(env, update.callback_query, appOrigin);
    return { ok: true };
  }

  if (update.widget_query) {
    await handleWidgetQuery(env, update.widget_query);
    return { ok: true };
  }

  const msg = update.message || update.edited_message;
  if (msg) {
    await handleIncomingMessage(env, msg, appOrigin);
  }

  return { ok: true };
}

/**
 * Full HTTP Request webhook handler verifying `X-Telegram-Bot-Api-Secret-Token`
 * with constant-time digest comparison before dispatching `handleTelegramUpdate`.
 */
export async function handleTelegramWebhook(
  request: Request,
  env: Env,
  appOrigin?: string
): Promise<Response> {
  const expectedSecret = (env.TELEGRAM_WEBHOOK_SECRET || "").trim();
  if (expectedSecret) {
    const providedSecret =
      request.headers.get("X-Telegram-Bot-Api-Secret-Token") || "";
    const [expectedHash, providedHash] = await Promise.all([
      sha256Hex(expectedSecret),
      sha256Hex(providedSecret),
    ]);
    if (!providedSecret || !timingSafeEqualHex(expectedHash, providedHash)) {
      return Response.json(
        { ok: false, error: "unauthorized_webhook" },
        { status: 401 }
      );
    }
  }

  let update: TelegramUpdate;
  try {
    update = (await request.json()) as TelegramUpdate;
  } catch {
    return Response.json(
      { ok: false, error: "invalid_json" },
      { status: 400 }
    );
  }

  const resolvedOrigin = appOrigin || new URL(request.url).origin;
  const result = await handleTelegramUpdate(env, update, resolvedOrigin);
  return Response.json(result);
}
