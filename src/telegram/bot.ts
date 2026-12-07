import {
  escapeHtml,
  normalizeDigits,
  nowIso,
  randomId,
  sha256Hex,
  timingSafeEqualHex,
} from "../core/crypto";
import {
  FamilyServiceError,
  addFamilyMediaItem,
  confirmChildTaskToday,
  createChildProfile,
  ensureFamilyForParent,
  linkKidDeviceByCode,
  listFamilyChannels,
  listFamilyChildren,
  listStoreAndFamilyLibraryForChild,
  setChildItemPermission,
  updateChildProfile,
  type FamilyChildProfile,
  type ParentTaskNotification,
} from "../core/family-service";
import {
  parseGoogleDriveIdFromInput,
  syncFamilyDriveFolder,
  type FamilyDriveFolderRole,
} from "../drive/connector";
import type { ChildPlaces, Env, PlaceKey } from "../types";
import {
  answerCallbackQuery,
  editMessageText,
  sendMessage,
  type TelegramCallbackQuery,
  type TelegramInlineKeyboardButton,
  type TelegramInlineKeyboardMarkup,
  type TelegramMessage,
  type TelegramUpdate,
  type TelegramUser,
} from "./api";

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
const GOOGLE_DRIVE_HINT_RE = /(?:drive|docs)\.google\.com\/\S+/i;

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
  "1": "بارك الله فيك يا بطل، فخورون بإنجازك الجميل اليوم! 🌟",
  "2": "أحسنت العمل يا حبيبي، نبتتك تزداد تألقاً وجمالاً! 🌱",
  "3": "شكراً لاهتمامك ومثابرتك الطيبة اليوم 💚",
};

const PLACE_BUTTON_LABELS: Record<
  Exclude<PlaceKey, "channels">,
  { emoji: string; label: string }
> = {
  watch: { emoji: "🎬", label: "المقاطع" },
  stories: { emoji: "📖", label: "القصص" },
  games: { emoji: "🎮", label: "الألعاب" },
  seeds: { emoji: "🌱", label: "المهام" },
};

const ARABIC_DIGITS = ["٠", "١", "٢", "٣", "٤", "٥", "٦", "٧", "٨", "٩"];
function toArabicDigits(input: number | string): string {
  return String(input).replace(/[0-9]/g, (d) => ARABIC_DIGITS[Number(d)]);
}

function cleanOriginUrl(appOrigin: string): string {
  return (appOrigin || "").trim().replace(/\/+$/, "");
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
      hintAr: "💡 يبدو من الوصف أنها <b>شعار لقناة مقاطع</b>.",
    };
  }
  if (/غلاف/.test(s)) {
    return {
      role: "STORY_COVER",
      hintAr: "💡 يبدو من الوصف أنها <b>غلاف لقصة مصورة</b>.",
    };
  }
  if (/قصة|قصه|صفحة|صفحه|حكاية|حكايه/.test(s)) {
    return {
      role: "STORY_PAGE",
      hintAr: "💡 يبدو من الوصف أنها <b>صفحة أو قصة مصورة</b>.",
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

/* -------------------- Keyboards & Views Builders -------------------- */

function buildWelcomeHomeMarkup(appOrigin: string): TelegramInlineKeyboardMarkup {
  const origin = cleanOriginUrl(appOrigin);
  const rows: TelegramInlineKeyboardButton[][] = [];

  if (origin) {
    rows.push([
      {
        text: "🛡 فتح لوحة تحكم ولي الأمر ومتجر حدائق",
        web_app: { url: `${origin}/parent/` },
        style: "primary",
      },
    ]);
  }

  rows.push([
    {
      text: "📱 رابط شاشة الطفل للتثبيت على التابلت",
      callback_data: "kidlink",
    },
  ]);

  rows.push([
    { text: "🎮 متجر الألعاب والقصص", callback_data: "menu:store" },
    { text: "📁 ربط جوجل درايف (١٥ جيجا)", callback_data: "menu:drive" },
  ]);

  return { inline_keyboard: rows };
}

function buildKidsQuickControlView(
  children: FamilyChildProfile[],
  selectedChild: FamilyChildProfile,
  appOrigin: string
): { text: string; reply_markup: TelegramInlineKeyboardMarkup } {
  const origin = cleanOriginUrl(appOrigin);
  const doneCount = selectedChild.todayCompletedTasks.length;
  const confCount = selectedChild.todayConfirmedTasks.length;

  const text =
    `👨‍👩‍👧 <b>إدارة ملف «${escapeHtml(selectedChild.name)}» السريعة</b>\n\n` +
    `• الحصة اليومية للشاشة: <b>${toArabicDigits(selectedChild.rules.quota_min.day)} دقيقة</b>\n` +
    `• الأجهزة المرتبطة: <b>${toArabicDigits(selectedChild.devices.length)}</b>\n` +
    `• إنجاز المهام اليوم: <b>${toArabicDigits(doneCount)}</b> (المؤكد منها: <b>${toArabicDigits(confCount)}</b>)\n\n` +
    `اضغط على أي قسم أدناه لإظهاره أو إخفائه فوراً على شاشة «${escapeHtml(selectedChild.name)}»:`;

  const rows: TelegramInlineKeyboardButton[][] = [];

  if (children.length > 1) {
    const switcherRow: TelegramInlineKeyboardButton[] = children
      .slice(0, 4)
      .map((ch) => ({
        text: ch.id === selectedChild.id ? `● ${ch.name}` : ch.name,
        callback_data: `kidv:${ch.id}`,
      }));
    rows.push(switcherRow);
  }

  const placeBtn = (key: Exclude<PlaceKey, "channels">): TelegramInlineKeyboardButton => {
    const meta = PLACE_BUTTON_LABELS[key];
    const isOn = selectedChild.places[key] !== false;
    return {
      text: `${isOn ? "✅" : "🚫"} ${meta.emoji} ${meta.label}`,
      callback_data: `tab:${selectedChild.id}:${key}`,
    };
  };

  rows.push([placeBtn("watch"), placeBtn("stories")]);
  rows.push([placeBtn("games"), placeBtn("seeds")]);

  rows.push([
    { text: "➕ إضافة ملف طفل جديد", callback_data: "addchild" },
    { text: "💌 إرسال تشجيع", callback_data: `enc:${selectedChild.id}` },
  ]);

  if (origin) {
    rows.push([
      {
        text: "🛡 فتح بوابة ولي الأمر الكاملة",
        web_app: { url: `${origin}/parent/` },
        style: "primary",
      },
    ]);
  }

  return { text, reply_markup: { inline_keyboard: rows } };
}

async function buildStoreQuickControlView(
  db: D1Database,
  familyId: string,
  children: FamilyChildProfile[],
  selectedChild: FamilyChildProfile,
  appOrigin: string
): Promise<{ text: string; reply_markup: TelegramInlineKeyboardMarkup }> {
  const origin = cleanOriginUrl(appOrigin);
  const lib = await listStoreAndFamilyLibraryForChild(
    db,
    familyId,
    selectedChild.id
  );
  const enabledCount = lib.storeItems.filter((i) => i.enabled).length;

  const text =
    `🏪 <b>متجر ومكتبة حدائق المشترك · لملف «${escapeHtml(selectedChild.name)}»</b>\n\n` +
    `المتاح حالياً لطفلك: <b>${toArabicDigits(enabledCount)}</b> من أصل <b>${toArabicDigits(lib.storeItems.length)}</b> من القصص المشكولة والألعاب والقنوات المنتقاة.\n` +
    `اضغط على أي عنوان لتثبيته أو إخفائه فوراً:`;

  const rows: TelegramInlineKeyboardButton[][] = [];

  if (children.length > 1) {
    rows.push(
      children.slice(0, 4).map((ch) => ({
        text: ch.id === selectedChild.id ? `● ${ch.name}` : ch.name,
        callback_data: `stv:${ch.id}`,
      }))
    );
  }

  for (const item of lib.storeItems.slice(0, 8)) {
    const kindIcon =
      item.itemKind === "GAME"
        ? "🎮"
        : item.itemKind === "STORY"
        ? "📖"
        : "🎬";
    rows.push([
      {
        text: `${item.enabled ? "✅ متاح" : "➕ تثبيت"} · ${kindIcon} ${item.title}`,
        callback_data: `st:${selectedChild.id}:${item.id}`,
      },
    ]);
  }

  if (origin) {
    rows.push([
      {
        text: "🏪 تصفح المتجر المصور الكامل",
        web_app: { url: `${origin}/parent/?tab=store` },
        style: "primary",
      },
    ]);
  }

  return { text, reply_markup: { inline_keyboard: rows } };
}

function buildKidInstallGuideMessage(appOrigin: string): {
  text: string;
  reply_markup: TelegramInlineKeyboardMarkup;
} {
  const origin = cleanOriginUrl(appOrigin);
  const kidUrl = origin ? `${origin}/kid/` : "/kid/";

  const text =
    `📱 <b>تثبيت شاشة الطفل على التابلت أو الهاتف</b>\n\n` +
    `١. افتح الرابط التالي في متصفح جهاز طفلك:\n` +
    `<code>${escapeHtml(kidUrl)}</code>\n\n` +
    `٢. اختر من قائمة المتصفح <b>«إضافة إلى الشاشة الرئيسية»</b> لتعمل الشاشة بملء الجهاز وحتى بدون اتصال بالإنترنت.\n` +
    `٣. سيظهر لك على شاشة الطفل <b>رمز ربط مكوّن من ٦ أرقام</b> — أرسل الأرقام الستة هنا مباشرة في المحادثة ليرتبط الجهاز فوراً!`;

  const rows: TelegramInlineKeyboardButton[][] = [];
  if (origin) {
    rows.push([
      {
        text: "🌐 فتح ومعاينة شاشة الطفل",
        url: kidUrl,
      },
    ]);
    rows.push([
      {
        text: "🛡 فتح بوابة ولي الأمر (رمز المسح الضوئي)",
        web_app: { url: `${origin}/parent/` },
        style: "primary",
      },
    ]);
  }
  return { text, reply_markup: { inline_keyboard: rows } };
}

function buildDriveGuideMessage(appOrigin: string): {
  text: string;
  reply_markup: TelegramInlineKeyboardMarkup;
} {
  const origin = cleanOriginUrl(appOrigin);
  const text =
    `📁 <b>ربط جوجل درايف المجاني (١٥ جيجابايت لعائلتك)</b>\n\n` +
    `يمكنك استخدام مساحتك المجانية في جوجل درايف لمكتبة مقاطع وقصص وألعاب أطفالك في ٣ خطوات بسيطة:\n` +
    `١. أنشئ مجلداً في جوجل درايف باسم <b>«حديقة البيت»</b> واجعل مشاركته: <b>«أي شخص لديه الرابط · مشاهد»</b>.\n` +
    `٢. ضع داخله مقاطع الفيديو أو قصص PDF أو مجلدات القنوات.\n` +
    `٣. <b>انسخ رابط المجلد وأرسله هنا مباشرة في المحادثة</b> وسيتعرف عليه البوت تلقائياً ويربطه بحديقة أطفالك!`;

  const rows: TelegramInlineKeyboardButton[][] = [];
  if (origin) {
    rows.push([
      {
        text: "📁 فتح قسم مكتبتي وجوجل درايف",
        web_app: { url: `${origin}/parent/?tab=drive` },
        style: "primary",
      },
    ]);
  }
  return { text, reply_markup: { inline_keyboard: rows } };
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
  const familyInfo = await ensureFamilyForParent(env.DB, env, {
    id: tgUser.id,
    first_name: tgUser.first_name || "ولي الأمر",
  });
  const familyId = familyInfo.familyId;

  const rawText = (msg.text || "").trim();
  const caption = (msg.caption || "").trim();

  // 1. Slash Commands (/start, /kids, /store, /drive, /pair, /help)
  if (rawText.startsWith("/")) {
    const [rawCmd, ...argParts] = rawText.split(/\s+/);
    const cmd = rawCmd.toLowerCase().split("@")[0];
    const cmdArg = argParts.join(" ").trim();

    if (cmd === "/start") {
      // Support `/start pair_123456` deep-link if passed
      const normalizedArg = normalizeDigits(cmdArg);
      const pairArgMatch = normalizedArg.match(/^(?:pair[_-]?)?(\d{6})$/);
      if (pairArgMatch) {
        await handleSixDigitPairingCode(env, chatId, familyId, pairArgMatch[1]);
        return;
      }

      const children = await listFamilyChildren(env.DB, familyId);
      const firstChildName = children[0]?.name || "طفلك";
      const welcomeText =
        `🌱 <b>أهلاً بك في «حدائق · قنوات البيت الآمنة»</b>\n\n` +
        `${familyInfo.isNew ? "تم تجهيز" : "مرحباً بعودتك إلى"} <b>${escapeHtml(familyInfo.familyTitle)}</b> المعزولة بالكامل لعائلتك:\n` +
        `• <b>مجانية للأبد (٠ ريال/دولار)</b> وبلا أي إعلانات أو خوارزميات عشوائية.\n` +
        `• <b>تعمل دون إنترنت</b> على تابلت الطفل للقصص والألعاب والمهام اليومية.\n` +
        `• <b>تصنيف ذكي في المحادثة:</b> أرسل هنا أي مقطع فيديو، قصة PDF، صورة، رابط جوجل درايف، أو رمز ربط من ٦ أرقام وسيتولى البوت الباقي!\n\n` +
        `ملف الطفل الجاهز الآن: <b>«${escapeHtml(firstChildName)}»</b> — اختر ما تود البدء به:`;

      await sendMessage(env, chatId, welcomeText, {
        reply_markup: buildWelcomeHomeMarkup(appOrigin),
      });
      return;
    }

    if (cmd === "/kids") {
      const children = await listFamilyChildren(env.DB, familyId);
      const active =
        children[0] ||
        (await createChildProfile(env.DB, familyId, { name: "الطفل ١" }));
      const all = children.length ? children : [active];
      const view = buildKidsQuickControlView(all, active, appOrigin);
      await sendMessage(env, chatId, view.text, {
        reply_markup: view.reply_markup,
      });
      return;
    }

    if (cmd === "/store") {
      const children = await listFamilyChildren(env.DB, familyId);
      const active =
        children[0] ||
        (await createChildProfile(env.DB, familyId, { name: "الطفل ١" }));
      const all = children.length ? children : [active];
      const view = await buildStoreQuickControlView(
        env.DB,
        familyId,
        all,
        active,
        appOrigin
      );
      await sendMessage(env, chatId, view.text, {
        reply_markup: view.reply_markup,
      });
      return;
    }

    if (cmd === "/drive") {
      if (cmdArg && GOOGLE_DRIVE_HINT_RE.test(cmdArg)) {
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
      if (cmdArg && PAIRING_CODE_LINE_RE.test(cmdArg)) {
        const digits = normalizeDigits(cmdArg).replace(/\s+/g, "");
        if (/^\d{6}$/.test(digits)) {
          await handleSixDigitPairingCode(env, chatId, familyId, digits);
          return;
        }
      }
      await sendMessage(
        env,
        chatId,
        `🔗 <b>ربط جهاز الطفل في ثوانٍ</b>\n\n` +
          `افتح شاشة الطفل على التابلت، ثم <b>أرسل الرمز المكوّن من ٦ أرقام هنا مباشرة في المحادثة</b> (مثال: <code>٤٨٢٩١٠</code>) دون الحاجة لأي أمر إضافي.`,
        {
          reply_markup: {
            inline_keyboard: [
              [
                {
                  text: "📱 عرض رابط تثبيت شاشة الطفل",
                  callback_data: "kidlink",
                },
              ],
            ],
          },
        }
      );
      return;
    }

    // /help or any unknown command
    await sendMessage(
      env,
      chatId,
      `💡 <b>دليل الاستخدام السريع في «حدائق»</b>\n\n` +
        `لا تحتاج لحفظ أوامر معقدة — فقط أرسل للبوت مباشرةً أيّاً مما يلي:\n` +
        `• 🔢 <b>رمز من ٦ أرقام:</b> لربط تابلت أو هاتف طفلك فوراً.\n` +
        `• 📁 <b>رابط جوجل درايف:</b> لربط مجلد مقاطع أو قصص أو ألعاب (١٥ جيجا مجانية).\n` +
        `• 🎬 <b>مقطع فيديو:</b> ليضعه البوت في القناة التي تختارها لأطفالك.\n` +
        `• 📖 <b>ملف PDF:</b> ليتعرف عليه كقصة مصورة ويضيفه لمكتبة القصص.\n` +
        `• 🎮 <b>ملف لعبة خفيفة:</b> ليضيفه لقسم الألعاب التفاعلية.\n` +
        `• 🖼 <b>صورة:</b> لجعلها شعار قناة، أو قصة مصورة، أو بطاقة تشجيع لشاشة طفلك!\n\n` +
        `الأوامر المتاحة: /start · /kids · /store · /drive · /pair`,
      { reply_markup: buildWelcomeHomeMarkup(appOrigin) }
    );
    return;
  }

  // 2. Triage Case 1: 6-Digit Pairing Code (^\s*[0-9٠-٩۰-۹\s]{6,9}\s*$)
  if (rawText && PAIRING_CODE_LINE_RE.test(rawText)) {
    const code6 = normalizeDigits(rawText).replace(/\s+/g, "");
    if (/^\d{6}$/.test(code6)) {
      await handleSixDigitPairingCode(env, chatId, familyId, code6);
      return;
    }
  }

  // 3. Triage Case 2: Google Drive Link (in text or caption)
  const textForLink = rawText || caption;
  const driveUrlMatch = textForLink.match(GOOGLE_DRIVE_HINT_RE);
  if (driveUrlMatch) {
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

  // Also check if parent pasted a bare Google Drive ID when no media attached
  if (rawText && !msg.video && !msg.photo && !msg.document) {
    const bareDrive = parseGoogleDriveIdFromInput(rawText);
    if (bareDrive) {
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
          text: `📺 ${ch.title}`,
          callback_data: `upv:${uploadId}:${ch.id}`,
        },
      ]);
    }
    rows.push([
      {
        text: "🌿 قناة الطبيعة والعلوم (جديدة)",
        callback_data: `upvn:${uploadId}:nat`,
      },
    ]);
    rows.push([
      {
        text: "📚 قناة الحكايات (جديدة)",
        callback_data: `upvn:${uploadId}:tal`,
      },
    ]);

    const sizeNotice =
      byteSize > 20 * 1024 * 1024
        ? `\n\n⚠️ <i>ملاحظة: حجم المقطع يتجاوز ٢٠ ميجابايت، لذا يُنصح برفع المقاطع الطويلة في مجلد جوجل درايف المجاني (١٥ جيجا) لضمان التشغيل السلس.</i>`
        : "";

    await sendMessage(
      env,
      chatId,
      `🎬 وصل المقطع «<b>${escapeHtml(title)}</b>» — في أي قناة تريد وضعه لأطفالك؟${sizeNotice}`,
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
    const doc = msg.document!;
    const detectedKind: PendingDetectedKind = isPdfDoc
      ? "PDF_STORY"
      : "HTML_GAME";
    const fallbackTitle = isPdfDoc ? "قصة مصورة جميلة" : "لعبة تفاعلية نافعة";
    const title = extractCleanMediaTitle(caption, doc.file_name, fallbackTitle);
    const category = inferArabicCategory(`${caption} ${doc.file_name || ""}`);

    const uploadId = await createPendingBotUpload(env.DB, {
      familyId,
      telegramUserId: tgUser.id,
      chatId,
      detectedKind,
      suggestedRole: detectedKind,
      suggestedCategory: category,
      suggestedTitle: title,
      telegramFileId: doc.file_id,
      mimeType:
        doc.mime_type || (isPdfDoc ? "application/pdf" : "text/html"),
      fileName: doc.file_name ?? null,
      byteSize: doc.file_size || 0,
    });

    if (isPdfDoc) {
      await sendMessage(
        env,
        chatId,
        `📖 تعرّف البوت على ملف PDF كقصة مصورة («<b>${escapeHtml(title)}</b>» · تصنيف: <b>${escapeHtml(category)}</b>) — هل نضيفها لمكتبة القصص؟`,
        {
          reply_markup: {
            inline_keyboard: [
              [
                {
                  text: "✅ نعم، أضفها لقسم القصص المصورة",
                  callback_data: `upf:${uploadId}:add`,
                  style: "success",
                },
              ],
              [
                {
                  text: "🔄 تغيير التصنيف",
                  callback_data: `upf:${uploadId}:cat`,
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
        `🎮 تعرّف البوت على الملف كلعبة تفاعلية («<b>${escapeHtml(title)}</b>» · تصنيف: <b>${escapeHtml(category)}</b>) — هل نضيفها لمكتبة الألعاب؟`,
        {
          reply_markup: {
            inline_keyboard: [
              [
                {
                  text: "✅ نعم، أضفها لقسم الألعاب",
                  callback_data: `upf:${uploadId}:add`,
                  style: "success",
                },
              ],
              [
                {
                  text: "🔄 تغيير التصنيف",
                  callback_data: `upf:${uploadId}:cat`,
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
      `🖼 وصلت الصورة${caption ? ` («<b>${escapeHtml(title)}</b>»)` : ""} — اختر مكانها المناسب:${hintLine}`,
      {
        reply_markup: {
          inline_keyboard: [
            [
              {
                text: "🏷 شعار لقناة مقاطع",
                callback_data: `upi:${uploadId}:logo`,
                ...(imgHint.role === "CHANNEL_LOGO"
                  ? { style: "primary" as const }
                  : {}),
              },
            ],
            [
              {
                text: "📕 قصة مصورة جديدة",
                callback_data: `upi:${uploadId}:story`,
                ...(imgHint.role === "STORY_COVER" ||
                imgHint.role === "STORY_PAGE"
                  ? { style: "primary" as const }
                  : {}),
              },
            ],
            [
              {
                text: "💌 بطاقة تشجيع تصل لشاشة طفلي",
                callback_data: `upi:${uploadId}:enc`,
              },
            ],
          ],
        },
      }
    );
    return;
  }

  // Fallback friendly guidance for plain text messages
  await sendMessage(
    env,
    chatId,
    `🌿 <b>أهلاً بك في «حدائق»</b>\n\n` +
      `يمكنك إرسال <b>رمز الربط المكوّن من ٦ أرقام</b> الظاهر على جهاز طفلك، أو إرسال أي <b>مقطع فيديو، قصة PDF، صورة، أو رابط جوجل درايف</b> لترتيبه في حديقة أطفالك فوراً.`,
    { reply_markup: buildWelcomeHomeMarkup(appOrigin) }
  );
}

async function handleSixDigitPairingCode(
  env: Env,
  chatId: number,
  familyId: string,
  code6: string
): Promise<void> {
  let children = await listFamilyChildren(env.DB, familyId);
  if (children.length === 0) {
    const starter = await createChildProfile(env.DB, familyId, {
      name: "الطفل ١",
    });
    children = [starter];
  }

  if (children.length === 1) {
    const onlyChild = children[0];
    await sendMessage(
      env,
      chatId,
      `🔗 تم استلام رمز الربط <code>${escapeHtml(toArabicDigits(code6))}</code>\n\n` +
        `هل تريد ربط هذا الجهاز بملف <b>«${escapeHtml(onlyChild.name)}»</b> أم إنشاء ملف لطفل جديد؟`,
      {
        reply_markup: {
          inline_keyboard: [
            [
              {
                text: `🔗 ربط بجهاز «${onlyChild.name}»`,
                callback_data: `pair:${code6}:${onlyChild.id}`,
                style: "primary",
              },
              {
                text: "➕ طفل جديد",
                callback_data: `pairnew:${code6}`,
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
      text: `🔗 ربط بجهاز «${child.name}»`,
      callback_data: `pair:${code6}:${child.id}`,
    },
  ]);
  rows.push([
    {
      text: "➕ إنشاء ملف طفل جديد وربطه",
      callback_data: `pairnew:${code6}`,
    },
  ]);

  await sendMessage(
    env,
    chatId,
    `🔗 تم استلام رمز الربط <code>${escapeHtml(toArabicDigits(code6))}</code> — اختر الطفل الذي يستخدم هذا الجهاز:`,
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
      `⚠️ تعذر قراءة معرّف جوجل درايف من الرابط المرسل. يرجى التأكد من نسخ رابط المجلد أو الملف كاملاً من جوجل درايف.`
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
    `📁 تم التعرف على رابط جوجل درايف — أين نربطه في حديقة أطفالك؟`,
    {
      reply_markup: {
        inline_keyboard: [
          [
            {
              text: "🎬 مجلد مقاطع وقنوات",
              callback_data: `upd:${uploadId}:VIDEOS`,
            },
            {
              text: "📖 مجلد قصص مصورة",
              callback_data: `upd:${uploadId}:STORIES`,
            },
          ],
          [
            {
              text: "🎮 مجلد ألعاب",
              callback_data: `upd:${uploadId}:GAMES`,
            },
            {
              text: "🌳 المجلد الرئيسي الشامل",
              callback_data: `upd:${uploadId}:ROOT`,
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

  const familyInfo = await ensureFamilyForParent(env.DB, env, {
    id: cb.from.id,
    first_name: cb.from.first_name || "ولي الأمر",
  });
  const familyId = familyInfo.familyId;

  try {
    // 1. Kid Install Link
    if (data === "kidlink") {
      await answerCallbackQuery(env, cb.id, "رابط تثبيت شاشة الطفل");
      const guide = buildKidInstallGuideMessage(appOrigin);
      await sendMessage(env, chatId, guide.text, {
        reply_markup: guide.reply_markup,
      });
      return;
    }

    // 2. Quick Menu Navigation (`menu:store`, `menu:drive`, `menu:kids`)
    if (data.startsWith("menu:")) {
      const sub = data.slice(5);
      await answerCallbackQuery(env, cb.id);

      if (sub === "drive") {
        const guide = buildDriveGuideMessage(appOrigin);
        await sendMessage(env, chatId, guide.text, {
          reply_markup: guide.reply_markup,
        });
        return;
      }

      const children = await listFamilyChildren(env.DB, familyId);
      const active =
        children[0] ||
        (await createChildProfile(env.DB, familyId, { name: "الطفل ١" }));
      const all = children.length ? children : [active];

      if (sub === "store") {
        const view = await buildStoreQuickControlView(
          env.DB,
          familyId,
          all,
          active,
          appOrigin
        );
        await sendMessage(env, chatId, view.text, {
          reply_markup: view.reply_markup,
        });
        return;
      }

      const view = buildKidsQuickControlView(all, active, appOrigin);
      await sendMessage(env, chatId, view.text, {
        reply_markup: view.reply_markup,
      });
      return;
    }

    // 3. Add New Child Quick Action
    if (data === "addchild") {
      const existing = await listFamilyChildren(env.DB, familyId);
      const nextNum = toArabicDigits(existing.length + 1);
      const created = await createChildProfile(env.DB, familyId, {
        name: `الطفل ${nextNum}`,
      });
      await answerCallbackQuery(env, cb.id, `تم إنشاء ملف «${created.name}»`);
      const all = await listFamilyChildren(env.DB, familyId);
      const view = buildKidsQuickControlView(all, created, appOrigin);
      if (messageId) {
        await editMessageText(env, chatId, messageId, view.text, {
          reply_markup: view.reply_markup,
        });
      } else {
        await sendMessage(env, chatId, view.text, {
          reply_markup: view.reply_markup,
        });
      }
      return;
    }

    // 4. Child Switcher in `/kids` (`kidv:<childId>`) & Tab Toggle (`tab:<childId>:<placeKey>`)
    if (data.startsWith("kidv:") || data.startsWith("tab:")) {
      const parts = data.split(":");
      const childId = parts[1];
      let children = await listFamilyChildren(env.DB, familyId);
      let target = children.find((c) => c.id === childId) || children[0];
      if (!target) {
        await answerCallbackQuery(env, cb.id, "لم يتم العثور على ملف الطفل");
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
          const meta = PLACE_BUTTON_LABELS[placeKey];
          await answerCallbackQuery(
            env,
            cb.id,
            nextVal
              ? `تم إظهار قسم ${meta.label} لـ «${target.name}»`
              : `تم إخفاء قسم ${meta.label} عن «${target.name}»`
          );
        } else {
          await answerCallbackQuery(env, cb.id);
        }
      } else {
        await answerCallbackQuery(env, cb.id);
      }

      const view = buildKidsQuickControlView(children, target, appOrigin);
      if (messageId) {
        await editMessageText(env, chatId, messageId, view.text, {
          reply_markup: view.reply_markup,
        });
      }
      return;
    }

    // 5. Child Switcher in `/store` (`stv:<childId>`) & Store Item Toggle (`st:<childId>:<itemId>`)
    if (data.startsWith("stv:") || data.startsWith("st:")) {
      const parts = data.split(":");
      const childId = parts[1];
      const children = await listFamilyChildren(env.DB, familyId);
      const target = children.find((c) => c.id === childId) || children[0];
      if (!target) {
        await answerCallbackQuery(env, cb.id, "لم يتم العثور على ملف الطفل");
        return;
      }

      if (data.startsWith("st:")) {
        const itemId = parts.slice(2).join(":");
        const currentLib = await listStoreAndFamilyLibraryForChild(
          env.DB,
          familyId,
          target.id
        );
        const found = currentLib.storeItems.find((i) => i.id === itemId);
        const nextEnabled = found ? !found.enabled : true;
        await setChildItemPermission(
          env.DB,
          familyId,
          target.id,
          "STORE",
          itemId,
          nextEnabled
        );
        await answerCallbackQuery(
          env,
          cb.id,
          nextEnabled
            ? `تمت إتاحة المحتوى على شاشة «${target.name}» ✅`
            : `تم إخفاء المحتوى عن شاشة «${target.name}»`
        );
      } else {
        await answerCallbackQuery(env, cb.id);
      }

      const view = await buildStoreQuickControlView(
        env.DB,
        familyId,
        children,
        target,
        appOrigin
      );
      if (messageId) {
        await editMessageText(env, chatId, messageId, view.text, {
          reply_markup: view.reply_markup,
        });
      }
      return;
    }

    // 6. Pairing Callbacks (`pair:<code6>:<childId>` and `pairnew:<code6>`)
    if (data.startsWith("pair:") || data.startsWith("pairnew:")) {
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
        const nextNum = toArabicDigits(existing.length + 1);
        targetChild = await createChildProfile(env.DB, familyId, {
          name: `الطفل ${nextNum}`,
        });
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
      await answerCallbackQuery(env, cb.id, "تم ربط الجهاز بنجاح! 🎉");

      const doneText =
        `✅ <b>تم ربط جهاز «${escapeHtml(targetChild.name)}» بنجاح!</b>\n\n` +
        `ستنتقل شاشة الطفل الآن تلقائياً إلى حديقته الآمنة مع القصص والألعاب والمهام اليومية.`;
      if (messageId) {
        await editMessageText(env, chatId, messageId, doneText, {
          reply_markup: buildWelcomeHomeMarkup(appOrigin),
        });
      } else {
        await sendMessage(env, chatId, doneText, {
          reply_markup: buildWelcomeHomeMarkup(appOrigin),
        });
      }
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
        `تم تأكيد المهمة وأضاءت نبتة «${child.name}»! 🌱✨`
      );

      const confirmedMsg =
        `✨ <b>تم تأكيد المهمة وإضاءة نبتة «${escapeHtml(child.name)}»!</b>\n` +
        `المهمة المؤكدة: «<b>${escapeHtml(taskTitle)}</b>» 🌱`;

      if (messageId) {
        await editMessageText(env, chatId, messageId, confirmedMsg, {
          reply_markup: {
            inline_keyboard: [
              [
                {
                  text: "💌 إرسال تشجيع دافئ لشاشة الطفل",
                  callback_data: `enc:${child.id}`,
                },
              ],
            ],
          },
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
      await sendMessage(
        env,
        chatId,
        `💌 اختر بطاقة التشجيع التي تود إظهارها الآن على شاشة «<b>${escapeHtml(child.name)}</b>»:`,
        {
          reply_markup: {
            inline_keyboard: [
              [
                {
                  text: "🌟 بارك الله فيك يا بطل، فخورون بك!",
                  callback_data: `encm:${child.id}:1`,
                },
              ],
              [
                {
                  text: "🌱 أحسنت العمل، نبتتك تزداد تألقاً!",
                  callback_data: `encm:${child.id}:2`,
                },
              ],
              [
                {
                  text: "💚 شكراً لاهتمامك ومثابرتك الطيبة اليوم",
                  callback_data: `encm:${child.id}:3`,
                },
              ],
            ],
          },
        }
      );
      return;
    }

    if (data.startsWith("encm:")) {
      const [, childId, presetKey] = data.split(":");
      const msgText =
        ENCOURAGEMENT_PRESETS[presetKey] || ENCOURAGEMENT_PRESETS["1"];
      const updated = await updateChildProfile(env.DB, familyId, childId, {
        appendMessage: msgText,
      });
      await answerCallbackQuery(env, cb.id, "وصلت بطاقة التشجيع! 💌");
      if (messageId) {
        await editMessageText(
          env,
          chatId,
          messageId,
          `💌 <b>وصلت بطاقة التشجيع إلى شاشة «${escapeHtml(updated.name)}»:</b>\n«${escapeHtml(msgText)}»`
        );
      }
      return;
    }

    // 9. Google Drive Pending Upload Placement (`upd:<uploadId>:<ROLE>`)
    if (data.startsWith("upd:")) {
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
        VIDEOS: "مجلد مقاطع وقنوات",
        STORIES: "مجلد قصص مصورة",
        GAMES: "مجلد ألعاب",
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
        await answerCallbackQuery(env, cb.id, "تمت إضافة الملف بنجاح! ✅");
        if (messageId) {
          await editMessageText(
            env,
            chatId,
            messageId,
            `✅ تمت إضافة «<b>${escapeHtml(pending.suggested_title)}</b>» من جوجل درايف إلى <b>${roleArMap[role]}</b> في حديقة أطفالك!`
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
        await answerCallbackQuery(env, cb.id, "تمت إضافة الملف بنجاح! ✅");
        if (messageId) {
          await editMessageText(
            env,
            chatId,
            messageId,
            `✅ تمت إضافة «<b>${escapeHtml(pending.suggested_title)}</b>» من جوجل درايف إلى <b>${roleArMap[role]}</b> في حديقة أطفالك!`
          );
        }
        return;
      }

      await consumePendingBotUpload(env.DB, uploadId, familyId);
      await answerCallbackQuery(env, cb.id, "تم ربط مجلد جوجل درايف! 📁");

      const detailsLine =
        syncRes.syncedItems > 0
          ? `تمت مزامنة <b>${toArabicDigits(syncRes.syncedItems)}</b> مادة داخل <b>${toArabicDigits(syncRes.syncedChannels)}</b> قنوات/أقسام.`
          : `تم حفظ ربط المجلد بنجاح في إعدادات عائلتك.`;

      if (messageId) {
        await editMessageText(
          env,
          chatId,
          messageId,
          `✅ <b>تم ربط ${roleArMap[role]} بجوجل درايف بنجاح!</b>\n${detailsLine}`
        );
      }
      return;
    }

    // 10. Video Pending Upload Placement (`upv:<uploadId>:<channelId>` or `upvn:<uploadId>:<preset>`)
    if (data.startsWith("upv:") || data.startsWith("upvn:")) {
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
      await answerCallbackQuery(env, cb.id, "تمت إضافة المقطع للقناة! 🎬");

      let channelLabel = newChannelTitle || "القناة المختارة";
      if (!isNew) {
        const chs = await listFamilyChannels(env.DB, familyId);
        const found = chs.find((c) => c.id === added.channelId);
        if (found) channelLabel = found.title;
      }

      if (messageId) {
        await editMessageText(
          env,
          chatId,
          messageId,
          `✅ <b>تمت إضافة المقطع «${escapeHtml(added.title)}»</b> إلى <b>«${escapeHtml(channelLabel)}»</b> وأصبح متاحاً لأطفالك!`
        );
      }
      return;
    }

    // 11. Image Pending Upload Placement (`upi:<uploadId>:logo|story|enc` and `upil:<uploadId>:<channelId>`)
    if (data.startsWith("upi:") || data.startsWith("upil:")) {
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
        await answerCallbackQuery(env, cb.id, "تم تحديث شعار القناة! 🏷");
        if (messageId) {
          await editMessageText(
            env,
            chatId,
            messageId,
            `✅ <b>تم اعتماد الصورة شعاراً للقناة بنجاح!</b>`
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
          await answerCallbackQuery(env, cb.id, "تم إنشاء القناة وتعيين الشعار!");
          if (messageId) {
            await editMessageText(
              env,
              chatId,
              messageId,
              `✅ <b>تم إنشاء قناة جديدة وتعيين الصورة شعاراً لها بنجاح!</b>`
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
          await answerCallbackQuery(env, cb.id, "تم تعيين شعار القناة!");
          if (messageId) {
            await editMessageText(
              env,
              chatId,
              messageId,
              `✅ <b>تم تعيين الصورة شعاراً لقناة «${escapeHtml(videoChannels[0].title)}»!</b>`
            );
          }
          return;
        }

        await answerCallbackQuery(env, cb.id);
        if (messageId) {
          await editMessageText(
            env,
            chatId,
            messageId,
            `🏷 اختر القناة التي تريد وضع هذا الشعار لها:`,
            {
              reply_markup: {
                inline_keyboard: videoChannels.slice(0, 6).map((ch) => [
                  {
                    text: `📺 ${ch.title}`,
                    callback_data: `upil:${uploadId}:${ch.id}`,
                  },
                ]),
              },
            }
          );
        }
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
        await answerCallbackQuery(env, cb.id, "تمت إضافة القصة المصورة! 📕");
        if (messageId) {
          await editMessageText(
            env,
            chatId,
            messageId,
            `✅ <b>تمت إضافة «${escapeHtml(added.title)}» إلى مكتبة القصص المصورة لأطفالك!</b>`
          );
        }
        return;
      }

      if (choice === "enc") {
        const children = await listFamilyChildren(env.DB, familyId);
        const encText =
          pending.suggested_title && pending.suggested_title !== "صورة عائلية"
            ? pending.suggested_title
            : "بطاقة محبة وتشجيع من والديك 🌟";
        for (const ch of children) {
          await updateChildProfile(env.DB, familyId, ch.id, {
            appendMessage: encText,
          });
        }
        await consumePendingBotUpload(env.DB, uploadId, familyId);
        await answerCallbackQuery(env, cb.id, "وصلت بطاقة التشجيع! 💌");
        if (messageId) {
          await editMessageText(
            env,
            chatId,
            messageId,
            `💌 <b>تم إرسال بطاقة التشجيع إلى شاشة أطفالك بنجاح:</b>\n«${escapeHtml(encText)}»`
          );
        }
        return;
      }
    }

    // 12. PDF Story & HTML/ZIP Game Confirmation & Category Change (`upf:<uploadId>:add|cat` & `upfc:<uploadId>:<catCode>`)
    if (data.startsWith("upf:") || data.startsWith("upfc:")) {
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
        if (messageId) {
          await editMessageText(
            env,
            chatId,
            messageId,
            `🔄 اختر التصنيف المناسب لـ «<b>${escapeHtml(pending.suggested_title)}</b>» لإضافته فوراً:`,
            {
              reply_markup: {
                inline_keyboard: [
                  [
                    {
                      text: "🔬 علوم",
                      callback_data: `upfc:${uploadId}:sci`,
                    },
                    {
                      text: "🌿 طبيعة",
                      callback_data: `upfc:${uploadId}:nat`,
                    },
                  ],
                  [
                    {
                      text: "🕌 آداب",
                      callback_data: `upfc:${uploadId}:eth`,
                    },
                    {
                      text: "📚 قصص",
                      callback_data: `upfc:${uploadId}:sto`,
                    },
                  ],
                ],
              },
            }
          );
        }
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
        isStory ? "تمت إضافة القصة المصورة! 📖" : "تمت إضافة اللعبة التفاعلية! 🎮"
      );

      if (messageId) {
        await editMessageText(
          env,
          chatId,
          messageId,
          isStory
            ? `✅ <b>تمت إضافة القصة المصورة «${escapeHtml(added.title)}»</b> (تصنيف: <b>${escapeHtml(chosenCategory)}</b>) إلى مكتبة القصص لأطفالك!`
            : `✅ <b>تمت إضافة اللعبة التفاعلية «${escapeHtml(added.title)}»</b> (تصنيف: <b>${escapeHtml(chosenCategory)}</b>) إلى قسم الألعاب لأطفالك!`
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
  const origin = cleanOriginUrl(appOrigin);
  let sentCount = 0;

  for (const item of notifications) {
    let parentIds = Array.isArray(item.parentTelegramIds)
      ? item.parentTelegramIds.filter((id) => Number.isFinite(id) && id > 0)
      : [];

    if (parentIds.length === 0 && item.familyId) {
      const rows = await env.DB.prepare(
        "SELECT telegram_user_id FROM family_parents WHERE family_id = ?1"
      )
        .bind(item.familyId)
        .all<{ telegram_user_id: number }>();
      parentIds = (rows.results || []).map((r) => r.telegram_user_id);
    }

    const uniqueParentIds = Array.from(new Set(parentIds));
    const text = `🌱 خبر مفرح! أنجز «<b>${escapeHtml(item.childName)}</b>» مهمة: «<b>${escapeHtml(item.taskTitle)}</b>»`;

    const inlineRows: TelegramInlineKeyboardButton[][] = [
      [
        {
          text: "✅ تأكيد المهمة وإضاءة النبتة ✨",
          callback_data: `cf:${item.childId}:${item.taskId}`,
          style: "success",
        },
      ],
      [
        {
          text: "💌 إرسال تشجيع دافئ",
          callback_data: `enc:${item.childId}`,
        },
      ],
    ];

    if (origin) {
      inlineRows.push([
        {
          text: "🛡 فتح بوابة ولي الأمر",
          web_app: { url: `${origin}/parent/?tab=tasks` },
        },
      ]);
    }

    for (const parentTgId of uniqueParentIds) {
      const res = await sendMessage(env, parentTgId, text, {
        reply_markup: { inline_keyboard: inlineRows },
      });
      if (res.ok) sentCount += 1;
    }
  }

  return sentCount;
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
