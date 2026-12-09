import { generateDeviceToken43, nowIso } from "../core/crypto";
import type { Env } from "../types";

export const GOOGLE_DRIVE_FILE_SCOPE = "https://www.googleapis.com/auth/drive.file";

export const HADAIQ_DRIVE_FOLDER_NAMES = {
  root: "حدائق - مكتبة العائلة",
  videos: "مقاطع الفيديو",
  stories: "الكتب والقصص",
  games: "الألعاب",
} as const;

const DRIVE_FOLDER_MIME = "application/vnd.google-apps.folder";
const oauthSchemaEnsured = new WeakSet<D1Database>();

export interface GoogleOAuthTokens {
  accessToken: string;
  refreshToken: string | null;
  expiresIn: number;
  expiresAt: string;
  tokenType: string;
  scope: string;
}

export interface ProvisionedDriveFolders {
  rootFolderId: string;
  videosFolderId: string;
  storiesFolderId: string;
  gamesFolderId: string;
  root: string;
  videos: string;
  stories: string;
  games: string;
}

export interface FamilyDriveOAuthStatus {
  ok: true;
  configured: boolean;
  connected: boolean;
  googleEmail: string | null;
  folders: {
    root: string | null;
    videos: string | null;
    stories: string | null;
    games: string | null;
  };
}

/**
 * Ensures `family_drive_auth` and `oauth_states` exist on D1 databases
 * even before migration `0003_oauth_and_owner_studio.sql` is applied manually.
 */
export async function ensureDriveOAuthSchema(db: D1Database): Promise<void> {
  if (oauthSchemaEnsured.has(db)) {
    return;
  }

  await db.batch([
    db.prepare(
      `CREATE TABLE IF NOT EXISTS family_drive_auth (
        family_id TEXT PRIMARY KEY REFERENCES families(id) ON DELETE CASCADE,
        google_email TEXT,
        access_token TEXT,
        refresh_token TEXT,
        expires_at TEXT,
        updated_at TEXT NOT NULL
      ) STRICT`
    ),
    db.prepare(
      `CREATE TABLE IF NOT EXISTS oauth_states (
        state_token TEXT PRIMARY KEY,
        family_id TEXT NOT NULL,
        expires_at TEXT NOT NULL,
        created_at TEXT NOT NULL
      ) STRICT`
    ),
    db.prepare(
      "CREATE INDEX IF NOT EXISTS idx_oauth_states_expires ON oauth_states(expires_at)"
    ),
  ]);

  oauthSchemaEnsured.add(db);
}

/**
 * Returns true iff both `GOOGLE_OAUTH_CLIENT_ID` and `GOOGLE_OAUTH_CLIENT_SECRET` are non-empty.
 */
export function isGoogleOAuthConfigured(
  env: Pick<Env, "GOOGLE_OAUTH_CLIENT_ID" | "GOOGLE_OAUTH_CLIENT_SECRET">
): boolean {
  const clientId = (env.GOOGLE_OAUTH_CLIENT_ID ?? "").trim();
  const clientSecret = (env.GOOGLE_OAUTH_CLIENT_SECRET ?? "").trim();
  return Boolean(clientId && clientSecret);
}

export function buildGoogleOAuthStartUrl(
  env: Pick<Env, "GOOGLE_OAUTH_CLIENT_ID" | "GOOGLE_OAUTH_CLIENT_SECRET">,
  redirectUri: string,
  stateToken: string
): string {
  if (!isGoogleOAuthConfigured(env)) {
    throw new Error("Google OAuth is not configured");
  }
  const url = new URL("https://accounts.google.com/o/oauth2/v2/auth");
  url.searchParams.set("client_id", env.GOOGLE_OAUTH_CLIENT_ID!.trim());
  url.searchParams.set("redirect_uri", redirectUri);
  url.searchParams.set("response_type", "code");
  url.searchParams.set("scope", GOOGLE_DRIVE_FILE_SCOPE);
  url.searchParams.set("access_type", "offline");
  url.searchParams.set("prompt", "consent");
  url.searchParams.set("state", stateToken);
  return url.toString();
}

async function requestGoogleTokenEndpoint(
  params: URLSearchParams,
  fallbackErrMsg: string
): Promise<GoogleOAuthTokens> {
  const res = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: {
      "Content-Type": "application/x-www-form-urlencoded",
      Accept: "application/json",
    },
    body: params.toString(),
  });

  const data = (await res.json().catch(() => ({}))) as {
    access_token?: string;
    refresh_token?: string;
    expires_in?: number;
    token_type?: string;
    scope?: string;
    error?: string;
    error_description?: string;
  };

  if (!res.ok || !data.access_token) {
    throw new Error(
      data.error_description || data.error || `${fallbackErrMsg} (${res.status})`
    );
  }

  const expiresIn = Math.max(60, Math.round(Number(data.expires_in) || 3600));
  const expiresAt = new Date(Date.now() + expiresIn * 1000).toISOString();

  return {
    accessToken: data.access_token,
    refreshToken:
      typeof data.refresh_token === "string" && data.refresh_token.trim()
        ? data.refresh_token.trim()
        : null,
    expiresIn,
    expiresAt,
    tokenType: data.token_type || "Bearer",
    scope: data.scope || GOOGLE_DRIVE_FILE_SCOPE,
  };
}

export async function exchangeGoogleOAuthCode(
  env: Pick<Env, "GOOGLE_OAUTH_CLIENT_ID" | "GOOGLE_OAUTH_CLIENT_SECRET">,
  code: string,
  redirectUri: string
): Promise<GoogleOAuthTokens> {
  if (!isGoogleOAuthConfigured(env)) {
    throw new Error("Google OAuth is not configured");
  }
  const cleanCode = code.trim();
  if (!cleanCode) {
    throw new Error("Missing Google OAuth authorization code");
  }

  const form = new URLSearchParams({
    client_id: env.GOOGLE_OAUTH_CLIENT_ID!.trim(),
    client_secret: env.GOOGLE_OAUTH_CLIENT_SECRET!.trim(),
    code: cleanCode,
    redirect_uri: redirectUri,
    grant_type: "authorization_code",
  });

  return requestGoogleTokenEndpoint(form, "Google OAuth code exchange failed");
}

export async function refreshGoogleAccessToken(
  env: Pick<Env, "GOOGLE_OAUTH_CLIENT_ID" | "GOOGLE_OAUTH_CLIENT_SECRET">,
  refreshToken: string
): Promise<GoogleOAuthTokens> {
  if (!isGoogleOAuthConfigured(env)) {
    throw new Error("Google OAuth is not configured");
  }
  const cleanRefresh = refreshToken.trim();
  if (!cleanRefresh) {
    throw new Error("Missing Google OAuth refresh token");
  }

  const form = new URLSearchParams({
    client_id: env.GOOGLE_OAUTH_CLIENT_ID!.trim(),
    client_secret: env.GOOGLE_OAUTH_CLIENT_SECRET!.trim(),
    refresh_token: cleanRefresh,
    grant_type: "refresh_token",
  });

  const tokens = await requestGoogleTokenEndpoint(form, "Google OAuth token refresh failed");
  return {
    ...tokens,
    refreshToken: tokens.refreshToken ?? cleanRefresh,
  };
}

export async function fetchGoogleDriveUserEmail(
  accessToken: string
): Promise<string | null> {
  const cleanToken = accessToken.trim();
  if (!cleanToken) return null;

  try {
    const res = await fetch(
      "https://www.googleapis.com/drive/v3/about?fields=user(emailAddress)",
      {
        method: "GET",
        headers: {
          Authorization: `Bearer ${cleanToken}`,
          Accept: "application/json",
        },
      }
    );
    if (!res.ok) return null;
    const data = (await res.json().catch(() => null)) as {
      user?: { emailAddress?: string };
    } | null;
    const email = data?.user?.emailAddress?.trim();
    return email || null;
  } catch {
    return null;
  }
}

function escapeDriveQueryLiteral(value: string): string {
  return value.replace(/\\/g, "\\\\").replace(/'/g, "\\'");
}

async function findOrCreateDriveFolder(
  accessToken: string,
  folderName: string,
  parentId?: string
): Promise<string> {
  const escapedName = escapeDriveQueryLiteral(folderName);
  const parentClause = parentId
    ? ` and '${escapeDriveQueryLiteral(parentId)}' in parents`
    : "";
  const query = `name = '${escapedName}' and mimeType = '${DRIVE_FOLDER_MIME}'${parentClause} and trashed = false`;

  const listUrl = new URL("https://www.googleapis.com/drive/v3/files");
  listUrl.searchParams.set("q", query);
  listUrl.searchParams.set("fields", "files(id,name)");
  listUrl.searchParams.set("pageSize", "10");

  const listRes = await fetch(listUrl.toString(), {
    method: "GET",
    headers: {
      Authorization: `Bearer ${accessToken}`,
      Accept: "application/json",
    },
  });

  if (!listRes.ok) {
    throw new Error(`Google Drive folder lookup failed (${listRes.status})`);
  }

  const listData = (await listRes.json().catch(() => ({}))) as {
    files?: Array<{ id?: string; name?: string }>;
  };
  const existing = (listData.files || []).find(
    (f) => typeof f.id === "string" && f.id.trim().length > 0
  );
  if (existing?.id) {
    return existing.id.trim();
  }

  const createRes = await fetch(
    "https://www.googleapis.com/drive/v3/files?fields=id,name",
    {
      method: "POST",
      headers: {
        Authorization: `Bearer ${accessToken}`,
        "Content-Type": "application/json",
        Accept: "application/json",
      },
      body: JSON.stringify({
        name: folderName,
        mimeType: DRIVE_FOLDER_MIME,
        ...(parentId ? { parents: [parentId] } : {}),
      }),
    }
  );

  if (!createRes.ok) {
    throw new Error(`Google Drive folder creation failed (${createRes.status})`);
  }

  const created = (await createRes.json().catch(() => ({}))) as { id?: string };
  if (!created.id || !created.id.trim()) {
    throw new Error("Google Drive folder creation returned no folder ID");
  }
  return created.id.trim();
}

export async function saveFamilyDriveFolderIds(
  db: D1Database,
  familyId: string,
  folders: Pick<
    ProvisionedDriveFolders,
    "rootFolderId" | "videosFolderId" | "storiesFolderId" | "gamesFolderId"
  >
): Promise<void> {
  await db
    .prepare(
      `UPDATE families
       SET drive_root_folder_id = ?1,
           drive_videos_folder_id = ?2,
           drive_stories_folder_id = ?3,
           drive_games_folder_id = ?4,
           updated_at = ?5
       WHERE id = ?6`
    )
    .bind(
      folders.rootFolderId,
      folders.videosFolderId,
      folders.storiesFolderId,
      folders.gamesFolderId,
      nowIso(),
      familyId
    )
    .run();
}

/**
 * Automatically finds or creates the Hadaiq root folder (`حدائق - مكتبة العائلة`)
 * and its 3 category subfolders (`مقاطع الفيديو`, `الكتب والقصص`, `الألعاب`),
 * optionally persisting their IDs onto `families`.
 */
export async function provisionHadaiqDriveFolders(
  accessToken: string,
  options?: { db?: D1Database; familyId?: string }
): Promise<ProvisionedDriveFolders> {
  const cleanToken = accessToken.trim();
  if (!cleanToken) {
    throw new Error("Missing Google Drive access token");
  }

  const rootFolderId = await findOrCreateDriveFolder(
    cleanToken,
    HADAIQ_DRIVE_FOLDER_NAMES.root
  );
  const videosFolderId = await findOrCreateDriveFolder(
    cleanToken,
    HADAIQ_DRIVE_FOLDER_NAMES.videos,
    rootFolderId
  );
  const storiesFolderId = await findOrCreateDriveFolder(
    cleanToken,
    HADAIQ_DRIVE_FOLDER_NAMES.stories,
    rootFolderId
  );
  const gamesFolderId = await findOrCreateDriveFolder(
    cleanToken,
    HADAIQ_DRIVE_FOLDER_NAMES.games,
    rootFolderId
  );

  const folders: ProvisionedDriveFolders = {
    rootFolderId,
    videosFolderId,
    storiesFolderId,
    gamesFolderId,
    root: rootFolderId,
    videos: videosFolderId,
    stories: storiesFolderId,
    games: gamesFolderId,
  };

  if (options?.db && options?.familyId) {
    await saveFamilyDriveFolderIds(options.db, options.familyId, folders);
  }

  return folders;
}

export async function createOAuthState(
  db: D1Database,
  familyId: string,
  ttlSeconds = 600
): Promise<{ stateToken: string; expiresAt: string }> {
  await ensureDriveOAuthSchema(db);
  const cleanFamilyId = String(familyId ?? "").trim();
  if (!cleanFamilyId) {
    throw new Error("Missing familyId for OAuth state");
  }
  const stateToken = generateDeviceToken43();
  const now = new Date();
  const createdAt = now.toISOString();
  const expiresAt = new Date(
    now.getTime() + Math.max(60, ttlSeconds) * 1000
  ).toISOString();

  await db.batch([
    db.prepare("DELETE FROM oauth_states WHERE expires_at <= ?1").bind(createdAt),
    db
      .prepare(
        `INSERT INTO oauth_states (state_token, family_id, expires_at, created_at)
         VALUES (?1, ?2, ?3, ?4)`
      )
      .bind(stateToken, cleanFamilyId, expiresAt, createdAt),
  ]);

  return { stateToken, expiresAt };
}

export async function consumeOAuthState(
  db: D1Database,
  stateToken: string
): Promise<
  { ok: true; familyId: string } | { ok: false; reason: "missing" | "used" | "expired" }
> {
  await ensureDriveOAuthSchema(db);
  const cleanState = stateToken.trim();
  if (!cleanState) {
    return { ok: false, reason: "missing" };
  }

  // Atomic single-use deletion prevents TOCTOU replay races across concurrent callbacks.
  const deleted = await db
    .prepare(
      `DELETE FROM oauth_states
       WHERE state_token = ?1
       RETURNING state_token, family_id, expires_at`
    )
    .bind(cleanState)
    .first<{ state_token: string; family_id: string; expires_at: string }>();

  if (!deleted) {
    return { ok: false, reason: "missing" };
  }

  if (deleted.expires_at <= nowIso()) {
    return { ok: false, reason: "expired" };
  }

  return { ok: true, familyId: deleted.family_id };
}

export async function saveFamilyDriveAuth(
  db: D1Database,
  familyId: string,
  auth: {
    googleEmail: string | null;
    accessToken: string;
    refreshToken: string | null;
    expiresAt: string;
  }
): Promise<void> {
  await ensureDriveOAuthSchema(db);
  await db
    .prepare(
      `INSERT INTO family_drive_auth (
        family_id, google_email, access_token, refresh_token, expires_at, updated_at
      ) VALUES (?1, ?2, ?3, ?4, ?5, ?6)
      ON CONFLICT(family_id) DO UPDATE SET
        google_email = COALESCE(excluded.google_email, family_drive_auth.google_email),
        access_token = excluded.access_token,
        refresh_token = COALESCE(excluded.refresh_token, family_drive_auth.refresh_token),
        expires_at = excluded.expires_at,
        updated_at = excluded.updated_at`
    )
    .bind(
      familyId,
      auth.googleEmail,
      auth.accessToken,
      auth.refreshToken,
      auth.expiresAt,
      nowIso()
    )
    .run();
}

export async function getFamilyDriveOAuthStatus(
  db: D1Database,
  env: Pick<Env, "GOOGLE_OAUTH_CLIENT_ID" | "GOOGLE_OAUTH_CLIENT_SECRET">,
  familyId: string
): Promise<FamilyDriveOAuthStatus> {
  await ensureDriveOAuthSchema(db);
  const [authRow, famRow] = await Promise.all([
    db
      .prepare(
        `SELECT google_email, access_token, refresh_token
         FROM family_drive_auth
         WHERE family_id = ?1
         LIMIT 1`
      )
      .bind(familyId)
      .first<{
        google_email: string | null;
        access_token: string | null;
        refresh_token: string | null;
      }>(),
    db
      .prepare(
        `SELECT drive_root_folder_id, drive_videos_folder_id,
                drive_stories_folder_id, drive_games_folder_id
         FROM families
         WHERE id = ?1
         LIMIT 1`
      )
      .bind(familyId)
      .first<{
        drive_root_folder_id: string | null;
        drive_videos_folder_id: string | null;
        drive_stories_folder_id: string | null;
        drive_games_folder_id: string | null;
      }>(),
  ]);

  const connected = Boolean(
    authRow && (authRow.access_token?.trim() || authRow.refresh_token?.trim())
  );

  return {
    ok: true,
    configured: isGoogleOAuthConfigured(env),
    connected,
    googleEmail: connected ? authRow?.google_email ?? null : null,
    folders: {
      root: famRow?.drive_root_folder_id ?? null,
      videos: famRow?.drive_videos_folder_id ?? null,
      stories: famRow?.drive_stories_folder_id ?? null,
      games: famRow?.drive_games_folder_id ?? null,
    },
  };
}

export async function disconnectFamilyDriveAuth(
  db: D1Database,
  familyId: string
): Promise<void> {
  await ensureDriveOAuthSchema(db);
  await db.batch([
    db.prepare("DELETE FROM family_drive_auth WHERE family_id = ?1").bind(familyId),
    db.prepare("DELETE FROM oauth_states WHERE family_id = ?1").bind(familyId),
  ]);
}

export async function getValidFamilyDriveAccessToken(
  db: D1Database,
  env: Pick<Env, "GOOGLE_OAUTH_CLIENT_ID" | "GOOGLE_OAUTH_CLIENT_SECRET">,
  familyId: string,
  options?: { forceRefresh?: boolean }
): Promise<string | null> {
  await ensureDriveOAuthSchema(db);
  const row = await db
    .prepare(
      `SELECT google_email, access_token, refresh_token, expires_at
       FROM family_drive_auth
       WHERE family_id = ?1
       LIMIT 1`
    )
    .bind(familyId)
    .first<{
      google_email: string | null;
      access_token: string | null;
      refresh_token: string | null;
      expires_at: string | null;
    }>();

  if (!row) return null;

  const expiresMs = row.expires_at ? Date.parse(row.expires_at) : 0;
  const stillFresh =
    !options?.forceRefresh &&
    Boolean(row.access_token?.trim()) &&
    Number.isFinite(expiresMs) &&
    expiresMs > Date.now() + 60_000;

  if (stillFresh) {
    return row.access_token!.trim();
  }

  if (!row.refresh_token?.trim() || !isGoogleOAuthConfigured(env)) {
    return Number.isFinite(expiresMs) && expiresMs > Date.now()
      ? row.access_token?.trim() || null
      : null;
  }

  try {
    const refreshed = await refreshGoogleAccessToken(env, row.refresh_token);
    await saveFamilyDriveAuth(db, familyId, {
      googleEmail: row.google_email,
      accessToken: refreshed.accessToken,
      refreshToken: refreshed.refreshToken,
      expiresAt: refreshed.expiresAt,
    });
    return refreshed.accessToken;
  } catch {
    return Number.isFinite(expiresMs) && expiresMs > Date.now()
      ? row.access_token?.trim() || null
      : null;
  }
}

export type DriveUploadRole = "VIDEOS" | "STORIES" | "GAMES";

export type UploadFileToFamilyDriveResult =
  | { ok: true; fileId: string; folderId: string }
  | { ok: false; error: string };

const driveTextEncoder = new TextEncoder();

function buildDriveMultipartRelatedBody(
  boundary: string,
  fileName: string,
  mimeType: string,
  parentFolderId: string,
  fileBytes: Uint8Array
): ArrayBuffer {
  const metadataJson = JSON.stringify({
    name: fileName,
    parents: [parentFolderId],
  });
  const preamble = driveTextEncoder.encode(
    `--${boundary}\r\n` +
      `Content-Type: application/json; charset=UTF-8\r\n\r\n` +
      `${metadataJson}\r\n` +
      `--${boundary}\r\n` +
      `Content-Type: ${mimeType}\r\n\r\n`
  );
  const epilogue = driveTextEncoder.encode(`\r\n--${boundary}--`);

  const out = new Uint8Array(
    preamble.byteLength + fileBytes.byteLength + epilogue.byteLength
  );
  out.set(preamble, 0);
  out.set(fileBytes, preamble.byteLength);
  out.set(epilogue, preamble.byteLength + fileBytes.byteLength);
  return out.buffer;
}

async function resolveFamilyUploadTargetFolder(
  db: D1Database,
  env: Pick<Env, "GOOGLE_OAUTH_CLIENT_ID" | "GOOGLE_OAUTH_CLIENT_SECRET">,
  familyId: string,
  role: DriveUploadRole,
  initialToken: string
): Promise<{ folderId: string | null; token: string | null; error?: string }> {
  const famRow = await db
    .prepare(
      `SELECT drive_root_folder_id, drive_videos_folder_id,
              drive_stories_folder_id, drive_games_folder_id
       FROM families
       WHERE id = ?1
       LIMIT 1`
    )
    .bind(familyId)
    .first<{
      drive_root_folder_id: string | null;
      drive_videos_folder_id: string | null;
      drive_stories_folder_id: string | null;
      drive_games_folder_id: string | null;
    }>();

  if (!famRow) {
    return { folderId: null, token: initialToken, error: "FAMILY_NOT_FOUND" };
  }

  const folderByRole = {
    VIDEOS: famRow.drive_videos_folder_id || famRow.drive_root_folder_id,
    STORIES: famRow.drive_stories_folder_id || famRow.drive_root_folder_id,
    GAMES: famRow.drive_games_folder_id || famRow.drive_root_folder_id,
  } as const;

  if (folderByRole[role]) {
    return { folderId: folderByRole[role], token: initialToken };
  }

  let activeToken: string | null = initialToken;
  try {
    const provisioned = await provisionHadaiqDriveFolders(activeToken, {
      db,
      familyId,
    });
    const picked =
      role === "VIDEOS"
        ? provisioned.videosFolderId
        : role === "STORIES"
        ? provisioned.storiesFolderId
        : provisioned.gamesFolderId;
    return { folderId: picked || provisioned.rootFolderId, token: activeToken };
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    if (msg.includes("(401)")) {
      activeToken = await getValidFamilyDriveAccessToken(db, env, familyId, {
        forceRefresh: true,
      });
      if (activeToken) {
        try {
          const provisioned = await provisionHadaiqDriveFolders(activeToken, {
            db,
            familyId,
          });
          const picked =
            role === "VIDEOS"
              ? provisioned.videosFolderId
              : role === "STORIES"
              ? provisioned.storiesFolderId
              : provisioned.gamesFolderId;
          return {
            folderId: picked || provisioned.rootFolderId,
            token: activeToken,
          };
        } catch (retryErr) {
          return {
            folderId: null,
            token: activeToken,
            error:
              retryErr instanceof Error ? retryErr.message : String(retryErr),
          };
        }
      }
    }
    return { folderId: null, token: activeToken, error: msg };
  }
}

/**
 * Uploads binary media bytes directly into the family's Google Drive folder
 * (`VIDEOS` / `STORIES` / `GAMES`) using `multipart/related` and automatically
 * refreshes expired or `401`-rejected OAuth tokens.
 */
export async function uploadFileToFamilyDrive(
  db: D1Database,
  env: Pick<Env, "GOOGLE_OAUTH_CLIENT_ID" | "GOOGLE_OAUTH_CLIENT_SECRET">,
  familyId: string,
  role: DriveUploadRole,
  fileName: string,
  mimeType: string,
  bytes: ArrayBuffer | Uint8Array
): Promise<UploadFileToFamilyDriveResult> {
  await ensureDriveOAuthSchema(db);
  let token = await getValidFamilyDriveAccessToken(db, env, familyId);
  if (!token) {
    return { ok: false, error: "DRIVE_NOT_CONNECTED" };
  }

  const folderResolved = await resolveFamilyUploadTargetFolder(
    db,
    env,
    familyId,
    role,
    token
  );
  if (!folderResolved.folderId || !folderResolved.token) {
    return {
      ok: false,
      error: folderResolved.error || "DRIVE_FOLDER_UNAVAILABLE",
    };
  }
  const folderId = folderResolved.folderId;
  token = folderResolved.token;

  const cleanFileName =
    (fileName || "hadaiq-file").replace(/[\r\n\0]/g, "").trim().slice(0, 180) ||
    "hadaiq-file";
  const requestedMimeType = (mimeType || "").replace(/[\r\n\0]/g, "").trim();
  const cleanMimeType = /^[A-Za-z0-9!#$&^_.+-]+\/[A-Za-z0-9!#$&^_.+-]+$/.test(
    requestedMimeType
  )
    ? requestedMimeType
    : "application/octet-stream";
  const payloadBytes =
    bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  const boundary = `hadaiq_drv_${generateDeviceToken43().slice(0, 24)}`;
  const bodyBuffer = buildDriveMultipartRelatedBody(
    boundary,
    cleanFileName,
    cleanMimeType,
    folderId,
    payloadBytes
  );

  const uploadUrl =
    "https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id,name,mimeType,size";

  let activeToken: string | null = token;
  for (let attempt = 0; attempt < 2 && activeToken; attempt++) {
    try {
      const res = await fetch(uploadUrl, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${activeToken}`,
          "Content-Type": `multipart/related; boundary=${boundary}`,
          Accept: "application/json",
        },
        body: bodyBuffer,
      });

      if (res.status === 401 && attempt === 0) {
        await res.body?.cancel().catch(() => {});
        activeToken = await getValidFamilyDriveAccessToken(db, env, familyId, {
          forceRefresh: true,
        });
        continue;
      }

      const data = (await res.json().catch(() => ({}))) as {
        id?: string;
        error?: { message?: string };
      };

      if (!res.ok) {
        return {
          ok: false,
          error: data.error?.message || `DRIVE_UPLOAD_HTTP_${res.status}`,
        };
      }

      if (!data.id || !data.id.trim()) {
        return { ok: false, error: "DRIVE_UPLOAD_MISSING_ID" };
      }

      return { ok: true, fileId: data.id.trim(), folderId };
    } catch (err) {
      return {
        ok: false,
        error: err instanceof Error ? err.message : "DRIVE_UPLOAD_NETWORK_ERROR",
      };
    }
  }

  return { ok: false, error: "DRIVE_TOKEN_REFRESH_FAILED" };
}
