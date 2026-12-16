import crypto from "node:crypto";
import { and, asc, count, eq, inArray, ne } from "drizzle-orm";
import { z } from "zod";
import { getDb, type LyraDb } from "@/db";
import {
  characters,
  projects,
  scenes,
  workspaces,
  type CharacterRow,
  type CustomDomainRow,
  type ProjectRow,
  type ReleaseRow,
  type SceneRow,
  type WorkspaceMemberRow,
  type WorkspaceRow,
} from "@/db/schema";
import { AuthError, requireWorkspaceRole } from "@/lib/auth";
import {
  buildEmbedProjectUrl,
  buildHostedProjectUrl,
  buildSubdomainUrl,
} from "@/lib/env";
import {
  canCreateProject,
  canUseVisibility,
  getPlanConfig,
} from "@/lib/plans";
import {
  generateUniqueSlug,
  normalizeSlug,
  SLUG_MAX_LENGTH,
  SLUG_MIN_LENGTH,
  validateSlug,
} from "@/lib/slugs";
import type {
  CharacterStat,
  PlanId,
  ProjectFormat,
  ProjectStatus,
  SceneChoice,
  Visibility,
  WorkspaceRole,
  WorldPack,
} from "@/lib/types";

export const MAX_SCENES_PER_PROJECT = 100;
export const MAX_CHARACTERS_PER_PROJECT = 50;
export const MAX_CHOICES_PER_SCENE = 8;
export const MAX_STATS_PER_CHARACTER = 12;
export const MIN_ACCESS_PASSWORD_LENGTH = 4;

export type DbOrTx = Parameters<Parameters<LyraDb["transaction"]>[0]>[0] | LyraDb;

export function generateProjectId(): string {
  return `prj_${crypto.randomUUID().replace(/-/g, "")}`;
}

export function generateSceneId(): string {
  return `scn_${crypto.randomUUID().replace(/-/g, "")}`;
}

export function generateCharacterId(): string {
  return `chr_${crypto.randomUUID().replace(/-/g, "")}`;
}

export function generateChoiceId(): string {
  return `ch_${crypto.randomBytes(6).toString("hex")}`;
}

export const HEX_COLOR_REGEX = /^#(?:[0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/;

export function normalizeHexColor(hex: string): string {
  const lower = hex.trim().toLowerCase();
  if (lower.length === 4) {
    return `#${lower[1]}${lower[1]}${lower[2]}${lower[2]}${lower[3]}${lower[3]}`;
  }
  return lower;
}

export const hexColorSchema = z
  .string()
  .trim()
  .regex(HEX_COLOR_REGEX, "Color must be a valid hex value like #c50516")
  .transform(normalizeHexColor);

export async function parseOptionalJsonBody(
  req: Request,
): Promise<Record<string, unknown>> {
  const text = await req.text();
  if (text.trim().length === 0) {
    return {};
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    throw new AuthError("Request body must be valid JSON", 400, "INVALID_JSON");
  }
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
    throw new AuthError(
      "Request body must be a JSON object",
      400,
      "VALIDATION_ERROR",
    );
  }
  return parsed as Record<string, unknown>;
}

export function safeParseTags(raw: string): string[] {
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) {
      return [];
    }
    return parsed
      .filter((item): item is string => typeof item === "string")
      .map((s) => s.trim())
      .filter(Boolean);
  } catch {
    return [];
  }
}

export function safeParseChoices(raw: string): SceneChoice[] {
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) {
      return [];
    }
    const out: SceneChoice[] = [];
    for (const entry of parsed) {
      if (!entry || typeof entry !== "object") {
        continue;
      }
      const obj = entry as Record<string, unknown>;
      const id =
        typeof obj.id === "string" && obj.id.trim().length > 0
          ? obj.id.trim()
          : generateChoiceId();
      const label =
        typeof obj.label === "string" ? obj.label.trim() : "";
      if (!label) {
        continue;
      }
      const targetSceneId =
        typeof obj.targetSceneId === "string" && obj.targetSceneId.trim().length > 0
          ? obj.targetSceneId.trim()
          : null;
      out.push({ id, label, targetSceneId });
    }
    return out;
  } catch {
    return [];
  }
}

export function safeParseStats(raw: string): CharacterStat[] {
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) {
      return [];
    }
    const out: CharacterStat[] = [];
    for (const entry of parsed) {
      if (!entry || typeof entry !== "object") {
        continue;
      }
      const obj = entry as Record<string, unknown>;
      const label = typeof obj.label === "string" ? obj.label.trim() : "";
      const value = typeof obj.value === "number" ? obj.value : Number(obj.value);
      if (!label || !Number.isFinite(value)) {
        continue;
      }
      out.push({
        label,
        value: Math.max(0, Math.min(100, Math.round(value))),
      });
    }
    return out;
  } catch {
    return [];
  }
}

export function safeParseDiagnostics(raw: string | null): unknown | null {
  if (!raw) {
    return null;
  }
  try {
    return JSON.parse(raw);
  } catch {
    return null;
  }
}

export interface ProjectDto {
  id: string;
  workspaceId: string;
  authorId: string;
  title: string;
  slug: string;
  tagline: string;
  description: string;
  format: ProjectFormat;
  genre: string;
  tags: string[];
  coverWorldPack: WorldPack;
  coverAccent: string;
  visibility: Visibility;
  hasAccessPassword: boolean;
  status: ProjectStatus;
  activeReleaseId: string | null;
  forkedFromProjectId: string | null;
  allowEmbed: boolean;
  allowFork: boolean;
  viewCount: number;
  reactionCount: number;
  hostedUrl: string;
  embedUrl: string;
  subdomainUrl: string;
  createdAt: string;
  updatedAt: string;
}

/**
 * Explicit allowlist project serializer. NEVER includes accessPasswordHash.
 */
export function serializeProject(row: ProjectRow): ProjectDto {
  return {
    id: row.id,
    workspaceId: row.workspaceId,
    authorId: row.authorId,
    title: row.title,
    slug: row.slug,
    tagline: row.tagline,
    description: row.description,
    format: row.format,
    genre: row.genre,
    tags: safeParseTags(row.tagsJson),
    coverWorldPack: row.coverWorldPack,
    coverAccent: row.coverAccent,
    visibility: row.visibility,
    hasAccessPassword: Boolean(row.accessPasswordHash),
    status: row.status,
    activeReleaseId: row.activeReleaseId,
    forkedFromProjectId: row.forkedFromProjectId,
    allowEmbed: row.allowEmbed === 1,
    allowFork: row.allowFork === 1,
    viewCount: row.viewCount,
    reactionCount: row.reactionCount,
    hostedUrl: buildHostedProjectUrl(row.slug),
    embedUrl: buildEmbedProjectUrl(row.slug),
    subdomainUrl: buildSubdomainUrl(row.slug),
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  };
}

export interface SceneDto {
  id: string;
  projectId: string;
  orderIndex: number;
  title: string;
  worldPack: SceneRow["worldPack"];
  timeOfDay: SceneRow["timeOfDay"];
  atmosphere: SceneRow["atmosphere"];
  speakerName: string;
  speakerCharacterId: string | null;
  speakerEmotion: SceneRow["speakerEmotion"];
  speakerPosition: SceneRow["speakerPosition"];
  narration: string;
  dialogue: string;
  choices: SceneChoice[];
  choicesJson: string;
  cameraNote: string;
  createdAt: string;
  updatedAt: string;
}

export function serializeScene(row: SceneRow): SceneDto {
  const choices = safeParseChoices(row.choicesJson);
  return {
    id: row.id,
    projectId: row.projectId,
    orderIndex: row.orderIndex,
    title: row.title,
    worldPack: row.worldPack,
    timeOfDay: row.timeOfDay,
    atmosphere: row.atmosphere,
    speakerName: row.speakerName,
    speakerCharacterId: row.speakerCharacterId,
    speakerEmotion: row.speakerEmotion,
    speakerPosition: row.speakerPosition,
    narration: row.narration,
    dialogue: row.dialogue,
    choices,
    choicesJson: JSON.stringify(choices),
    cameraNote: row.cameraNote,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  };
}

export interface CharacterDto {
  id: string;
  projectId: string;
  name: string;
  epithet: string;
  japaneseName: string;
  role: string;
  bio: string;
  hairStyle: CharacterRow["hairStyle"];
  hairColor: string;
  eyeColor: string;
  accentColor: string;
  outfitStyle: CharacterRow["outfitStyle"];
  defaultEmotion: CharacterRow["defaultEmotion"];
  stats: CharacterStat[];
  statsJson: string;
  createdAt: string;
  updatedAt: string;
}

export function serializeCharacter(row: CharacterRow): CharacterDto {
  const stats = safeParseStats(row.statsJson);
  return {
    id: row.id,
    projectId: row.projectId,
    name: row.name,
    epithet: row.epithet,
    japaneseName: row.japaneseName,
    role: row.role,
    bio: row.bio,
    hairStyle: row.hairStyle,
    hairColor: row.hairColor,
    eyeColor: row.eyeColor,
    accentColor: row.accentColor,
    outfitStyle: row.outfitStyle,
    defaultEmotion: row.defaultEmotion,
    stats,
    statsJson: JSON.stringify(stats),
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  };
}

export function serializeReleaseSummary(row: ReleaseRow) {
  return {
    id: row.id,
    projectId: row.projectId,
    versionNumber: row.versionNumber,
    commitMessage: row.commitMessage,
    assetHash: row.assetHash,
    sizeBytes: row.sizeBytes,
    status: row.status,
    publishedById: row.publishedById,
    createdAt: row.createdAt,
  };
}

export function serializeCustomDomain(row: CustomDomainRow) {
  return {
    id: row.id,
    projectId: row.projectId,
    workspaceId: row.workspaceId,
    hostname: row.hostname,
    verificationToken: row.verificationToken,
    status: row.status,
    sslStatus: row.sslStatus,
    lastCheckedAt: row.lastCheckedAt,
    diagnostics: safeParseDiagnostics(row.diagnosticsJson),
    createdAt: row.createdAt,
  };
}

export function normalizeTags(tags: string[]): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const tag of tags) {
    const trimmed = tag.trim();
    if (!trimmed) {
      continue;
    }
    const key = trimmed.toLowerCase();
    if (seen.has(key)) {
      continue;
    }
    seen.add(key);
    out.push(trimmed.slice(0, 32));
    if (out.length >= 12) {
      break;
    }
  }
  return out;
}

const sceneChoiceInputSchema = z.object({
  id: z.string().trim().max(64).optional(),
  label: z
    .string()
    .trim()
    .min(1, "Choice label is required.")
    .max(160, "Choice label must be at most 160 characters."),
  targetSceneId: z
    .union([z.string().trim().max(80), z.null()])
    .optional()
    .transform((v) => (typeof v === "string" && v.length > 0 ? v : null)),
});

const sceneChoicesArraySchema = z
  .array(sceneChoiceInputSchema)
  .max(
    MAX_CHOICES_PER_SCENE,
    `A scene can have at most ${MAX_CHOICES_PER_SCENE} choices.`,
  );

export function parseChoicesInput(
  choices: unknown,
  choicesJson: unknown,
): SceneChoice[] | undefined {
  const raw = choices !== undefined ? choices : choicesJson;
  if (raw === undefined) {
    return undefined;
  }

  let candidate: unknown = raw;
  if (typeof raw === "string") {
    try {
      candidate = JSON.parse(raw);
    } catch {
      throw new AuthError(
        "choicesJson must be valid JSON.",
        400,
        "VALIDATION_ERROR",
      );
    }
  }

  const parsed = sceneChoicesArraySchema.parse(candidate);
  const seenIds = new Set<string>();
  const out: SceneChoice[] = [];

  for (const item of parsed) {
    const id = item.id && item.id.length > 0 ? item.id : generateChoiceId();
    if (seenIds.has(id)) {
      throw new AuthError(
        "Choice IDs must be unique within a scene.",
        400,
        "DUPLICATE_CHOICE_ID",
      );
    }
    seenIds.add(id);
    out.push({
      id,
      label: item.label,
      targetSceneId: item.targetSceneId ?? null,
    });
  }

  return out;
}

const characterStatInputSchema = z.object({
  label: z
    .string()
    .trim()
    .min(1, "Stat label is required.")
    .max(40, "Stat label must be at most 40 characters."),
  value: z
    .number()
    .finite()
    .min(0, "Stat value must be between 0 and 100.")
    .max(100, "Stat value must be between 0 and 100.")
    .transform((n) => Math.round(n)),
});

const characterStatsArraySchema = z
  .array(characterStatInputSchema)
  .max(
    MAX_STATS_PER_CHARACTER,
    `A character can have at most ${MAX_STATS_PER_CHARACTER} stats.`,
  );

export function parseStatsInput(
  stats: unknown,
  statsJson: unknown,
): CharacterStat[] | undefined {
  const raw = stats !== undefined ? stats : statsJson;
  if (raw === undefined) {
    return undefined;
  }

  let candidate: unknown = raw;
  if (typeof raw === "string") {
    try {
      candidate = JSON.parse(raw);
    } catch {
      throw new AuthError(
        "statsJson must be valid JSON.",
        400,
        "VALIDATION_ERROR",
      );
    }
  }

  return characterStatsArraySchema.parse(candidate);
}

export async function requireProjectAccess(
  projectId: string,
  userId: string,
  minRole: WorkspaceRole,
): Promise<{
  project: ProjectRow;
  workspace: WorkspaceRow;
  membership: WorkspaceMemberRow;
  role: WorkspaceRole;
}> {
  const db = getDb();
  const project = db
    .select()
    .from(projects)
    .where(eq(projects.id, projectId))
    .get();

  if (!project) {
    throw new AuthError("Project not found", 404, "PROJECT_NOT_FOUND");
  }

  const access = await requireWorkspaceRole(project.workspaceId, userId, minRole);
  return {
    project,
    ...access,
  };
}

export function assertProjectQuotaInTx(
  tx: DbOrTx,
  workspaceId: string,
): WorkspaceRow {
  const workspace = tx
    .select()
    .from(workspaces)
    .where(eq(workspaces.id, workspaceId))
    .get();

  if (!workspace) {
    throw new AuthError("Workspace not found", 404, "WORKSPACE_NOT_FOUND");
  }

  const totalRow = tx
    .select({ value: count() })
    .from(projects)
    .where(eq(projects.workspaceId, workspaceId))
    .get();

  const currentCount = totalRow?.value ?? 0;
  const quota = canCreateProject(workspace.plan, currentCount);

  if (!quota.allowed) {
    throw new AuthError(
      quota.reason ?? "Workspace project limit reached.",
      402,
      "PROJECT_QUOTA_EXCEEDED",
      {
        plan: workspace.plan,
        limit: quota.limit,
        current: currentCount,
      },
    );
  }

  return workspace;
}

export function assertVisibilityAllowedForPlan(
  plan: PlanId,
  visibility: Visibility,
): void {
  if (!canUseVisibility(plan, visibility)) {
    throw new AuthError(
      `${getPlanConfig(plan).name} plan does not support "${visibility}" visibility. Upgrade to Creator or higher.`,
      403,
      "PLAN_UPGRADE_REQUIRED",
      {
        plan,
        feature: "privateVisibility",
        visibility,
      },
    );
  }
}

export function validateExplicitSlug(rawSlug: string): string {
  const lowered = rawSlug.trim().toLowerCase();
  const check = validateSlug(lowered);
  if (!check.valid) {
    throw new AuthError(
      check.error ?? "Invalid project slug.",
      400,
      check.code === "RESERVED_SLUG" ? "RESERVED_SLUG" : "INVALID_SLUG",
    );
  }
  return check.normalized;
}

export async function preallocateAutoSlug(baseInput: string): Promise<string> {
  const db = getDb();
  return generateUniqueSlug(
    baseInput,
    (candidate) => {
      const existing = db
        .select({ id: projects.id })
        .from(projects)
        .where(eq(projects.slug, candidate))
        .get();
      return Boolean(existing);
    },
    "showcase",
    SLUG_MAX_LENGTH,
  );
}

function slugExistsInTx(
  tx: DbOrTx,
  slug: string,
  excludeProjectId?: string,
): boolean {
  const whereClause = excludeProjectId
    ? and(eq(projects.slug, slug), ne(projects.id, excludeProjectId))
    : eq(projects.slug, slug);
  const existing = tx
    .select({ id: projects.id })
    .from(projects)
    .where(whereClause)
    .get();
  return Boolean(existing);
}

export function finalizeSlugInTx(
  tx: DbOrTx,
  opts: {
    explicitSlug?: string;
    preallocatedSlug?: string;
    baseInput: string;
    excludeProjectId?: string;
  },
): string {
  if (opts.explicitSlug) {
    if (slugExistsInTx(tx, opts.explicitSlug, opts.excludeProjectId)) {
      throw new AuthError(
        `Slug "${opts.explicitSlug}" is already in use.`,
        409,
        "SLUG_TAKEN",
      );
    }
    return opts.explicitSlug;
  }

  if (
    opts.preallocatedSlug &&
    validateSlug(opts.preallocatedSlug).valid &&
    !slugExistsInTx(tx, opts.preallocatedSlug, opts.excludeProjectId)
  ) {
    return opts.preallocatedSlug;
  }

  let base = normalizeSlug(opts.baseInput, SLUG_MAX_LENGTH - 6);
  if (base.length < SLUG_MIN_LENGTH) {
    base = "showcase";
  }

  for (let attempt = 0; attempt < 24; attempt += 1) {
    const rand = crypto.randomBytes(3).toString("hex").slice(0, 5);
    const candidate = `${base.slice(0, SLUG_MAX_LENGTH - 6).replace(/-+$/g, "")}-${rand}`;
    if (
      validateSlug(candidate).valid &&
      !slugExistsInTx(tx, candidate, opts.excludeProjectId)
    ) {
      return candidate;
    }
  }

  throw new AuthError(
    "Unable to allocate a unique slug. Please try again.",
    409,
    "CONFLICT",
  );
}

export function assertSpeakerCharacterBelongsToProject(
  tx: DbOrTx,
  projectId: string,
  speakerCharacterId: string | null,
): CharacterRow | null {
  if (!speakerCharacterId) {
    return null;
  }

  const found = tx
    .select()
    .from(characters)
    .where(
      and(
        eq(characters.id, speakerCharacterId),
        eq(characters.projectId, projectId),
      ),
    )
    .get();

  if (!found) {
    throw new AuthError(
      "Speaker character does not belong to this project.",
      400,
      "INVALID_SPEAKER_CHARACTER",
      { speakerCharacterId },
    );
  }

  return found;
}

export function assertChoicesTargetsBelongToProject(
  tx: DbOrTx,
  projectId: string,
  choices: SceneChoice[],
): void {
  const targetIds = Array.from(
    new Set(
      choices
        .map((c) => c.targetSceneId)
        .filter((id): id is string => typeof id === "string" && id.length > 0),
    ),
  );

  if (targetIds.length === 0) {
    return;
  }

  const existing = tx
    .select({ id: scenes.id })
    .from(scenes)
    .where(
      and(eq(scenes.projectId, projectId), inArray(scenes.id, targetIds)),
    )
    .all();

  const validSet = new Set(existing.map((row) => row.id));
  for (const targetId of targetIds) {
    if (!validSet.has(targetId)) {
      throw new AuthError(
        `Choice target scene "${targetId}" does not belong to this project.`,
        400,
        "INVALID_TARGET_SCENE",
        { targetSceneId: targetId },
      );
    }
  }
}

export interface CloneProjectTreeParams {
  source: ProjectRow;
  targetWorkspaceId: string;
  authorId: string;
  title: string;
  slug: string;
  visibility: Visibility;
  forkedFromProjectId: string | null;
  allowEmbed: number;
  allowFork: number;
  nowIso: string;
}

/**
 * Clones a project along with its entire character & scene graph inside a sync SQLite tx,
 * atomically remapping all character IDs, scene IDs, speakerCharacterId links, and choice targets.
 */
export function cloneProjectTreeInTx(
  tx: DbOrTx,
  params: CloneProjectTreeParams,
): {
  project: ProjectRow;
  scenes: SceneRow[];
  characters: CharacterRow[];
} {
  const newProjectId = generateProjectId();

  const sourceCharacters = tx
    .select()
    .from(characters)
    .where(eq(characters.projectId, params.source.id))
    .orderBy(asc(characters.createdAt), asc(characters.id))
    .all();

  const sourceScenes = tx
    .select()
    .from(scenes)
    .where(eq(scenes.projectId, params.source.id))
    .orderBy(asc(scenes.orderIndex), asc(scenes.createdAt), asc(scenes.id))
    .all();

  const charIdMap = new Map<string, string>();
  for (const ch of sourceCharacters) {
    charIdMap.set(ch.id, generateCharacterId());
  }

  const sceneIdMap = new Map<string, string>();
  for (const sc of sourceScenes) {
    sceneIdMap.set(sc.id, generateSceneId());
  }

  const newProjectRow: ProjectRow = {
    id: newProjectId,
    workspaceId: params.targetWorkspaceId,
    authorId: params.authorId,
    title: params.title,
    slug: params.slug,
    tagline: params.source.tagline,
    description: params.source.description,
    format: params.source.format,
    genre: params.source.genre,
    tagsJson: params.source.tagsJson,
    coverWorldPack: params.source.coverWorldPack,
    coverAccent: params.source.coverAccent,
    visibility: params.visibility,
    accessPasswordHash: null,
    status: "draft",
    activeReleaseId: null,
    forkedFromProjectId: params.forkedFromProjectId,
    allowEmbed: params.allowEmbed,
    allowFork: params.allowFork,
    viewCount: 0,
    reactionCount: 0,
    createdAt: params.nowIso,
    updatedAt: params.nowIso,
  };

  tx.insert(projects).values(newProjectRow).run();

  const clonedCharacters: CharacterRow[] = sourceCharacters.map((ch) => {
    const newId = charIdMap.get(ch.id) ?? generateCharacterId();
    return {
      id: newId,
      projectId: newProjectId,
      name: ch.name,
      epithet: ch.epithet,
      japaneseName: ch.japaneseName,
      role: ch.role,
      bio: ch.bio,
      hairStyle: ch.hairStyle,
      hairColor: ch.hairColor,
      eyeColor: ch.eyeColor,
      accentColor: ch.accentColor,
      outfitStyle: ch.outfitStyle,
      defaultEmotion: ch.defaultEmotion,
      statsJson: ch.statsJson,
      createdAt: params.nowIso,
      updatedAt: params.nowIso,
    };
  });

  if (clonedCharacters.length > 0) {
    tx.insert(characters).values(clonedCharacters).run();
  }

  const clonedScenes: SceneRow[] = sourceScenes.map((sc, idx) => {
    const newId = sceneIdMap.get(sc.id) ?? generateSceneId();
    const parsedChoices = safeParseChoices(sc.choicesJson);
    const remappedChoices: SceneChoice[] = parsedChoices.map((choice) => ({
      id: generateChoiceId(),
      label: choice.label,
      targetSceneId: choice.targetSceneId
        ? (sceneIdMap.get(choice.targetSceneId) ?? null)
        : null,
    }));

    return {
      id: newId,
      projectId: newProjectId,
      orderIndex: idx,
      title: sc.title,
      worldPack: sc.worldPack,
      timeOfDay: sc.timeOfDay,
      atmosphere: sc.atmosphere,
      speakerName: sc.speakerName,
      speakerCharacterId: sc.speakerCharacterId
        ? (charIdMap.get(sc.speakerCharacterId) ?? null)
        : null,
      speakerEmotion: sc.speakerEmotion,
      speakerPosition: sc.speakerPosition,
      narration: sc.narration,
      dialogue: sc.dialogue,
      choicesJson: JSON.stringify(remappedChoices),
      cameraNote: sc.cameraNote,
      createdAt: params.nowIso,
      updatedAt: params.nowIso,
    };
  });

  if (clonedScenes.length > 0) {
    tx.insert(scenes).values(clonedScenes).run();
  }

  return {
    project: newProjectRow,
    scenes: clonedScenes,
    characters: clonedCharacters,
  };
}
