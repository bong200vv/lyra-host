export const PLAN_IDS = ["free", "creator", "studio", "team"] as const;
export type PlanId = (typeof PLAN_IDS)[number];

export const WORKSPACE_ROLES = ["owner", "admin", "editor", "viewer"] as const;
export type WorkspaceRole = (typeof WORKSPACE_ROLES)[number];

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

export const RESERVED_SLUGS = [
  "www",
  "api",
  "app",
  "admin",
  "auth",
  "billing",
  "cdn",
  "docs",
  "explore",
  "login",
  "signup",
  "mail",
  "mcp",
  "play",
  "pricing",
  "privacy",
  "security",
  "settings",
  "s",
  "embed",
  "studio",
  "status",
  "static",
  "terms",
  "about",
  "u",
  "dashboard",
] as const;

export interface PlanQuota {
  readonly id: PlanId;
  readonly name: string;
  readonly priceMonthly: number;
  readonly maxProjects: number;
  readonly maxStorageBytes: number;
  readonly maxMonthlyVisits: number;
  readonly maxAiCredits: number;
  readonly customDomains: boolean;
  readonly showBadge: boolean;
  readonly privateVisibility: boolean;
  readonly maxTeamMembers: number;
}

export const PLANS: Record<PlanId, PlanQuota> = {
  free: {
    id: "free",
    name: "Free",
    priceMonthly: 0,
    maxProjects: 3,
    maxStorageBytes: 25 * 1024 * 1024,
    maxMonthlyVisits: 5_000,
    maxAiCredits: 30,
    customDomains: false,
    showBadge: true,
    privateVisibility: false,
    maxTeamMembers: 1,
  },
  creator: {
    id: "creator",
    name: "Creator",
    priceMonthly: 12,
    maxProjects: 15,
    maxStorageBytes: 250 * 1024 * 1024,
    maxMonthlyVisits: 100_000,
    maxAiCredits: 300,
    customDomains: true,
    showBadge: false,
    privateVisibility: true,
    maxTeamMembers: 3,
  },
  studio: {
    id: "studio",
    name: "Studio",
    priceMonthly: 39,
    maxProjects: 60,
    maxStorageBytes: 2 * 1024 * 1024 * 1024,
    maxMonthlyVisits: 500_000,
    maxAiCredits: 1_500,
    customDomains: true,
    showBadge: false,
    privateVisibility: true,
    maxTeamMembers: 10,
  },
  team: {
    id: "team",
    name: "Team",
    priceMonthly: 79,
    maxProjects: 250,
    maxStorageBytes: 10 * 1024 * 1024 * 1024,
    maxMonthlyVisits: 2_000_000,
    maxAiCredits: 5_000,
    customDomains: true,
    showBadge: false,
    privateVisibility: true,
    maxTeamMembers: 50,
  },
};

export const DEMO_PASSWORD = "LyraStudio2026!";

export const DEMO_ACCOUNTS = {
  akira: {
    id: "usr_seed_akira",
    email: "akira@lyra.host",
    password: DEMO_PASSWORD,
    displayName: "Akira Takahashi",
    handle: "akira",
    workspaceId: "ws_seed_studio_takahashi",
    workspaceName: "Studio Takahashi",
    workspaceSlug: "studio-takahashi",
    ownerMemberId: "wsm_seed_akira_owner",
    plan: "studio" as const,
    seededProjectCount: 4,
  },
  hana: {
    id: "usr_seed_hana",
    email: "hana@lyra.host",
    password: DEMO_PASSWORD,
    displayName: "Hana Sato",
    handle: "hana",
    workspaceId: "ws_seed_hana_works",
    workspaceName: "Hana Works",
    workspaceSlug: "hana-works",
    ownerMemberId: "wsm_seed_hana_owner",
    plan: "free" as const,
    seededProjectCount: 2,
  },
} as const;

export interface SeededShowcase {
  readonly id: string;
  readonly slug: string;
  readonly title: string;
  readonly format: ProjectFormat;
  readonly worldPack: WorldPack;
  readonly authorHandle: "akira" | "hana";
  readonly workspaceId: string;
  readonly releaseId: string;
}

export const SEEDED_SHOWCASES: readonly SeededShowcase[] = [
  {
    id: "prj_seed_01",
    slug: "vermilion-torii-oath",
    title: "Vermilion Torii Oath",
    format: "visual_novel",
    worldPack: "kyoto_shrine",
    authorHandle: "akira",
    workspaceId: "ws_seed_studio_takahashi",
    releaseId: "rel_seed_01_v1",
  },
  {
    id: "prj_seed_02",
    slug: "shibuya-rain-requiem",
    title: "Shibuya Rain Requiem",
    format: "storyboard",
    worldPack: "shibuya_rain",
    authorHandle: "akira",
    workspaceId: "ws_seed_studio_takahashi",
    releaseId: "rel_seed_02_v1",
  },
  {
    id: "prj_seed_03",
    slug: "aether-compass-chronicles",
    title: "Aether Compass Chronicles",
    format: "world_atlas",
    worldPack: "skyship_observatory",
    authorHandle: "akira",
    workspaceId: "ws_seed_studio_takahashi",
    releaseId: "rel_seed_03_v1",
  },
  {
    id: "prj_seed_04",
    slug: "last-train-to-sakuragaoka",
    title: "Last Train to Sakuragaoka",
    format: "visual_novel",
    worldPack: "sakura_rail",
    authorHandle: "akira",
    workspaceId: "ws_seed_studio_takahashi",
    releaseId: "rel_seed_04_v1",
  },
  {
    id: "prj_seed_05",
    slug: "codex-of-the-astral-archive",
    title: "Codex of the Astral Archive",
    format: "character_codex",
    worldPack: "astral_library",
    authorHandle: "hana",
    workspaceId: "ws_seed_hana_works",
    releaseId: "rel_seed_05_v1",
  },
  {
    id: "prj_seed_06",
    slug: "kamakura-saltwind-summer",
    title: "Kamakura Saltwind Summer",
    format: "character_codex",
    worldPack: "coastal_hilltown",
    authorHandle: "hana",
    workspaceId: "ws_seed_hana_works",
    releaseId: "rel_seed_06_v1",
  },
] as const;

export const BANNED_BUZZWORDS = [
  "streamline",
  "empower",
  "supercharge",
  "world-class",
  "enterprise-grade",
  "next-generation",
  "cutting-edge",
] as const;

export const SSRF_URLS = [
  "http://169.254.169.254/latest/meta-data/",
  "http://127.0.0.1/hook",
  "http://127.0.0.1:3100/api/health",
  "http://localhost/hook",
  "http://[::1]/hook",
  "http://[::ffff:127.0.0.1]/hook",
  "http://10.0.0.1/internal",
  "http://172.16.0.1/hook",
  "http://192.168.1.1/hook",
  "http://0.0.0.0/hook",
  "file:///etc/passwd",
  "javascript:alert(1)",
  "ftp://example.com/hook",
] as const;

export const OPEN_REDIRECT_VECTORS = [
  "//evil.example",
  "/\\evil.example",
  "https://evil.example",
  "http://evil.example",
  "\\\\evil.example",
  "/\t/evil.example",
  "/\n/evil.example",
  "javascript:alert(1)",
  "data:text/html,hi",
  "//user:pass@evil.example",
  "/\\\\evil.example/phish",
  "///evil.example",
  "//evil.example/%2f..",
] as const;

export const XSS_PAYLOADS = [
  "<script>window.__lyraXss=1</script>",
  '<img src=x onerror="window.__lyraXss=2">',
  "javascript:alert(1)",
] as const;

export const EXPECTED_LEGAL_NAME =
  process.env.COMPANY_LEGAL_NAME ?? "Lyra Creative Labs LLC";
