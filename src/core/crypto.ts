import type { WeekdayKey } from "../types";

const ALNUM_LOWER = "0123456789abcdefghijklmnopqrstuvwxyz";
const RIYADH_OFFSET_MS = 3 * 60 * 60 * 1000; // Asia/Riyadh is fixed UTC+3 year-round
const UTC_DAY_TO_WEEKDAY: readonly WeekdayKey[] = [
  "sun",
  "mon",
  "tue",
  "wed",
  "thu",
  "fri",
  "sat",
];

export function nowIso(): string {
  return new Date().toISOString();
}

export function riyadhNow(date: Date = new Date()): {
  dateStr: string;
  weekday: WeekdayKey;
  hhmm: string;
} {
  const shifted = new Date(date.getTime() + RIYADH_OFFSET_MS);
  const yyyy = shifted.getUTCFullYear();
  const mm = String(shifted.getUTCMonth() + 1).padStart(2, "0");
  const dd = String(shifted.getUTCDate()).padStart(2, "0");
  const hh = String(shifted.getUTCHours()).padStart(2, "0");
  const min = String(shifted.getUTCMinutes()).padStart(2, "0");
  const weekday = UTC_DAY_TO_WEEKDAY[shifted.getUTCDay()];
  return {
    dateStr: `${yyyy}-${mm}-${dd}`,
    weekday,
    hhmm: `${hh}:${min}`,
  };
}

/**
 * Converts Eastern Arabic (٠-٩) and Extended Arabic-Indic / Persian (۰-۹) digits to ASCII 0-9.
 */
export function normalizeDigits(s: string): string {
  let out = "";
  for (let i = 0; i < s.length; i++) {
    const code = s.charCodeAt(i);
    if (code >= 0x0660 && code <= 0x0669) {
      out += String.fromCharCode(0x30 + (code - 0x0660));
    } else if (code >= 0x06f0 && code <= 0x06f9) {
      out += String.fromCharCode(0x30 + (code - 0x06f0));
    } else {
      out += s[i];
    }
  }
  return out;
}

/**
 * Extracts a strict 6-digit pairing code from user input, stripping invisible Unicode
 * bidi/zero-width marks and common separators (spaces, dashes, dots, commas, slashes).
 * Accepts Western (0-9), Eastern Arabic (٠-٩), and Persian (۰-۹) digits.
 */
export function extractPairingCode6(raw: string): string | null {
  const cleaned = normalizeDigits(String(raw ?? ""))
    .replace(/[\u200B-\u200F\u202A-\u202E\u2066-\u2069\u061C\uFEFF]/g, "")
    .replace(/[\s\-–—_.:،,/\\]+/g, "");
  return /^\d{6}$/.test(cleaned) ? cleaned : null;
}

function randomLowerAlnum(length: number): string {
  const limit = 252; // 36 * 7 — eliminates modulo bias
  const buf = new Uint8Array(Math.max(16, length * 2));
  let result = "";
  while (result.length < length) {
    crypto.getRandomValues(buf);
    for (let i = 0; i < buf.length && result.length < length; i++) {
      const byte = buf[i];
      if (byte < limit) {
        result += ALNUM_LOWER[byte % 36];
      }
    }
  }
  return result;
}

export function randomId(prefix: string): string {
  const cleanPrefix = prefix.trim().replace(/_+$/, "");
  const suffix = randomLowerAlnum(12);
  return cleanPrefix ? `${cleanPrefix}_${suffix}` : suffix;
}

/**
 * Android Identity.java & Code.gs compatible child ID: strictly ^c[a-z0-9]{6}$
 */
export function generateChildId(): string {
  return `c${randomLowerAlnum(6)}`;
}

/**
 * Android Identity.validDriveId & Code.gs RE.driveId compatible virtual Drive file ID:
 * strictly ^cfg_[a-z0-9]{6}_[a-z0-9]{8}$ (19 chars, zero dots or slashes).
 */
export function generateSettingsFileId(childId: string): string {
  const stripped = childId
    .toLowerCase()
    .replace(/^c(?=[a-z0-9]{6}$)/, "")
    .replace(/[^a-z0-9]/g, "");
  const mid =
    stripped.length >= 6
      ? stripped.slice(0, 6)
      : (stripped + randomLowerAlnum(6)).slice(0, 6);
  return `cfg_${mid}_${randomLowerAlnum(8)}`;
}

/**
 * 32 CSPRNG bytes encoded as unpadded base64url -> exact length 43 (^[A-Za-z0-9_-]{43}$).
 */
export function generateDeviceToken43(): string {
  const bytes = new Uint8Array(32);
  crypto.getRandomValues(bytes);
  return bytesToBase64UrlUnpadded(bytes);
}

function bytesToBase64UrlUnpadded(bytes: Uint8Array): string {
  let binary = "";
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

/**
 * Uniform CSPRNG 6-digit pairing code in range "100000".."999999".
 */
export function generatePairingCode6(): string {
  const range = 900_000;
  const maxUnbiased = Math.floor(0x1_0000_0000 / range) * range;
  const arr = new Uint32Array(1);
  while (true) {
    crypto.getRandomValues(arr);
    if (arr[0] < maxUnbiased) {
      return String(100_000 + (arr[0] % range));
    }
  }
}

export async function sha256Hex(input: string | Uint8Array): Promise<string> {
  const data =
    typeof input === "string" ? new TextEncoder().encode(input) : input;
  const buf = await crypto.subtle.digest("SHA-256", data as BufferSource);
  return bytesToHex(new Uint8Array(buf));
}

function bytesToHex(bytes: Uint8Array): string {
  let hex = "";
  for (let i = 0; i < bytes.length; i++) {
    hex += bytes[i].toString(16).padStart(2, "0");
  }
  return hex;
}

export function timingSafeEqualHex(a: string, b: string): boolean {
  const normA = a.toLowerCase();
  const normB = b.toLowerCase();
  const maxLen = Math.max(normA.length, normB.length);
  let diff = normA.length ^ normB.length;
  for (let i = 0; i < maxLen; i++) {
    const codeA = i < normA.length ? normA.charCodeAt(i) : 0;
    const codeB = i < normB.length ? normB.charCodeAt(i) : 0;
    diff |= codeA ^ codeB;
  }
  return diff === 0 && normA.length > 0;
}

export function escapeHtml(s: string): string {
  return s
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

async function hmacSha256Raw(
  keyBytes: Uint8Array,
  messageBytes: Uint8Array
): Promise<Uint8Array> {
  const cryptoKey = await crypto.subtle.importKey(
    "raw",
    keyBytes as BufferSource,
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"]
  );
  const sig = await crypto.subtle.sign(
    "HMAC",
    cryptoKey,
    messageBytes as BufferSource
  );
  return new Uint8Array(sig);
}

export async function verifyTelegramInitData(
  initDataRaw: string,
  botToken: string,
  maxAgeSec = 86400
): Promise<{
  ok: boolean;
  user?: { id: number; first_name: string; username?: string };
  startParam?: string;
  error?: string;
}> {
  if (!initDataRaw || !initDataRaw.trim()) {
    return { ok: false, error: "empty_init_data" };
  }
  if (!botToken || !botToken.trim()) {
    return { ok: false, error: "missing_bot_token" };
  }

  const params = new URLSearchParams(initDataRaw);
  const receivedHash = params.get("hash");
  if (!receivedHash || !/^[0-9a-fA-F]{64}$/.test(receivedHash)) {
    return { ok: false, error: "missing_hash" };
  }

  const pairs: Array<[string, string]> = [];
  params.forEach((value, key) => {
    if (key !== "hash") {
      pairs.push([key, value]);
    }
  });
  pairs.sort((a, b) => (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0));
  const dataCheckString = pairs.map(([k, v]) => `${k}=${v}`).join("\n");

  const enc = new TextEncoder();
  const secretKey = await hmacSha256Raw(
    enc.encode("WebAppData"),
    enc.encode(botToken)
  );
  const expectedBytes = await hmacSha256Raw(
    secretKey,
    enc.encode(dataCheckString)
  );
  const expectedHex = bytesToHex(expectedBytes);

  if (!timingSafeEqualHex(expectedHex, receivedHash)) {
    return { ok: false, error: "invalid_signature" };
  }

  const authDateStr = params.get("auth_date");
  const authDate = authDateStr ? Number(authDateStr) : NaN;
  if (!Number.isFinite(authDate) || authDate <= 0) {
    return { ok: false, error: "invalid_auth_date" };
  }

  const nowSec = Math.floor(Date.now() / 1000);
  if (maxAgeSec > 0) {
    if (nowSec - authDate > maxAgeSec) {
      return { ok: false, error: "expired_init_data" };
    }
    if (authDate - nowSec > 300) {
      return { ok: false, error: "future_auth_date" };
    }
  }

  const userJson = params.get("user");
  if (!userJson) {
    return { ok: false, error: "missing_user" };
  }

  let parsedUser: unknown;
  try {
    parsedUser = JSON.parse(userJson);
  } catch {
    return { ok: false, error: "malformed_user" };
  }

  if (
    !parsedUser ||
    typeof parsedUser !== "object" ||
    typeof (parsedUser as { id?: unknown }).id !== "number"
  ) {
    return { ok: false, error: "invalid_user_id" };
  }

  const rawUser = parsedUser as {
    id: number;
    first_name?: unknown;
    username?: unknown;
  };
  const user: { id: number; first_name: string; username?: string } = {
    id: rawUser.id,
    first_name:
      typeof rawUser.first_name === "string" && rawUser.first_name.trim()
        ? rawUser.first_name.trim()
        : "ولي الأمر",
  };
  if (typeof rawUser.username === "string" && rawUser.username.trim()) {
    user.username = rawUser.username.trim();
  }

  const startParam = params.get("start_param") || undefined;
  return {
    ok: true,
    user,
    ...(startParam ? { startParam } : {}),
  };
}

/**
 * Per-IP / per-device scoped rate limiter backed by D1 `rate_limits`.
 * Prevents global lockout bug (G11) by isolating counters to `bucketKey`.
 */
export async function checkAndRecordRateLimit(
  db: D1Database,
  bucketKey: string,
  maxAttempts: number,
  windowSec: number
): Promise<{ allowed: boolean }> {
  if (maxAttempts <= 0) {
    return { allowed: false };
  }

  const now = new Date();
  const nowStr = now.toISOString();
  const windowExpiresAt = new Date(
    now.getTime() + Math.max(1, windowSec) * 1000
  ).toISOString();

  const existing = await db
    .prepare(
      "SELECT fail_count, window_expires_at FROM rate_limits WHERE bucket_key = ?1"
    )
    .bind(bucketKey)
    .first<{ fail_count: number; window_expires_at: string }>();

  if (!existing || existing.window_expires_at <= nowStr) {
    await db
      .prepare(
        `INSERT INTO rate_limits (bucket_key, fail_count, window_expires_at)
         VALUES (?1, 1, ?2)
         ON CONFLICT(bucket_key) DO UPDATE SET
           fail_count = 1,
           window_expires_at = excluded.window_expires_at`
      )
      .bind(bucketKey, windowExpiresAt)
      .run();
    return { allowed: true };
  }

  if (existing.fail_count >= maxAttempts) {
    return { allowed: false };
  }

  await db
    .prepare(
      "UPDATE rate_limits SET fail_count = fail_count + 1 WHERE bucket_key = ?1"
    )
    .bind(bucketKey)
    .run();

  return { allowed: true };
}

export async function resetRateLimit(
  db: D1Database,
  bucketKey: string
): Promise<void> {
  await db
    .prepare("DELETE FROM rate_limits WHERE bucket_key = ?1")
    .bind(bucketKey)
    .run();
}
