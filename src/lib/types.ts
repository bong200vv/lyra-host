// ── Canonical Enum Tuples & Union Types ──────────────────────────────────────

export const PLAN_IDS = ["free", "creator", "studio", "team"] as const;
export type PlanId = (typeof PLAN_IDS)[number];

export const WORKSPACE_ROLES = ["owner", "admin", "editor", "viewer"] as const;
export type WorkspaceRole = (typeof WORKSPACE_ROLES)[number];

export const WORKSPACE_ROLE_RANK: Readonly<Record<WorkspaceRole, number>> = {
  viewer: 1,
  editor: 2,
  admin: 3,
  owner: 4,
};

export const AVATAR_PALETTES = [
  "vermilion",
  "aizome",
  "jade",
  "amber",
  "slate",
] as const;
export type AvatarPalette = (typeof AVATAR_PALETTES)[number];

export const PROJECT_FORMATS = [
  "visual_novel",
  "character_codex",
  "storyboard",
  "world_atlas",
] as const;
export type ProjectFormat = (typeof PROJECT_FORMATS)[number];

export const WORLD_PACKS = [
  "kyoto_shrine",
  "shibuya_rain",
  "skyship_observatory",
  "sakura_rail",
  "astral_library",
  "coastal_hilltown",
] as const;
export type WorldPack = (typeof WORLD_PACKS)[number];

export const TIME_OF_DAYS = ["dawn", "day", "dusk", "night"] as const;
export type TimeOfDay = (typeof TIME_OF_DAYS)[number];

export const ATMOSPHERES = [
  "none",
  "sakura",
  "rain",
  "speedlines",
  "embers",
  "starlight",
] as const;
export type Atmosphere = (typeof ATMOSPHERES)[number];

export const EMOTIONS = [
  "calm",
  "determined",
  "surprised",
  "smiling",
  "pensive",
] as const;
export type Emotion = (typeof EMOTIONS)[number];

export const SPEAKER_POSITIONS = ["left", "center", "right"] as const;
export type SpeakerPosition = (typeof SPEAKER_POSITIONS)[number];

export const HAIR_STYLES = [
  "short_spiky",
  "long_flowing",
  "bob_cut",
  "twin_tails",
  "ponytail",
] as const;
export type HairStyle = (typeof HAIR_STYLES)[number];

export const OUTFIT_STYLES = [
  "academy",
  "shrine",
  "cyber_coat",
  "aviator",
  "streetwear",
] as const;
export type OutfitStyle = (typeof OUTFIT_STYLES)[number];

export const VISIBILITIES = [
  "public",
  "unlisted",
  "private",
  "password",
  "email_gate",
] as const;
export type Visibility = (typeof VISIBILITIES)[number];

export const PROJECT_STATUSES = ["draft", "published", "paused"] as const;
export type ProjectStatus = (typeof PROJECT_STATUSES)[number];

export const RELEASE_STATUSES = [
  "building",
  "live",
  "superseded",
  "failed",
] as const;
export type ReleaseStatus = (typeof RELEASE_STATUSES)[number];

export const DEPLOY_LOG_LEVELS = ["info", "warn", "error"] as const;
export type DeployLogLevel = (typeof DEPLOY_LOG_LEVELS)[number];

export const CUSTOM_DOMAIN_STATUSES = ["pending", "verified", "error"] as const;
export type CustomDomainStatus = (typeof CUSTOM_DOMAIN_STATUSES)[number];

export const SSL_STATUSES = ["pending", "active"] as const;
export type SslStatus = (typeof SSL_STATUSES)[number];

export const ANALYTICS_EVENT_TYPES = [
  "pageview",
  "scene_view",
  "choice_click",
  "embed_view",
] as const;
export type AnalyticsEventType = (typeof ANALYTICS_EVENT_TYPES)[number];

export const REACTION_KINDS = ["applause", "spark", "bookmark"] as const;
export type ReactionKind = (typeof REACTION_KINDS)[number];

export const STORAGE_DRIVERS = ["local", "s3"] as const;
export type StorageDriver = (typeof STORAGE_DRIVERS)[number];

export const API_KEY_SCOPES = [
  "projects:read",
  "projects:write",
  "publish:write",
  "domains:write",
  "analytics:read",
  "webhooks:write",
] as const;
export type ApiKeyScope = (typeof API_KEY_SCOPES)[number];

export const WEBHOOK_EVENT_TYPES = [
  "release.published",
  "release.rolled_back",
  "release.failed",
  "lead.captured",
  "project.created",
  "project.deleted",
  "quota.threshold",
] as const;
export type WebhookEventType = (typeof WEBHOOK_EVENT_TYPES)[number];

// ── Structured JSON Column Payloads ──────────────────────────────────────────

export interface SceneChoice {
  id: string;
  label: string;
  targetSceneId: string | null;
}

export interface CharacterStat {
  label: string;
  value: number;
}

export interface CharacterAppearance {
  name: string;
  hairStyle: HairStyle;
  hairColor: string;
  eyeColor: string;
  accentColor: string;
  outfitStyle: OutfitStyle;
  defaultEmotion?: Emotion;
}

export interface CustomDomainDiagnostics {
  checkedAt: string;
  cnameExpected: string;
  cnameObserved?: string | null;
  cnameValid: boolean;
  txtHost: string;
  txtExpected: string;
  txtObserved?: string | null;
  txtValid: boolean;
  caaValid: boolean;
  issues: string[];
}

export interface SnapshotAuthor {
  id: string;
  displayName: string;
  handle: string;
  avatarPalette: string;
}

export interface SnapshotScene {
  id: string;
  orderIndex: number;
  title: string;
  worldPack: WorldPack;
  timeOfDay: TimeOfDay;
  atmosphere: Atmosphere;
  speakerName: string;
  speakerCharacterId: string | null;
  speakerEmotion: Emotion;
  speakerPosition: SpeakerPosition;
  narration: string;
  dialogue: string;
  choices: SceneChoice[];
  cameraNote: string;
}

export interface SnapshotCharacter {
  id: string;
  name: string;
  epithet: string;
  japaneseName: string;
  role: string;
  bio: string;
  hairStyle: HairStyle;
  hairColor: string;
  eyeColor: string;
  accentColor: string;
  outfitStyle: OutfitStyle;
  defaultEmotion: Emotion;
  stats: CharacterStat[];
}

export interface SnapshotProjectMeta {
  id: string;
  slug: string;
  title: string;
  tagline: string;
  description: string;
  format: ProjectFormat;
  genre: string;
  tags: string[];
  coverWorldPack: WorldPack;
  coverAccent: string;
  allowEmbed: boolean;
  allowFork: boolean;
  author: SnapshotAuthor;
}

export interface ReleaseSnapshot {
  schemaVersion: 1;
  versionNumber: number;
  publishedAt: string;
  project: SnapshotProjectMeta;
  scenes: SnapshotScene[];
  characters: SnapshotCharacter[];
  studioMetadata: {
    sceneCount: number;
    characterCount: number;
    worldPacksUsed: WorldPack[];
  };
}

// ── Auth, Workspace, Plan & Slug DTOs ────────────────────────────────────────

/** Authenticated user payload — never includes passwordHash. */
export interface PublicUser {
  id: string;
  email: string;
  displayName: string;
  handle: string;
  bio: string;
  avatarPalette: string;
  createdAt: string;
  updatedAt: string;
}

/** Public-facing creator summary — omits email and passwordHash. */
export interface CreatorProfileSummary {
  id: string;
  displayName: string;
  handle: string;
  bio: string;
  avatarPalette: string;
  createdAt: string;
}

export interface WorkspaceRecord {
  id: string;
  name: string;
  slug: string;
  ownerId: string;
  plan: PlanId;
  monthlyVisitsUsed: number;
  storageBytesUsed: number;
  aiCreditsUsed: number;
  spendingCapCents: number;
  createdAt: string;
  updatedAt: string;
}

export interface WorkspaceSummary extends WorkspaceRecord {
  role: WorkspaceRole;
}

export interface WorkspaceMemberWithUser {
  id: string;
  workspaceId: string;
  userId: string | null;
  role: WorkspaceRole;
  invitedEmail: string | null;
  status: "active" | "invited";
  createdAt: string;
  user: PublicUser | null;
}

export interface SessionContext {
  sessionId: string;
  user: PublicUser;
  workspace: WorkspaceSummary;
  role: WorkspaceRole;
  workspaces: WorkspaceSummary[];
}

export interface PlanConfig {
  id: PlanId;
  name: string;
  tagline: string;
  priceMonthly: number;
  maxProjects: number;
  maxStorageBytes: number;
  maxMonthlyVisits: number;
  maxAiCredits: number;
  customDomains: boolean;
  showBadge: boolean;
  privateVisibility: boolean;
  maxTeamMembers: number;
}

export interface QuotaCheckResult {
  allowed: boolean;
  limit: number;
  used: number;
  remaining: number;
  reason?: string;
}

export interface SlugValidationResult {
  valid: boolean;
  normalized: string;
  error?: string;
  code?: "INVALID_FORMAT" | "RESERVED_SLUG";
}
