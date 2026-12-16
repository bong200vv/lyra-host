import { index, integer, sqliteTable, text, uniqueIndex } from "drizzle-orm/sqlite-core";
import type {
  AnalyticsEventType,
  Atmosphere,
  CustomDomainStatus,
  DeployLogLevel,
  Emotion,
  HairStyle,
  OutfitStyle,
  PlanId,
  ProjectFormat,
  ProjectStatus,
  ReactionKind,
  ReleaseStatus,
  SpeakerPosition,
  SslStatus,
  TimeOfDay,
  Visibility,
  WorkspaceRole,
  WorldPack,
} from "@/lib/types";

export const users = sqliteTable("users", {
  id: text("id").primaryKey(),
  email: text("email").notNull().unique(),
  passwordHash: text("password_hash").notNull(),
  displayName: text("display_name").notNull(),
  handle: text("handle").notNull().unique(),
  bio: text("bio").notNull().default(""),
  avatarPalette: text("avatar_palette").notNull().default("vermilion"),
  createdAt: text("created_at").notNull(),
  updatedAt: text("updated_at").notNull(),
});

export const sessions = sqliteTable(
  "sessions",
  {
    id: text("id").primaryKey(),
    userId: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    tokenHash: text("token_hash").notNull().unique(),
    expiresAt: text("expires_at").notNull(),
    createdAt: text("created_at").notNull(),
  },
  (table) => [
    index("idx_sessions_user_id").on(table.userId),
    index("idx_sessions_expires_at").on(table.expiresAt),
  ],
);

export const workspaces = sqliteTable(
  "workspaces",
  {
    id: text("id").primaryKey(),
    name: text("name").notNull(),
    slug: text("slug").notNull().unique(),
    ownerId: text("owner_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    plan: text("plan").$type<PlanId>().notNull().default("free"),
    monthlyVisitsUsed: integer("monthly_visits_used").notNull().default(0),
    storageBytesUsed: integer("storage_bytes_used").notNull().default(0),
    aiCreditsUsed: integer("ai_credits_used").notNull().default(0),
    spendingCapCents: integer("spending_cap_cents").notNull().default(0),
    createdAt: text("created_at").notNull(),
    updatedAt: text("updated_at").notNull(),
  },
  (table) => [index("idx_workspaces_owner_id").on(table.ownerId)],
);

export const workspaceMembers = sqliteTable(
  "workspace_members",
  {
    id: text("id").primaryKey(),
    workspaceId: text("workspace_id")
      .notNull()
      .references(() => workspaces.id, { onDelete: "cascade" }),
    userId: text("user_id").references(() => users.id, { onDelete: "cascade" }),
    role: text("role").$type<WorkspaceRole>().notNull().default("viewer"),
    invitedEmail: text("invited_email"),
    createdAt: text("created_at").notNull(),
  },
  (table) => [
    uniqueIndex("uidx_workspace_members_ws_user").on(
      table.workspaceId,
      table.userId,
    ),
    index("idx_workspace_members_user_id").on(table.userId),
    index("idx_workspace_members_ws_email").on(
      table.workspaceId,
      table.invitedEmail,
    ),
  ],
);

export const projects = sqliteTable(
  "projects",
  {
    id: text("id").primaryKey(),
    workspaceId: text("workspace_id")
      .notNull()
      .references(() => workspaces.id, { onDelete: "cascade" }),
    authorId: text("author_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    title: text("title").notNull(),
    slug: text("slug").notNull().unique(),
    tagline: text("tagline").notNull().default(""),
    description: text("description").notNull().default(""),
    format: text("format").$type<ProjectFormat>().notNull().default("visual_novel"),
    genre: text("genre").notNull().default("Fantasy"),
    tagsJson: text("tags_json").notNull().default("[]"),
    coverWorldPack: text("cover_world_pack")
      .$type<WorldPack>()
      .notNull()
      .default("kyoto_shrine"),
    coverAccent: text("cover_accent").notNull().default("#c50516"),
    visibility: text("visibility").$type<Visibility>().notNull().default("public"),
    accessPasswordHash: text("access_password_hash"),
    status: text("status").$type<ProjectStatus>().notNull().default("draft"),
    activeReleaseId: text("active_release_id"),
    forkedFromProjectId: text("forked_from_project_id"),
    allowEmbed: integer("allow_embed").notNull().default(1),
    allowFork: integer("allow_fork").notNull().default(1),
    viewCount: integer("view_count").notNull().default(0),
    reactionCount: integer("reaction_count").notNull().default(0),
    createdAt: text("created_at").notNull(),
    updatedAt: text("updated_at").notNull(),
  },
  (table) => [
    index("idx_projects_workspace_id").on(table.workspaceId),
    index("idx_projects_author_id").on(table.authorId),
    index("idx_projects_visibility_status").on(table.visibility, table.status),
    index("idx_projects_format").on(table.format),
    index("idx_projects_active_release_id").on(table.activeReleaseId),
  ],
);

export const scenes = sqliteTable(
  "scenes",
  {
    id: text("id").primaryKey(),
    projectId: text("project_id")
      .notNull()
      .references(() => projects.id, { onDelete: "cascade" }),
    orderIndex: integer("order_index").notNull().default(0),
    title: text("title").notNull(),
    worldPack: text("world_pack")
      .$type<WorldPack>()
      .notNull()
      .default("kyoto_shrine"),
    timeOfDay: text("time_of_day").$type<TimeOfDay>().notNull().default("dusk"),
    atmosphere: text("atmosphere").$type<Atmosphere>().notNull().default("none"),
    speakerName: text("speaker_name").notNull().default(""),
    speakerCharacterId: text("speaker_character_id"),
    speakerEmotion: text("speaker_emotion")
      .$type<Emotion>()
      .notNull()
      .default("calm"),
    speakerPosition: text("speaker_position")
      .$type<SpeakerPosition>()
      .notNull()
      .default("center"),
    narration: text("narration").notNull().default(""),
    dialogue: text("dialogue").notNull().default(""),
    choicesJson: text("choices_json").notNull().default("[]"),
    cameraNote: text("camera_note").notNull().default(""),
    createdAt: text("created_at").notNull(),
    updatedAt: text("updated_at").notNull(),
  },
  (table) => [
    index("idx_scenes_project_order").on(table.projectId, table.orderIndex),
  ],
);

export const characters = sqliteTable(
  "characters",
  {
    id: text("id").primaryKey(),
    projectId: text("project_id")
      .notNull()
      .references(() => projects.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    epithet: text("epithet").notNull().default(""),
    japaneseName: text("japanese_name").notNull().default(""),
    role: text("role").notNull().default("Protagonist"),
    bio: text("bio").notNull().default(""),
    hairStyle: text("hair_style")
      .$type<HairStyle>()
      .notNull()
      .default("short_spiky"),
    hairColor: text("hair_color").notNull().default("#1f2430"),
    eyeColor: text("eye_color").notNull().default("#c50516"),
    accentColor: text("accent_color").notNull().default("#c50516"),
    outfitStyle: text("outfit_style")
      .$type<OutfitStyle>()
      .notNull()
      .default("academy"),
    defaultEmotion: text("default_emotion")
      .$type<Emotion>()
      .notNull()
      .default("calm"),
    statsJson: text("stats_json").notNull().default("[]"),
    createdAt: text("created_at").notNull(),
    updatedAt: text("updated_at").notNull(),
  },
  (table) => [index("idx_characters_project_id").on(table.projectId)],
);

export const releases = sqliteTable(
  "releases",
  {
    id: text("id").primaryKey(),
    projectId: text("project_id")
      .notNull()
      .references(() => projects.id, { onDelete: "cascade" }),
    versionNumber: integer("version_number").notNull(),
    commitMessage: text("commit_message").notNull().default("Initial release"),
    snapshotJson: text("snapshot_json").notNull(),
    assetHash: text("asset_hash").notNull(),
    sizeBytes: integer("size_bytes").notNull().default(0),
    status: text("status").$type<ReleaseStatus>().notNull().default("live"),
    publishedById: text("published_by_id").references(() => users.id, {
      onDelete: "set null",
    }),
    createdAt: text("created_at").notNull(),
  },
  (table) => [
    uniqueIndex("uidx_releases_project_version").on(
      table.projectId,
      table.versionNumber,
    ),
    index("idx_releases_project_status").on(table.projectId, table.status),
  ],
);

export const deployLogs = sqliteTable(
  "deploy_logs",
  {
    id: text("id").primaryKey(),
    releaseId: text("release_id")
      .notNull()
      .references(() => releases.id, { onDelete: "cascade" }),
    projectId: text("project_id")
      .notNull()
      .references(() => projects.id, { onDelete: "cascade" }),
    level: text("level").$type<DeployLogLevel>().notNull().default("info"),
    step: text("step").notNull(),
    message: text("message").notNull(),
    createdAt: text("created_at").notNull(),
  },
  (table) => [
    index("idx_deploy_logs_release_created").on(table.releaseId, table.createdAt),
    index("idx_deploy_logs_project_created").on(table.projectId, table.createdAt),
  ],
);

export const customDomains = sqliteTable(
  "custom_domains",
  {
    id: text("id").primaryKey(),
    projectId: text("project_id")
      .notNull()
      .references(() => projects.id, { onDelete: "cascade" }),
    workspaceId: text("workspace_id")
      .notNull()
      .references(() => workspaces.id, { onDelete: "cascade" }),
    hostname: text("hostname").notNull().unique(),
    verificationToken: text("verification_token").notNull(),
    status: text("status")
      .$type<CustomDomainStatus>()
      .notNull()
      .default("pending"),
    sslStatus: text("ssl_status").$type<SslStatus>().notNull().default("pending"),
    lastCheckedAt: text("last_checked_at"),
    diagnosticsJson: text("diagnostics_json"),
    createdAt: text("created_at").notNull(),
  },
  (table) => [
    index("idx_custom_domains_project_id").on(table.projectId),
    index("idx_custom_domains_workspace_id").on(table.workspaceId),
  ],
);

export const analyticsEvents = sqliteTable(
  "analytics_events",
  {
    id: text("id").primaryKey(),
    projectId: text("project_id")
      .notNull()
      .references(() => projects.id, { onDelete: "cascade" }),
    releaseId: text("release_id"),
    eventType: text("event_type").$type<AnalyticsEventType>().notNull(),
    sceneId: text("scene_id"),
    visitorHash: text("visitor_hash").notNull(),
    referrer: text("referrer").notNull().default(""),
    utmSource: text("utm_source").notNull().default(""),
    country: text("country").notNull().default(""),
    createdAt: text("created_at").notNull(),
  },
  (table) => [
    index("idx_analytics_project_created").on(table.projectId, table.createdAt),
    index("idx_analytics_project_type").on(table.projectId, table.eventType),
    index("idx_analytics_project_visitor").on(table.projectId, table.visitorHash),
  ],
);

export const leadCaptures = sqliteTable(
  "lead_captures",
  {
    id: text("id").primaryKey(),
    projectId: text("project_id")
      .notNull()
      .references(() => projects.id, { onDelete: "cascade" }),
    email: text("email").notNull(),
    note: text("note").notNull().default(""),
    createdAt: text("created_at").notNull(),
  },
  (table) => [
    index("idx_lead_captures_project_created").on(
      table.projectId,
      table.createdAt,
    ),
    index("idx_lead_captures_project_email").on(table.projectId, table.email),
  ],
);

export const reactions = sqliteTable(
  "reactions",
  {
    id: text("id").primaryKey(),
    projectId: text("project_id")
      .notNull()
      .references(() => projects.id, { onDelete: "cascade" }),
    visitorHash: text("visitor_hash").notNull(),
    kind: text("kind").$type<ReactionKind>().notNull().default("applause"),
    comment: text("comment").notNull().default(""),
    createdAt: text("created_at").notNull(),
  },
  (table) => [
    index("idx_reactions_project_created").on(table.projectId, table.createdAt),
    index("idx_reactions_project_visitor_kind").on(
      table.projectId,
      table.visitorHash,
      table.kind,
    ),
  ],
);

export const apiKeys = sqliteTable(
  "api_keys",
  {
    id: text("id").primaryKey(),
    workspaceId: text("workspace_id")
      .notNull()
      .references(() => workspaces.id, { onDelete: "cascade" }),
    createdById: text("created_by_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    keyPrefix: text("key_prefix").notNull(),
    keyHash: text("key_hash").notNull().unique(),
    scopesJson: text("scopes_json").notNull().default("[]"),
    lastUsedAt: text("last_used_at"),
    revokedAt: text("revoked_at"),
    createdAt: text("created_at").notNull(),
  },
  (table) => [index("idx_api_keys_workspace_id").on(table.workspaceId)],
);

export const webhooks = sqliteTable(
  "webhooks",
  {
    id: text("id").primaryKey(),
    workspaceId: text("workspace_id")
      .notNull()
      .references(() => workspaces.id, { onDelete: "cascade" }),
    url: text("url").notNull(),
    eventsJson: text("events_json").notNull().default("[]"),
    secret: text("secret").notNull(),
    active: integer("active").notNull().default(1),
    createdAt: text("created_at").notNull(),
    updatedAt: text("updated_at").notNull(),
  },
  (table) => [
    index("idx_webhooks_workspace_active").on(table.workspaceId, table.active),
  ],
);

export const webhookDeliveries = sqliteTable(
  "webhook_deliveries",
  {
    id: text("id").primaryKey(),
    webhookId: text("webhook_id")
      .notNull()
      .references(() => webhooks.id, { onDelete: "cascade" }),
    eventType: text("event_type").notNull(),
    payloadJson: text("payload_json").notNull(),
    signature: text("signature").notNull(),
    statusCode: integer("status_code").notNull().default(0),
    responseBody: text("response_body").notNull().default(""),
    success: integer("success").notNull().default(0),
    attempt: integer("attempt").notNull().default(1),
    createdAt: text("created_at").notNull(),
  },
  (table) => [
    index("idx_webhook_deliveries_webhook_created").on(
      table.webhookId,
      table.createdAt,
    ),
  ],
);

export const SCHEMA_TABLES = [
  "users",
  "sessions",
  "workspaces",
  "workspace_members",
  "projects",
  "scenes",
  "characters",
  "releases",
  "deploy_logs",
  "custom_domains",
  "analytics_events",
  "lead_captures",
  "reactions",
  "api_keys",
  "webhooks",
  "webhook_deliveries",
] as const;

export type UserRow = typeof users.$inferSelect;
export type NewUserRow = typeof users.$inferInsert;
export type SessionRow = typeof sessions.$inferSelect;
export type NewSessionRow = typeof sessions.$inferInsert;
export type WorkspaceRow = typeof workspaces.$inferSelect;
export type NewWorkspaceRow = typeof workspaces.$inferInsert;
export type WorkspaceMemberRow = typeof workspaceMembers.$inferSelect;
export type NewWorkspaceMemberRow = typeof workspaceMembers.$inferInsert;
export type ProjectRow = typeof projects.$inferSelect;
export type NewProjectRow = typeof projects.$inferInsert;
export type SceneRow = typeof scenes.$inferSelect;
export type NewSceneRow = typeof scenes.$inferInsert;
export type CharacterRow = typeof characters.$inferSelect;
export type NewCharacterRow = typeof characters.$inferInsert;
export type ReleaseRow = typeof releases.$inferSelect;
export type NewReleaseRow = typeof releases.$inferInsert;
export type DeployLogRow = typeof deployLogs.$inferSelect;
export type NewDeployLogRow = typeof deployLogs.$inferInsert;
export type CustomDomainRow = typeof customDomains.$inferSelect;
export type NewCustomDomainRow = typeof customDomains.$inferInsert;
export type AnalyticsEventRow = typeof analyticsEvents.$inferSelect;
export type NewAnalyticsEventRow = typeof analyticsEvents.$inferInsert;
export type LeadCaptureRow = typeof leadCaptures.$inferSelect;
export type NewLeadCaptureRow = typeof leadCaptures.$inferInsert;
export type ReactionRow = typeof reactions.$inferSelect;
export type NewReactionRow = typeof reactions.$inferInsert;
export type ApiKeyRow = typeof apiKeys.$inferSelect;
export type NewApiKeyRow = typeof apiKeys.$inferInsert;
export type WebhookRow = typeof webhooks.$inferSelect;
export type NewWebhookRow = typeof webhooks.$inferInsert;
export type WebhookDeliveryRow = typeof webhookDeliveries.$inferSelect;
export type NewWebhookDeliveryRow = typeof webhookDeliveries.$inferInsert;
