export interface Env {
  DB: D1Database;
  AI: Ai;
  ASSETS: Fetcher;

  BOT_USERNAME: string;
  PLATFORM_OWNER_TELEGRAM_ID: string;
  OFFICIAL_STORE_VIDEOS_FOLDER_ID: string;
  OFFICIAL_STORE_INDEX_FOLDER_ID: string;

  TELEGRAM_BOT_TOKEN: string;
  TELEGRAM_WEBHOOK_SECRET: string;
  GOOGLE_DRIVE_API_KEY?: string;
  GOOGLE_OAUTH_CLIENT_ID?: string;
  GOOGLE_OAUTH_CLIENT_SECRET?: string;
  GITHUB_REPO?: string;
}

export type StoreItemKind =
  | "GAME"
  | "STORY"
  | "VIDEO_CHANNEL"
  | "VIDEO"
  | "TASK_PACK";

export type ShareReviewStatus =
  | "PRIVATE"
  | "PENDING_STORE"
  | "APPROVED"
  | "REJECTED";

export type FamilyPermissionLevel = "OWNER" | "FULL" | "CONTENT" | "MONITOR";
export type FamilyMemberRole = "OWNER" | "CO_PARENT";

export interface FamilyMemberProfile {
  telegramUserId: string;
  displayName: string;
  relationLabel: string;
  role: FamilyMemberRole;
  permissionLevel: FamilyPermissionLevel;
  isFamilyOwner: boolean;
  lastActiveAt: string | null;
}

export interface FamilyMemberSummary {
  telegramUserId: string;
  displayName: string;
  relationLabel: string;
  role: FamilyMemberRole;
  permissionLevel: FamilyPermissionLevel;
  lastActiveAt: string | null;
}

export interface FamilyInviteSummary {
  inviteToken: string;
  inviteUrl: string;
  relationLabel: string;
  permissionLevel: Exclude<FamilyPermissionLevel, "OWNER">;
  expiresAt: string;
}

export type PlaceKey = "watch" | "stories" | "games" | "seeds" | "channels";

export interface ChildPlaces {
  watch: boolean;
  stories: boolean;
  games: boolean;
  seeds: boolean;
  channels: boolean;
}

export type TaskIconKey = "bed" | "book" | "help" | "care" | "tidy" | "pray" | "water";
export type WeekdayKey = "sat" | "sun" | "mon" | "tue" | "wed" | "thu" | "fri";

export interface ChildTaskDef {
  id: string;
  title: string;
  icon: TaskIconKey;
  days: WeekdayKey[];
}

export interface ChildRules {
  quota_min: {
    day: number;
    week: number;
  };
  windows: Partial<Record<WeekdayKey, Array<[string, string]>>>;
  quiet_mode?: boolean;
}

export interface ChildMessage {
  id: string;
  text: string;
  at: string;
  until: string | null;
}

export interface ChildConfigPayload {
  v: 1;
  id: string;
  name: string;
  color: string;
  updated: string;
  places: ChildPlaces;
  tasks: ChildTaskDef[];
  confirmed: Record<string, string[]>;
  packs: Array<{
    id: string;
    title?: string;
    kind?: StoreItemKind;
    manifest: string;
    file: string;
  }>;
  rules: ChildRules;
  messages: ChildMessage[];
  paired: boolean;
  devices: string[];
  // Extended rich catalog for Kid PWA offline-first experience
  catalog?: {
    videos: Array<{
      id: string;
      title: string;
      channelTitle: string;
      category: string;
      coverUrl: string;
      streamUrl: string;
      durationSec: number;
    }>;
    stories: Array<{
      id: string;
      title: string;
      subtitle: string;
      category: string;
      coverUrl: string;
      pages: Array<{ img: string; text: string }>;
      pdfUrl?: string;
    }>;
    games: Array<{
      id: string;
      slug: string;
      title: string;
      subtitle: string;
      category: string;
      ageRange: string;
      coverUrl: string;
      config: Record<string, unknown>;
    }>;
  };
}

export const TASK_ICON_META: Record<TaskIconKey, { labelAr: string; assetPath: string }> = {
  bed: { labelAr: "ترتيب السرير", assetPath: "/assets/tasks/bed.png" },
  pray: { labelAr: "الصلاة والأذكار", assetPath: "/assets/tasks/pray.png" },
  book: { labelAr: "قراءة ومطالعة", assetPath: "/assets/tasks/book.png" },
  tidy: { labelAr: "ترتيب الغرفة والألعاب", assetPath: "/assets/tasks/tidy.png" },
  help: { labelAr: "مساعدة الأهل", assetPath: "/assets/tasks/help.png" },
  water: { labelAr: "سقي النبات والعناية", assetPath: "/assets/tasks/water.png" },
  care: { labelAr: "النظافة الشخصية", assetPath: "/assets/tasks/care.png" },
};

export const CHILD_PROFILE_COLORS = [
  "#FF7A9C",
  "#46D3B4",
  "#5BB8FF",
  "#FFC94A",
  "#E07A5F",
] as const;
