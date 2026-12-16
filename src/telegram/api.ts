import type { Env } from "../types";

export type TokenOrEnv = string | Pick<Env, "TELEGRAM_BOT_TOKEN">;

/**
 * Telegram Bot API 10.5 button styles (colored inline buttons).
 */
export type TelegramButtonStyle = "primary" | "success" | "danger";

export interface TelegramInlineKeyboardButton {
  text: string;
  url?: string;
  callback_data?: string;
  web_app?: { url: string };
  copy_text?: { text: string };
  switch_inline_query?: string;
  switch_inline_query_current_chat?: string;
  style?: TelegramButtonStyle;
  icon_custom_emoji_id?: string;
}

export interface TelegramInlineKeyboardMarkup {
  inline_keyboard: TelegramInlineKeyboardButton[][];
}

export interface TelegramUser {
  id: number;
  is_bot: boolean;
  first_name: string;
  last_name?: string;
  username?: string;
  language_code?: string;
}

export interface TelegramChat {
  id: number;
  type: "private" | "group" | "supergroup" | "channel";
  title?: string;
  username?: string;
  first_name?: string;
  last_name?: string;
}

export interface TelegramPhotoSize {
  file_id: string;
  file_unique_id: string;
  width: number;
  height: number;
  file_size?: number;
}

export interface TelegramVideo {
  file_id: string;
  file_unique_id: string;
  width: number;
  height: number;
  duration: number;
  file_name?: string;
  mime_type?: string;
  file_size?: number;
  thumbnail?: TelegramPhotoSize;
}

export interface TelegramDocument {
  file_id: string;
  file_unique_id: string;
  file_name?: string;
  mime_type?: string;
  file_size?: number;
  thumbnail?: TelegramPhotoSize;
}

export interface TelegramMessage {
  message_id: number;
  from?: TelegramUser;
  chat: TelegramChat;
  date: number;
  text?: string;
  caption?: string;
  photo?: TelegramPhotoSize[];
  video?: TelegramVideo;
  document?: TelegramDocument;
  reply_to_message?: TelegramMessage;
}

export interface TelegramCallbackQuery {
  id: string;
  from: TelegramUser;
  message?: TelegramMessage;
  inline_message_id?: string;
  chat_instance: string;
  data?: string;
}

export interface TelegramWidgetQuery {
  id: string;
  from: TelegramUser;
  chat?: TelegramChat;
  message_id?: number;
  inline_message_id?: string;
  chat_instance?: string;
  chat_type?: "private" | "group" | "supergroup" | "channel";
  widget_id?: string;
  data: string;
}

export interface TelegramUpdate {
  update_id: number;
  message?: TelegramMessage;
  edited_message?: TelegramMessage;
  callback_query?: TelegramCallbackQuery;
  widget_query?: TelegramWidgetQuery;
}

export interface SendWidgetOptions {
  width?: number;
  height?: number;
  allow_queries?: boolean;
  is_shared?: boolean;
  chat_data?: string;
  public_data?: string;
  caption?: string;
  parse_mode?: "HTML" | "MarkdownV2";
  show_caption_above_media?: boolean;
  reply_markup?: TelegramInlineKeyboardMarkup;
  disable_notification?: boolean;
  protect_content?: boolean;
  message_thread_id?: number;
}

export interface EditMessageWidgetDataParams {
  chat_id?: number | string;
  message_id?: number;
  inline_message_id?: string;
  chat_data?: string;
  public_data?: string;
}

export interface AnswerWidgetQueryParams {
  widget_query_id: string;
  data?: string;
}

export interface TelegramFile {
  file_id: string;
  file_unique_id: string;
  file_size?: number;
  file_path?: string;
}

export interface TelegramApiResponse<T = unknown> {
  ok: boolean;
  result?: T;
  error_code?: number;
  description?: string;
  parameters?: {
    retry_after?: number;
    migrate_to_chat_id?: number;
  };
}

export interface SendMessageOptions {
  parse_mode?: "HTML" | "MarkdownV2";
  reply_markup?: TelegramInlineKeyboardMarkup;
  disable_web_page_preview?: boolean;
  disable_notification?: boolean;
  protect_content?: boolean;
  reply_to_message_id?: number;
}

export interface EditMessageOptions {
  parse_mode?: "HTML" | "MarkdownV2";
  reply_markup?: TelegramInlineKeyboardMarkup;
  disable_web_page_preview?: boolean;
}

export interface TelegramDownloadedFile extends Response {
  filePath: string;
  fileSize: number;
}

export interface BotCommandSpec {
  command: string;
  description: string;
}

export const HADAIQ_ARABIC_COMMANDS: readonly BotCommandSpec[] = [
  { command: "start", description: "البداية وفتح بوابة ولي الأمر" },
  { command: "kids", description: "ملفات الأطفال والوقت والإعدادات" },
  { command: "garden", description: "حالة البستان وتأكيد مهام اليوم" },
  { command: "quiet", description: "تفعيل أو إيقاف وضع الهدوء الفوري" },
  { command: "store", description: "متجر حدائق ومكتبة العائلة" },
  { command: "drive", description: "ربط مجلد جوجل درايف المجاني" },
  { command: "pair", description: "ربط أجهزة الأطفال برمز 6 أرقام" },
  { command: "help", description: "دليل الاستخدام السريع" },
] as const;

function resolveBotToken(tokenOrEnv: TokenOrEnv): string {
  const raw = typeof tokenOrEnv === "string" ? tokenOrEnv : tokenOrEnv?.TELEGRAM_BOT_TOKEN;
  const trimmed = (raw ?? "").trim();
  if (!trimmed) {
    throw new Error("TELEGRAM_BOT_TOKEN_MISSING");
  }
  return trimmed;
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function sanitizeErrorText(message: string, token: string): string {
  if (!token) return message;
  return message.split(token).join("[REDACTED_BOT_TOKEN]");
}

/**
 * Escapes untrusted strings for safe embedding inside Telegram HTML messages.
 */
export function escapeTgHtml(input: unknown): string {
  const str = String(input ?? "");
  return str
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

/**
 * Resilient Telegram Bot API 10.5 JSON caller with automatic 429 `retry_after` sleep
 * and transient 5xx/network backoff. Never leaks bot tokens in errors.
 */
export async function tgCall<T = unknown>(
  tokenOrEnv: TokenOrEnv,
  method: string,
  payload: Record<string, unknown> = {},
  options: { maxRetries?: number } = {},
): Promise<TelegramApiResponse<T>> {
  const token = resolveBotToken(tokenOrEnv);
  const maxRetries = Math.max(0, Math.min(options.maxRetries ?? 2, 2));
  const endpoint = `https://api.telegram.org/bot${token}/${method}`;

  let attempt = 0;
  while (true) {
    try {
      const res = await fetch(endpoint, {
        method: "POST",
        headers: {
          "content-type": "application/json; charset=utf-8",
          accept: "application/json",
        },
        body: JSON.stringify(payload),
      });

      const data = (await res.json().catch(() => null)) as TelegramApiResponse<T> | null;

      if (res.status === 429 || data?.error_code === 429) {
        const retryAfterSec = Number(
          data?.parameters?.retry_after ?? res.headers.get("retry-after") ?? 1,
        );
        if (attempt < maxRetries) {
          const waitMs = Math.min(Math.max(retryAfterSec * 1000, 250), 2_500);
          attempt += 1;
          await sleep(waitMs);
          continue;
        }
      }

      if (res.status >= 500 && attempt < maxRetries) {
        const backoffMs = Math.min(350 * Math.pow(2, attempt), 1_500);
        attempt += 1;
        await sleep(backoffMs);
        continue;
      }

      if (data && typeof data.ok === "boolean") {
        return data;
      }

      return {
        ok: false,
        error_code: res.status || 500,
        description: `TELEGRAM_HTTP_${res.status}`,
      };
    } catch (err) {
      if (attempt < maxRetries) {
        const backoffMs = Math.min(300 * Math.pow(2, attempt), 1_200);
        attempt += 1;
        await sleep(backoffMs);
        continue;
      }
      const msg = err instanceof Error ? err.message : String(err);
      return {
        ok: false,
        error_code: 599,
        description: sanitizeErrorText(msg, token),
      };
    }
  }
}

export async function sendMessage(
  tokenOrEnv: TokenOrEnv,
  chatId: number | string,
  text: string,
  options?: SendMessageOptions,
): Promise<TelegramApiResponse<TelegramMessage>>;
export async function sendMessage(
  tokenOrEnv: TokenOrEnv,
  params: { chat_id: number | string; text: string } & SendMessageOptions,
): Promise<TelegramApiResponse<TelegramMessage>>;
export async function sendMessage(
  tokenOrEnv: TokenOrEnv,
  chatIdOrParams:
    | number
    | string
    | ({ chat_id: number | string; text: string } & SendMessageOptions),
  maybeText?: string,
  maybeOptions?: SendMessageOptions,
): Promise<TelegramApiResponse<TelegramMessage>> {
  const isObjectCall = typeof chatIdOrParams === "object" && chatIdOrParams !== null;
  const chat_id = isObjectCall ? chatIdOrParams.chat_id : chatIdOrParams;
  const text = isObjectCall ? chatIdOrParams.text : (maybeText ?? "");
  const opts: SendMessageOptions = isObjectCall ? chatIdOrParams : (maybeOptions ?? {});

  const disablePreview = opts.disable_web_page_preview ?? true;
  const payload: Record<string, unknown> = {
    chat_id,
    text,
    parse_mode: opts.parse_mode ?? "HTML",
    link_preview_options: { is_disabled: disablePreview },
  };

  if (opts.reply_markup) payload.reply_markup = opts.reply_markup;
  if (opts.disable_notification !== undefined) {
    payload.disable_notification = opts.disable_notification;
  }
  if (opts.protect_content !== undefined) {
    payload.protect_content = opts.protect_content;
  }
  if (opts.reply_to_message_id !== undefined) {
    payload.reply_parameters = {
      message_id: opts.reply_to_message_id,
      allow_sending_without_reply: true,
    };
  }

  return tgCall<TelegramMessage>(tokenOrEnv, "sendMessage", payload);
}

export async function editMessageText(
  tokenOrEnv: TokenOrEnv,
  chatId: number | string,
  messageId: number,
  text: string,
  options?: EditMessageOptions,
): Promise<TelegramApiResponse<TelegramMessage | boolean>>;
export async function editMessageText(
  tokenOrEnv: TokenOrEnv,
  params: { chat_id: number | string; message_id: number; text: string } & EditMessageOptions,
): Promise<TelegramApiResponse<TelegramMessage | boolean>>;
export async function editMessageText(
  tokenOrEnv: TokenOrEnv,
  chatIdOrParams:
    | number
    | string
    | ({ chat_id: number | string; message_id: number; text: string } & EditMessageOptions),
  maybeMessageId?: number,
  maybeText?: string,
  maybeOptions?: EditMessageOptions,
): Promise<TelegramApiResponse<TelegramMessage | boolean>> {
  const isObjectCall = typeof chatIdOrParams === "object" && chatIdOrParams !== null;
  const chat_id = isObjectCall ? chatIdOrParams.chat_id : chatIdOrParams;
  const message_id = isObjectCall ? chatIdOrParams.message_id : (maybeMessageId ?? 0);
  const text = isObjectCall ? chatIdOrParams.text : (maybeText ?? "");
  const opts: EditMessageOptions = isObjectCall ? chatIdOrParams : (maybeOptions ?? {});

  const disablePreview = opts.disable_web_page_preview ?? true;
  const payload: Record<string, unknown> = {
    chat_id,
    message_id,
    text,
    parse_mode: opts.parse_mode ?? "HTML",
    link_preview_options: { is_disabled: disablePreview },
  };
  if (opts.reply_markup) payload.reply_markup = opts.reply_markup;

  const res = await tgCall<TelegramMessage | boolean>(tokenOrEnv, "editMessageText", payload);
  if (!res.ok && res.description?.toLowerCase().includes("message is not modified")) {
    return { ok: true, result: true };
  }
  return res;
}

export async function answerCallbackQuery(
  tokenOrEnv: TokenOrEnv,
  callbackQueryId: string,
  text?: string,
  showAlert?: boolean,
): Promise<TelegramApiResponse<boolean>>;
export async function answerCallbackQuery(
  tokenOrEnv: TokenOrEnv,
  params: {
    callback_query_id: string;
    text?: string;
    show_alert?: boolean;
    url?: string;
    cache_time?: number;
  },
): Promise<TelegramApiResponse<boolean>>;
export async function answerCallbackQuery(
  tokenOrEnv: TokenOrEnv,
  idOrParams:
    | string
    | {
        callback_query_id: string;
        text?: string;
        show_alert?: boolean;
        url?: string;
        cache_time?: number;
      },
  maybeText?: string,
  maybeShowAlert?: boolean,
): Promise<TelegramApiResponse<boolean>> {
  const payload: Record<string, unknown> =
    typeof idOrParams === "string"
      ? {
          callback_query_id: idOrParams,
          ...(maybeText ? { text: maybeText } : {}),
          ...(maybeShowAlert !== undefined ? { show_alert: maybeShowAlert } : {}),
        }
      : { ...idOrParams };

  return tgCall<boolean>(tokenOrEnv, "answerCallbackQuery", payload, { maxRetries: 1 });
}

const WIDGET_UTF8 = new TextEncoder();
const MAX_WIDGET_HTML_BYTES = 32_768;
const MAX_WIDGET_DATA_BYTES = 1_024;

function assertValidWidgetString(value: string, maxBytes: number, field: string): void {
  if (value.includes("\u0000")) {
    throw new Error(`WIDGET_${field.toUpperCase()}_CONTAINS_NUL`);
  }
  const len = WIDGET_UTF8.encode(value).byteLength;
  if (len > maxBytes) {
    throw new Error(`WIDGET_${field.toUpperCase()}_TOO_LARGE_${len}`);
  }
}

/**
 * Telegram Bot API 10.4 interactive HTML Widget sender (private chats).
 */
export async function sendWidget(
  tokenOrEnv: TokenOrEnv,
  chatId: number | string,
  html: string,
  options: SendWidgetOptions = {},
): Promise<TelegramApiResponse<TelegramMessage>> {
  assertValidWidgetString(html, MAX_WIDGET_HTML_BYTES, "html");
  if (options.chat_data !== undefined) {
    assertValidWidgetString(options.chat_data, MAX_WIDGET_DATA_BYTES, "chat_data");
  }
  if (options.public_data !== undefined) {
    assertValidWidgetString(options.public_data, MAX_WIDGET_DATA_BYTES, "public_data");
  }

  const payload: Record<string, unknown> = {
    chat_id: chatId,
    html,
    width: options.width ?? 0,
    height: options.height ?? 0,
    ...(options.allow_queries !== undefined ? { allow_queries: options.allow_queries } : {}),
    ...(options.is_shared !== undefined ? { is_shared: options.is_shared } : {}),
    ...(options.chat_data !== undefined ? { chat_data: options.chat_data } : {}),
    ...(options.public_data !== undefined ? { public_data: options.public_data } : {}),
    ...(options.caption !== undefined ? { caption: options.caption } : {}),
    ...(options.parse_mode !== undefined ? { parse_mode: options.parse_mode } : { parse_mode: "HTML" }),
    ...(options.show_caption_above_media !== undefined ? { show_caption_above_media: options.show_caption_above_media } : {}),
    ...(options.reply_markup ? { reply_markup: options.reply_markup } : {}),
    ...(options.disable_notification !== undefined ? { disable_notification: options.disable_notification } : {}),
    ...(options.protect_content !== undefined ? { protect_content: options.protect_content } : {}),
    ...(options.message_thread_id !== undefined ? { message_thread_id: options.message_thread_id } : {}),
  };

  return tgCall<TelegramMessage>(tokenOrEnv, "sendWidget", payload, { maxRetries: 1 });
}

/**
 * Sends a Telegram Bot API 10.4 interactive HTML Widget with automatic safe fallback
 * to a standard colored-button `sendMessage` if Telegram rejects `sendWidget`.
 */
export async function sendWidgetWithFallback(
  tokenOrEnv: TokenOrEnv,
  chatId: number | string,
  html: string,
  options: SendWidgetOptions = {},
  fallbackText?: string,
): Promise<{
  via: "widget" | "message";
  response: TelegramApiResponse<TelegramMessage>;
  widgetError?: string;
}> {
  let widgetError: string | undefined;
  try {
    const res = await sendWidget(tokenOrEnv, chatId, html, options);
    if (res.ok) {
      return { via: "widget", response: res };
    }
    widgetError = `${res.error_code ?? "ERR"}: ${res.description ?? "sendWidget rejected"}`;
  } catch (err) {
    widgetError = err instanceof Error ? err.message : String(err);
  }

  const text = fallbackText ?? options.caption ?? "<b>حدائق</b>";
  const msgRes = await sendMessage(tokenOrEnv, chatId, text, {
    parse_mode: options.parse_mode ?? "HTML",
    ...(options.reply_markup ? { reply_markup: options.reply_markup } : {}),
    ...(options.disable_notification !== undefined ? { disable_notification: options.disable_notification } : {}),
    ...(options.protect_content !== undefined ? { protect_content: options.protect_content } : {}),
  });
  return { via: "message", response: msgRes, widgetError };
}

/**
 * Silently updates a sent HTML Widget's `chat_data` / `public_data` without resending HTML.
 */
export async function editMessageWidgetData(
  tokenOrEnv: TokenOrEnv,
  params: EditMessageWidgetDataParams,
): Promise<TelegramApiResponse<boolean>> {
  if (params.chat_data !== undefined) {
    assertValidWidgetString(params.chat_data, MAX_WIDGET_DATA_BYTES, "chat_data");
  }
  if (params.public_data !== undefined) {
    assertValidWidgetString(params.public_data, MAX_WIDGET_DATA_BYTES, "public_data");
  }
  const res = await tgCall<boolean>(tokenOrEnv, "editMessageWidgetData", { ...params }, { maxRetries: 1 });
  if (!res.ok && res.description?.toLowerCase().includes("message is not modified")) {
    return { ok: true, result: true };
  }
  return res;
}

/**
 * Answers an interactive `widget_query` from inside a Telegram HTML Widget (must reply within 15s).
 */
export async function answerWidgetQuery(
  tokenOrEnv: TokenOrEnv,
  params: AnswerWidgetQueryParams,
): Promise<TelegramApiResponse<boolean>> {
  if (params.data !== undefined) {
    assertValidWidgetString(params.data, MAX_WIDGET_DATA_BYTES, "data");
  }
  return tgCall<boolean>(tokenOrEnv, "answerWidgetQuery", { ...params }, { maxRetries: 1 });
}

/**
 * Resolves a Telegram `file_id` via `getFile` and streams/downloads the binary file
 * with optional HTTP `Range` support for video/PDF streaming.
 */
export async function downloadTelegramFile(
  tokenOrEnv: TokenOrEnv,
  fileId: string,
  options: { range?: string | null; mimeTypeHint?: string } = {},
): Promise<TelegramDownloadedFile> {
  const token = resolveBotToken(tokenOrEnv);
  const meta = await tgCall<TelegramFile>(tokenOrEnv, "getFile", { file_id: fileId });

  if (!meta.ok || !meta.result?.file_path) {
    const isTooBig = (meta.description ?? "").toLowerCase().includes("file is too big");
    const status = isTooBig ? 413 : 404;
    const errRes = new Response(
      JSON.stringify({
        ok: false,
        error: isTooBig
          ? "يتجاوز الملف حد التحميل المباشر في تيليجرام (20 ميجابايت). يُنصح برفعه على مجلد جوجل درايف المجاني (15 جيجابايت)."
          : "تعذر العثور على الملف المطلوب.",
      }),
      {
        status,
        headers: {
          "content-type": "application/json; charset=utf-8",
          "cache-control": "no-store",
        },
      },
    );
    return Object.assign(errRes, { filePath: "", fileSize: 0 });
  }

  const filePath = meta.result.file_path;
  const fileSize = meta.result.file_size ?? 0;
  const fileUrl = `https://api.telegram.org/file/bot${token}/${filePath}`;

  const reqHeaders = new Headers();
  if (options.range) {
    reqHeaders.set("Range", options.range);
  }

  const upstream = await fetch(fileUrl, {
    method: "GET",
    headers: reqHeaders,
  });

  const outHeaders = new Headers();
  const upstreamType = upstream.headers.get("content-type");
  const inferredMime =
    options.mimeTypeHint ||
    (upstreamType && upstreamType !== "application/octet-stream"
      ? upstreamType
      : inferMimeFromPath(filePath));
  outHeaders.set("content-type", inferredMime);
  outHeaders.set(
    "cache-control",
    upstream.ok || upstream.status === 206 ? "private, max-age=86400" : "no-store",
  );
  outHeaders.set("accept-ranges", "bytes");

  const contentLength = upstream.headers.get("content-length");
  if (contentLength) outHeaders.set("content-length", contentLength);
  const contentRange = upstream.headers.get("content-range");
  if (contentRange) outHeaders.set("content-range", contentRange);

  const wrapped = new Response(upstream.body, {
    status: upstream.status,
    headers: outHeaders,
  });

  return Object.assign(wrapped, { filePath, fileSize });
}

function inferMimeFromPath(filePath: string): string {
  const lower = filePath.toLowerCase();
  if (lower.endsWith(".mp4") || lower.endsWith(".m4v")) return "video/mp4";
  if (lower.endsWith(".webm")) return "video/webm";
  if (lower.endsWith(".mov")) return "video/quicktime";
  if (lower.endsWith(".pdf")) return "application/pdf";
  if (lower.endsWith(".jpg") || lower.endsWith(".jpeg")) return "image/jpeg";
  if (lower.endsWith(".png")) return "image/png";
  if (lower.endsWith(".webp")) return "image/webp";
  if (lower.endsWith(".html") || lower.endsWith(".htm")) return "text/html; charset=utf-8";
  if (lower.endsWith(".zip")) return "application/zip";
  return "application/octet-stream";
}

/**
 * Registers clean Arabic `/` commands (`/start`, `/kids`, `/garden`, `/quiet`, `/store`, `/drive`, `/pair`, `/help`),
 * warm Arabic bot descriptions, and sets the persistent Menu Button `بوابة ولي الأمر` -> `${appOrigin}/parent/`.
 */
export async function configureHadaiqBotProfile(
  tokenOrEnv: TokenOrEnv,
  appOrigin: string,
  options: { webhookUrl?: string; webhookSecret?: string } = {},
): Promise<{
  ok: boolean;
  commandsOk: boolean;
  menuButtonOk: boolean;
  descriptionsOk: boolean;
  webhookOk?: boolean;
}> {
  const cleanOrigin = appOrigin.replace(/\/+$/, "");
  const parentPortalUrl = `${cleanOrigin}/parent/`;

  const [defaultCmds, arCmds, menuBtn, _nameDef, _nameAr, shortDesc, fullDesc] = await Promise.all([
    tgCall<boolean>(tokenOrEnv, "setMyCommands", {
      commands: HADAIQ_ARABIC_COMMANDS,
    }),
    tgCall<boolean>(tokenOrEnv, "setMyCommands", {
      commands: HADAIQ_ARABIC_COMMANDS,
      language_code: "ar",
    }),
    tgCall<boolean>(tokenOrEnv, "setChatMenuButton", {
      menu_button: parentPortalUrl.startsWith("https://")
        ? {
            type: "web_app",
            text: "بوابة ولي الأمر",
            web_app: { url: parentPortalUrl },
          }
        : { type: "commands" },
    }),
    tgCall<boolean>(tokenOrEnv, "setMyName", {
      name: "حدائق",
    }),
    tgCall<boolean>(tokenOrEnv, "setMyName", {
      name: "حدائق",
      language_code: "ar",
    }),
    tgCall<boolean>(tokenOrEnv, "setMyShortDescription", {
      short_description:
        "حدائق · واحة أطفالك الآمنة مجاناً وبلا إعلانات، مع عملٍ دون إنترنت للقصص والألعاب المحفوظة.",
    }),
    tgCall<boolean>(tokenOrEnv, "setMyDescription", {
      description:
        "مرحباً بك في «حدائق»\n" +
        "مساحة عائلية هادئة وبلا إعلانات للأعمار من 4 إلى 16 سنة: مقاطع منتقاة، قراءة وحكايات، ألعاب نافعة، ومهام يومية منظمة مع متابعة الأهل.\n" +
        "اضغط «بدء» لتهيئة مساحة عائلتك في ثوانٍ.",
    }),
  ]);

  let webhookOk: boolean | undefined;
  if (options.webhookUrl) {
    const wh = await tgCall<boolean>(tokenOrEnv, "setWebhook", {
      url: options.webhookUrl,
      ...(options.webhookSecret ? { secret_token: options.webhookSecret } : {}),
      allowed_updates: ["message", "callback_query", "widget_query"],
      drop_pending_updates: false,
    });
    webhookOk = wh.ok;
  }

  const commandsOk = Boolean(defaultCmds.ok && arCmds.ok);
  const menuButtonOk = Boolean(menuBtn.ok);
  const descriptionsOk = Boolean(shortDesc.ok && fullDesc.ok);
  return {
    ok: commandsOk && menuButtonOk && descriptionsOk && (webhookOk ?? true),
    commandsOk,
    menuButtonOk,
    descriptionsOk,
    ...(webhookOk !== undefined ? { webhookOk } : {}),
  };
}
