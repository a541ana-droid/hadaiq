import { nowIso, randomId } from "../core/crypto";

export interface ParsedDriveId {
  id: string;
  kindHint: "FOLDER" | "FILE" | "UNKNOWN";
}

export interface DriveScannedFile {
  id: string;
  name: string;
  mimeType: string;
  sizeBytes: number;
}

export interface DriveScannedSubfolder {
  id: string;
  name: string;
}

export interface DriveFolderScanResult {
  ok: boolean;
  files: DriveScannedFile[];
  subfolders: DriveScannedSubfolder[];
  error?: string;
}

export type FamilyDriveFolderRole = "ROOT" | "VIDEOS" | "STORIES" | "GAMES";

const DRIVE_FOLDER_MIME = "application/vnd.google-apps.folder";
const SAFE_DRIVE_ID_RE = /^[A-Za-z0-9_-]{10,100}$/;
const BARE_DRIVE_ID_RE = /^[A-Za-z0-9_-]{25,50}$/;

/**
 * Extracts a Google Drive file or folder ID from full URLs or bare IDs.
 * Supports:
 * - https://drive.google.com/drive/folders/<ID>
 * - https://drive.google.com/drive/u/0/folders/<ID>
 * - https://drive.google.com/file/d/<ID>/view
 * - https://drive.google.com/open?id=<ID>
 * - https://drive.google.com/uc?export=download&id=<ID>
 * - Bare 25..50 char Drive ID
 */
export function parseGoogleDriveIdFromInput(
  rawUrlOrId: string
): ParsedDriveId | null {
  if (!rawUrlOrId || typeof rawUrlOrId !== "string") {
    return null;
  }
  const trimmed = rawUrlOrId.trim();
  if (!trimmed) {
    return null;
  }

  if (BARE_DRIVE_ID_RE.test(trimmed)) {
    return { id: trimmed, kindHint: "UNKNOWN" };
  }

  const folderMatch = trimmed.match(
    /(?:drive|docs)\.google\.com\/(?:drive\/(?:u\/\d+\/)?)?folders\/([A-Za-z0-9_-]{10,100})/i
  );
  if (folderMatch && SAFE_DRIVE_ID_RE.test(folderMatch[1])) {
    return { id: folderMatch[1], kindHint: "FOLDER" };
  }

  const fileMatch = trimmed.match(
    /(?:drive|docs)\.google\.com\/(?:file|document|presentation|spreadsheets)\/d\/([A-Za-z0-9_-]{10,100})/i
  );
  if (fileMatch && SAFE_DRIVE_ID_RE.test(fileMatch[1])) {
    return { id: fileMatch[1], kindHint: "FILE" };
  }

  try {
    const withProto = /^https?:\/\//i.test(trimmed)
      ? trimmed
      : `https://${trimmed}`;
    const parsed = new URL(withProto);
    if (/(?:^|\.)google\.com$/i.test(parsed.hostname)) {
      const idParam = parsed.searchParams.get("id");
      if (idParam && SAFE_DRIVE_ID_RE.test(idParam)) {
        const kindHint = /\/uc$/i.test(parsed.pathname) ? "FILE" : "UNKNOWN";
        return { id: idParam, kindHint };
      }
    }
  } catch {
    // Fall through to null
  }

  return null;
}

export function buildGoogleDrivePublicDownloadUrl(driveFileId: string): string {
  return `https://drive.google.com/uc?export=download&id=${encodeURIComponent(
    driveFileId
  )}`;
}

export function buildDirectDriveMediaUrl(
  driveFileId: string,
  appOrigin: string
): string {
  const cleanOrigin = (appOrigin || "").trim().replace(/\/+$/, "");
  if (!cleanOrigin) {
    return buildGoogleDrivePublicDownloadUrl(driveFileId);
  }
  return `${cleanOrigin}/drive/v3/files/${encodeURIComponent(
    driveFileId
  )}?alt=media`;
}

export async function scanPublicDriveFolder(
  folderId: string,
  apiKey?: string,
  oauthAccessToken?: string | null
): Promise<DriveFolderScanResult> {
  if (!folderId || !SAFE_DRIVE_ID_RE.test(folderId)) {
    return {
      ok: false,
      files: [],
      subfolders: [],
      error: "invalid_folder_id",
    };
  }

  const trimmedKey = apiKey?.trim();
  const trimmedOAuth = oauthAccessToken?.trim();
  if (!trimmedKey && !trimmedOAuth) {
    return {
      ok: false,
      files: [],
      subfolders: [],
      error: "missing_google_drive_api_key",
    };
  }

  const files: DriveScannedFile[] = [];
  const subfolders: DriveScannedSubfolder[] = [];
  let pageToken: string | undefined;

  try {
    for (let page = 0; page < 3; page++) {
      const buildListUrl = (withApiKey: boolean) => {
        const url = new URL("https://www.googleapis.com/drive/v3/files");
        url.searchParams.set("q", `'${folderId}' in parents and trashed=false`);
        url.searchParams.set(
          "fields",
          "nextPageToken,files(id,name,mimeType,size)"
        );
        url.searchParams.set("pageSize", "200");
        url.searchParams.set("orderBy", "folder,name");
        url.searchParams.set("supportsAllDrives", "true");
        url.searchParams.set("includeItemsFromAllDrives", "true");
        if (withApiKey && trimmedKey) {
          url.searchParams.set("key", trimmedKey);
        }
        if (pageToken) {
          url.searchParams.set("pageToken", pageToken);
        }
        return url.toString();
      };

      let res: Response | null = null;
      if (trimmedOAuth) {
        res = await fetch(buildListUrl(false), {
          method: "GET",
          headers: {
            Accept: "application/json",
            Authorization: `Bearer ${trimmedOAuth}`,
          },
        });
        if (!res.ok && trimmedKey) {
          await res.body?.cancel().catch(() => {});
          res = null;
        }
      }

      if (!res && trimmedKey) {
        res = await fetch(buildListUrl(true), {
          method: "GET",
          headers: { Accept: "application/json" },
        });
      }

      if (!res) {
        return {
          ok: false,
          files: [],
          subfolders: [],
          error: "missing_google_drive_api_key",
        };
      }

      if (!res.ok) {
        await res.body?.cancel().catch(() => {});
        return {
          ok: false,
          files: [],
          subfolders: [],
          error: `drive_http_${res.status}`,
        };
      }

      const body = (await res.json()) as {
        nextPageToken?: string;
        files?: Array<{
          id?: string;
          name?: string;
          mimeType?: string;
          size?: string | number;
        }>;
      };

      for (const entry of body.files || []) {
        if (!entry.id || !SAFE_DRIVE_ID_RE.test(entry.id) || !entry.name) {
          continue;
        }
        const mimeType = entry.mimeType || "application/octet-stream";
        if (mimeType === DRIVE_FOLDER_MIME) {
          subfolders.push({ id: entry.id, name: entry.name.trim() });
        } else {
          files.push({
            id: entry.id,
            name: entry.name.trim(),
            mimeType,
            sizeBytes: Math.max(0, Number(entry.size) || 0),
          });
        }
      }

      if (!body.nextPageToken) {
        break;
      }
      pageToken = body.nextPageToken;
    }

    return { ok: true, files, subfolders };
  } catch (err) {
    return {
      ok: false,
      files: [],
      subfolders: [],
      error: err instanceof Error ? err.message : "drive_network_error",
    };
  }
}

function inferChannelKindFromFolderName(
  name: string,
  fallback: "VIDEOS" | "STORIES" | "GAMES"
): "VIDEOS" | "STORIES" | "GAMES" {
  const lower = name.toLowerCase();
  if (
    lower.includes("قصص") ||
    lower.includes("قصة") ||
    lower.includes("كتب") ||
    lower.includes("stor") ||
    lower.includes("book")
  ) {
    return "STORIES";
  }
  if (
    lower.includes("ألعاب") ||
    lower.includes("العاب") ||
    lower.includes("لعبة") ||
    lower.includes("game")
  ) {
    return "GAMES";
  }
  if (
    lower.includes("فيديو") ||
    lower.includes("مشاهد") ||
    lower.includes("قنوات") ||
    lower.includes("video") ||
    lower.includes("watch")
  ) {
    return "VIDEOS";
  }
  return fallback;
}

function classifyDriveFile(
  file: DriveScannedFile,
  channelKind: "VIDEOS" | "STORIES" | "GAMES"
): "VIDEO" | "STORY" | "GAME" | "CHANNEL_LOGO" | null {
  const mime = file.mimeType.toLowerCase();
  const lowerName = file.name.toLowerCase();

  if (
    mime.startsWith("image/") &&
    /^(logo|cover|icon|شعار|غلاف)\b/i.test(lowerName)
  ) {
    return "CHANNEL_LOGO";
  }

  if (
    mime.startsWith("video/") ||
    /\.(mp4|webm|m4v|mov|mkv)$/i.test(lowerName)
  ) {
    return "VIDEO";
  }

  if (
    mime === "application/pdf" ||
    /\.pdf$/i.test(lowerName) ||
    (channelKind === "STORIES" && mime.startsWith("image/"))
  ) {
    return "STORY";
  }

  if (
    mime === "text/html" ||
    mime === "application/zip" ||
    /\.(html|htm|zip)$/i.test(lowerName)
  ) {
    return "GAME";
  }

  if (channelKind === "VIDEOS" && mime === "application/octet-stream") {
    return "VIDEO";
  }

  return null;
}

function cleanDisplayTitle(fileName: string): string {
  const withoutExt = fileName.replace(/\.[A-Za-z0-9]{2,5}$/, "");
  const cleaned = withoutExt.replace(/[_]+/g, " ").replace(/\s+/g, " ").trim();
  return cleaned || fileName;
}

function defaultCoverForKind(
  kind: "VIDEOS" | "STORIES" | "GAMES" | "VIDEO" | "STORY" | "GAME"
): string {
  if (kind === "STORIES" || kind === "STORY") return "/assets/art/stories.jpg";
  if (kind === "GAMES" || kind === "GAME") return "/assets/art/drawing.jpg";
  return "/assets/art/nature.jpg";
}

async function upsertDriveChannel(
  db: D1Database,
  familyId: string,
  driveFolderId: string,
  channelKind: "VIDEOS" | "STORIES" | "GAMES",
  title: string,
  sortOrder: number
): Promise<string> {
  const existing = await db
    .prepare(
      `SELECT id FROM family_channels
       WHERE family_id = ?1 AND drive_folder_id = ?2 AND channel_kind = ?3
       LIMIT 1`
    )
    .bind(familyId, driveFolderId, channelKind)
    .first<{ id: string }>();

  if (existing) {
    await db
      .prepare(
        `UPDATE family_channels
         SET title = ?1, sort_order = ?2
         WHERE id = ?3 AND family_id = ?4`
      )
      .bind(title, sortOrder, existing.id, familyId)
      .run();
    return existing.id;
  }

  const channelId = randomId("fch");
  await db
    .prepare(
      `INSERT INTO family_channels (
        id, family_id, channel_kind, title, cover_url, drive_folder_id, sort_order, created_at
      ) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8)`
    )
    .bind(
      channelId,
      familyId,
      channelKind,
      title,
      defaultCoverForKind(channelKind),
      driveFolderId,
      sortOrder,
      nowIso()
    )
    .run();
  return channelId;
}

async function upsertDriveFileItems(
  db: D1Database,
  familyId: string,
  channelId: string,
  channelKind: "VIDEOS" | "STORIES" | "GAMES",
  files: DriveScannedFile[],
  useOAuthProxyLogo = false
): Promise<number> {
  let synced = 0;

  for (const file of files) {
    const itemKind = classifyDriveFile(file, channelKind);
    if (!itemKind) {
      continue;
    }

    if (itemKind === "CHANNEL_LOGO") {
      const logoUrl = useOAuthProxyLogo
        ? `/drive/v3/files/${encodeURIComponent(file.id)}?alt=media`
        : buildGoogleDrivePublicDownloadUrl(file.id);
      await db
        .prepare(
          "UPDATE family_channels SET cover_url = ?1 WHERE id = ?2 AND family_id = ?3"
        )
        .bind(logoUrl, channelId, familyId)
        .run();
    }

    const title = cleanDisplayTitle(file.name);
    const existing = await db
      .prepare(
        `SELECT id FROM family_items
         WHERE family_id = ?1 AND drive_file_id = ?2
         LIMIT 1`
      )
      .bind(familyId, file.id)
      .first<{ id: string }>();

    if (existing) {
      await db
        .prepare(
          `UPDATE family_items
           SET channel_id = ?1, item_kind = ?2, title = ?3, mime_type = ?4
           WHERE id = ?5 AND family_id = ?6`
        )
        .bind(channelId, itemKind, title, file.mimeType, existing.id, familyId)
        .run();
    } else {
      const itemId = randomId("fit");
      await db
        .prepare(
          `INSERT INTO family_items (
            id, family_id, channel_id, item_kind, title, category, cover_url,
            source_mode, drive_file_id, telegram_file_id, store_item_id,
            mime_type, duration_sec, payload_json, created_at
          ) VALUES (?1, ?2, ?3, ?4, ?5, 'مكتبة العائلة', ?6, 'GOOGLE_DRIVE', ?7, NULL, NULL, ?8, 0, ?9, ?10)`
        )
        .bind(
          itemId,
          familyId,
          channelId,
          itemKind,
          title,
          defaultCoverForKind(channelKind),
          file.id,
          file.mimeType,
          JSON.stringify({ sizeBytes: file.sizeBytes, originalName: file.name }),
          nowIso()
        )
        .run();
    }
    synced++;
  }

  return synced;
}

export async function syncFamilyDriveFolder(
  db: D1Database,
  familyId: string,
  folderId: string,
  role: FamilyDriveFolderRole,
  apiKey?: string,
  oauthAccessToken?: string | null
): Promise<{
  syncedChannels: number;
  syncedItems: number;
  folderSaved: boolean;
  error?: string;
}> {
  if (!SAFE_DRIVE_ID_RE.test(folderId)) {
    return { syncedChannels: 0, syncedItems: 0, folderSaved: false, error: "invalid_folder_id" };
  }

  const colMap: Record<FamilyDriveFolderRole, string> = {
    ROOT: "drive_root_folder_id",
    VIDEOS: "drive_videos_folder_id",
    STORIES: "drive_stories_folder_id",
    GAMES: "drive_games_folder_id",
  };
  const col = colMap[role];
  const updateRes = await db
    .prepare(
      `UPDATE families SET ${col} = ?1, updated_at = ?2 WHERE id = ?3`
    )
    .bind(folderId, nowIso(), familyId)
    .run();

  const folderSaved = (updateRes.meta?.changes ?? 1) > 0;
  if (!folderSaved) {
    return { syncedChannels: 0, syncedItems: 0, folderSaved: false };
  }

  const topScan = await scanPublicDriveFolder(folderId, apiKey, oauthAccessToken);
  if (!topScan.ok) {
    return {
      syncedChannels: 0,
      syncedItems: 0,
      folderSaved: true,
      ...(topScan.error && topScan.error !== "missing_google_drive_api_key"
        ? { error: topScan.error }
        : {}),
    };
  }

  const useOAuthProxyLogo = Boolean(oauthAccessToken?.trim());
  let syncedChannels = 0;
  let syncedItems = 0;
  const baseKind: "VIDEOS" | "STORIES" | "GAMES" =
    role === "ROOT" ? "VIDEOS" : role;
  const defaultTitleMap: Record<FamilyDriveFolderRole, string> = {
    ROOT: "مجلد العائلة الرئيسي",
    VIDEOS: "فيديوهات العائلة",
    STORIES: "قصص العائلة",
    GAMES: "ألعاب العائلة",
  };

  if (topScan.files.length > 0) {
    const topChannelId = await upsertDriveChannel(
      db,
      familyId,
      folderId,
      baseKind,
      defaultTitleMap[role],
      0
    );
    syncedChannels++;
    syncedItems += await upsertDriveFileItems(
      db,
      familyId,
      topChannelId,
      baseKind,
      topScan.files,
      useOAuthProxyLogo
    );
  }

  const maxSubfolders = Math.min(topScan.subfolders.length, 12);
  for (let i = 0; i < maxSubfolders; i++) {
    const sub = topScan.subfolders[i];
    const subKind =
      role === "ROOT"
        ? inferChannelKindFromFolderName(sub.name, "VIDEOS")
        : role;
    const channelId = await upsertDriveChannel(
      db,
      familyId,
      sub.id,
      subKind,
      sub.name,
      i + 1
    );
    syncedChannels++;

    const subScan = await scanPublicDriveFolder(sub.id, apiKey, oauthAccessToken);
    if (subScan.ok && subScan.files.length > 0) {
      syncedItems += await upsertDriveFileItems(
        db,
        familyId,
        channelId,
        subKind,
        subScan.files,
        useOAuthProxyLogo
      );
    }
  }

  return { syncedChannels, syncedItems, folderSaved: true };
}
