import { and, count, desc, eq, inArray } from "drizzle-orm";
import { z } from "zod";
import {
  assertProjectQuotaInTx,
  assertVisibilityAllowedForPlan,
  finalizeSlugInTx,
  generateCharacterId,
  generateProjectId,
  generateSceneId,
  hexColorSchema,
  MIN_ACCESS_PASSWORD_LENGTH,
  normalizeTags,
  preallocateAutoSlug,
  safeParseTags,
  serializeCharacter,
  serializeProject,
  serializeScene,
  validateExplicitSlug,
  type CharacterDto,
  type ProjectDto,
  type SceneDto,
} from "@/app/api/projects/_helpers";
import { getDb } from "@/db";
import {
  characters,
  projects,
  releases,
  scenes,
  workspaces,
  type CharacterRow,
  type ProjectRow,
  type SceneRow,
  type WorkspaceRow,
} from "@/db/schema";
import { AuthError } from "@/lib/auth/errors";
import { hashPassword } from "@/lib/auth/password";
import { emitPublishWebhookEvent } from "@/lib/publishing/webhook-bridge";
import {
  PROJECT_FORMATS,
  PROJECT_STATUSES,
  VISIBILITIES,
  WORLD_PACKS,
  type ProjectFormat,
  type ProjectStatus,
} from "@/lib/types";

export const v1CreateProjectSchema = z.object({
  workspaceId: z.string().trim().min(1).max(80).optional(),
  title: z
    .string()
    .trim()
    .min(1, "Project title is required.")
    .max(120, "Project title must be at most 120 characters."),
  slug: z.string().trim().toLowerCase().optional(),
  tagline: z.string().trim().max(240).optional().default(""),
  description: z.string().trim().max(4000).optional().default(""),
  format: z.enum(PROJECT_FORMATS).optional().default("visual_novel"),
  genre: z.string().trim().min(1).max(60).optional().default("Fantasy"),
  tags: z
    .array(z.string().trim().min(1).max(32))
    .max(12)
    .optional()
    .default([]),
  coverWorldPack: z.enum(WORLD_PACKS).optional().default("kyoto_shrine"),
  coverAccent: hexColorSchema.optional().default("#c50516"),
  visibility: z.enum(VISIBILITIES).optional().default("public"),
  accessPassword: z.string().max(128).nullable().optional(),
  allowEmbed: z.boolean().optional().default(true),
  allowFork: z.boolean().optional().default(true),
});

export type V1CreateProjectInput = z.infer<typeof v1CreateProjectSchema>;

export const v1UpdateProjectSchema = z.object({
  title: z
    .string()
    .trim()
    .min(1, "Project title cannot be empty.")
    .max(120, "Project title must be at most 120 characters.")
    .optional(),
  slug: z.string().trim().toLowerCase().optional(),
  tagline: z.string().trim().max(240).optional(),
  description: z.string().trim().max(4000).optional(),
  format: z.enum(PROJECT_FORMATS).optional(),
  genre: z.string().trim().min(1).max(60).optional(),
  tags: z.array(z.string().trim().min(1).max(32)).max(12).optional(),
  coverWorldPack: z.enum(WORLD_PACKS).optional(),
  coverAccent: hexColorSchema.optional(),
  visibility: z.enum(VISIBILITIES).optional(),
  status: z.enum(PROJECT_STATUSES).optional(),
  accessPassword: z.string().max(128).nullable().optional(),
  allowEmbed: z.boolean().optional(),
  allowFork: z.boolean().optional(),
});

export type V1UpdateProjectInput = z.infer<typeof v1UpdateProjectSchema>;

export interface V1ProjectListItem extends ProjectDto {
  sceneCount: number;
  characterCount: number;
  releaseCount: number;
}

export function isProjectStatusValue(value: string): value is ProjectStatus {
  return (PROJECT_STATUSES as readonly string[]).includes(value);
}

export function isProjectFormatValue(value: string): value is ProjectFormat {
  return (PROJECT_FORMATS as readonly string[]).includes(value);
}

/**
 * Shared publish-ready project creator used by BOTH `POST /api/v1/projects`
 * and MCP `create_project`. Always seeds a starter character and starter scene
 * ("Opening Cut") so `publishProject` succeeds immediately on the returned ID.
 */
export async function createPublishReadyProject(params: {
  workspace: WorkspaceRow;
  authorId: string;
  input: V1CreateProjectInput;
}): Promise<{
  project: ProjectDto;
  scenes: SceneDto[];
  characters: CharacterDto[];
}> {
  const { workspace, authorId, input } = params;

  assertVisibilityAllowedForPlan(workspace.plan, input.visibility);

  let accessPasswordHash: string | null = null;
  if (input.visibility === "password") {
    if (
      typeof input.accessPassword !== "string" ||
      input.accessPassword.trim().length === 0
    ) {
      throw new AuthError(
        "An access password is required when visibility is set to password.",
        400,
        "ACCESS_PASSWORD_REQUIRED",
      );
    }
    if (input.accessPassword.length < MIN_ACCESS_PASSWORD_LENGTH) {
      throw new AuthError(
        `Access password must be at least ${MIN_ACCESS_PASSWORD_LENGTH} characters long.`,
        400,
        "INVALID_ACCESS_PASSWORD",
      );
    }
    accessPasswordHash = await hashPassword(input.accessPassword);
  }

  const hasExplicitSlug =
    typeof input.slug === "string" && input.slug.length > 0;
  const explicitSlug = hasExplicitSlug
    ? validateExplicitSlug(input.slug as string)
    : undefined;
  const preallocatedSlug = hasExplicitSlug
    ? undefined
    : await preallocateAutoSlug(input.title);

  const normalizedTags = normalizeTags(input.tags);
  const nowIso = new Date().toISOString();
  const db = getDb();

  const created = db.transaction(
    (tx) => {
      const freshWorkspace = assertProjectQuotaInTx(tx, workspace.id);
      assertVisibilityAllowedForPlan(freshWorkspace.plan, input.visibility);

      const resolvedSlug = finalizeSlugInTx(tx, {
        explicitSlug,
        preallocatedSlug,
        baseInput: input.title,
      });

      const projectId = generateProjectId();
      const starterCharId = generateCharacterId();
      const starterSceneId = generateSceneId();

      const projectRow: ProjectRow = {
        id: projectId,
        workspaceId: freshWorkspace.id,
        authorId,
        title: input.title,
        slug: resolvedSlug,
        tagline: input.tagline,
        description: input.description,
        format: input.format,
        genre: input.genre,
        tagsJson: JSON.stringify(normalizedTags),
        coverWorldPack: input.coverWorldPack,
        coverAccent: input.coverAccent,
        visibility: input.visibility,
        accessPasswordHash,
        status: "draft",
        activeReleaseId: null,
        forkedFromProjectId: null,
        allowEmbed: input.allowEmbed ? 1 : 0,
        allowFork: input.allowFork ? 1 : 0,
        viewCount: 0,
        reactionCount: 0,
        createdAt: nowIso,
        updatedAt: nowIso,
      };

      const starterCharacter: CharacterRow = {
        id: starterCharId,
        projectId,
        name: "Sora Takahashi",
        epithet: "First-Cut Witness",
        japaneseName: "高橋 宙",
        role: "Protagonist",
        bio: "Carries a field notebook of ink sketches and always checks the horizon before stepping into an unmapped scene.",
        hairStyle: "short_spiky",
        hairColor: "#1f2430",
        eyeColor: input.coverAccent,
        accentColor: input.coverAccent,
        outfitStyle: "academy",
        defaultEmotion: "calm",
        statsJson: JSON.stringify([
          { label: "Resolve", value: 82 },
          { label: "Insight", value: 78 },
          { label: "Timing", value: 74 },
        ]),
        createdAt: nowIso,
        updatedAt: nowIso,
      };

      const starterScene: SceneRow = {
        id: starterSceneId,
        projectId,
        orderIndex: 0,
        title: "Opening Cut",
        worldPack: input.coverWorldPack,
        timeOfDay: "dusk",
        atmosphere: "sakura",
        speakerName: starterCharacter.name,
        speakerCharacterId: starterCharId,
        speakerEmotion: "calm",
        speakerPosition: "center",
        narration: `Late afternoon light settles across ${input.title}, marking the first cut on the production sheet.`,
        dialogue:
          '"The stage is set. Let us test the framing and write the first turning point."',
        choicesJson: "[]",
        cameraNote:
          "35mm establishing wide shot easing into a medium portrait.",
        createdAt: nowIso,
        updatedAt: nowIso,
      };

      tx.insert(projects).values(projectRow).run();
      tx.insert(characters).values(starterCharacter).run();
      tx.insert(scenes).values(starterScene).run();

      return {
        project: projectRow,
        character: starterCharacter,
        scene: starterScene,
      };
    },
    { behavior: "immediate" },
  );

  await emitPublishWebhookEvent(
    created.project.workspaceId,
    "project.created",
    {
      projectId: created.project.id,
      slug: created.project.slug,
      title: created.project.title,
      format: created.project.format,
      visibility: created.project.visibility,
      authorId: created.project.authorId,
      createdAt: created.project.createdAt,
    },
  );

  return {
    project: serializeProject(created.project),
    scenes: [serializeScene(created.scene)],
    characters: [serializeCharacter(created.character)],
  };
}

export function listWorkspaceProjects(params: {
  workspaceId: string;
  status?: ProjectStatus;
  format?: ProjectFormat;
  search?: string;
  limit?: number;
  offset?: number;
}): {
  projects: V1ProjectListItem[];
  total: number;
  projectCount: number;
  limit: number;
  offset: number;
} {
  const db = getDb();
  const limit = Math.max(1, Math.min(params.limit ?? 50, 100));
  const offset = Math.max(0, params.offset ?? 0);

  const totalCountRow = db
    .select({ value: count() })
    .from(projects)
    .where(eq(projects.workspaceId, params.workspaceId))
    .get();
  const projectCount = totalCountRow?.value ?? 0;

  const conditions = [eq(projects.workspaceId, params.workspaceId)];
  if (params.status) {
    conditions.push(eq(projects.status, params.status));
  }
  if (params.format) {
    conditions.push(eq(projects.format, params.format));
  }

  let rows = db
    .select()
    .from(projects)
    .where(and(...conditions))
    .orderBy(desc(projects.updatedAt), desc(projects.createdAt))
    .all();

  const cleanSearch = params.search?.trim().toLowerCase() ?? "";
  if (cleanSearch) {
    rows = rows.filter((row) => {
      const tags = safeParseTags(row.tagsJson);
      return (
        row.title.toLowerCase().includes(cleanSearch) ||
        row.slug.toLowerCase().includes(cleanSearch) ||
        row.tagline.toLowerCase().includes(cleanSearch) ||
        row.genre.toLowerCase().includes(cleanSearch) ||
        tags.some((t) => t.toLowerCase().includes(cleanSearch))
      );
    });
  }

  const total = rows.length;
  const pageRows = rows.slice(offset, offset + limit);
  const pageIds = pageRows.map((row) => row.id);

  const sceneCountMap = new Map<string, number>();
  const charCountMap = new Map<string, number>();
  const releaseCountMap = new Map<string, number>();

  if (pageIds.length > 0) {
    const sceneCounts = db
      .select({ projectId: scenes.projectId, total: count() })
      .from(scenes)
      .where(inArray(scenes.projectId, pageIds))
      .groupBy(scenes.projectId)
      .all();
    for (const entry of sceneCounts) {
      sceneCountMap.set(entry.projectId, entry.total);
    }

    const charCounts = db
      .select({ projectId: characters.projectId, total: count() })
      .from(characters)
      .where(inArray(characters.projectId, pageIds))
      .groupBy(characters.projectId)
      .all();
    for (const entry of charCounts) {
      charCountMap.set(entry.projectId, entry.total);
    }

    const relCounts = db
      .select({ projectId: releases.projectId, total: count() })
      .from(releases)
      .where(inArray(releases.projectId, pageIds))
      .groupBy(releases.projectId)
      .all();
    for (const entry of relCounts) {
      releaseCountMap.set(entry.projectId, entry.total);
    }
  }

  return {
    projects: pageRows.map((row) => ({
      ...serializeProject(row),
      sceneCount: sceneCountMap.get(row.id) ?? 0,
      characterCount: charCountMap.get(row.id) ?? 0,
      releaseCount: releaseCountMap.get(row.id) ?? 0,
    })),
    total,
    projectCount,
    limit,
    offset,
  };
}

export async function updateWorkspaceProject(params: {
  project: ProjectRow;
  workspace: WorkspaceRow;
  input: V1UpdateProjectInput;
}): Promise<ProjectDto> {
  const { project, workspace, input } = params;
  const nextVisibility = input.visibility ?? project.visibility;

  if (input.visibility !== undefined) {
    assertVisibilityAllowedForPlan(workspace.plan, input.visibility);
  }

  let nextPasswordHash: string | null = project.accessPasswordHash;
  if (nextVisibility !== "password") {
    nextPasswordHash = null;
  } else {
    if (input.accessPassword === null) {
      throw new AuthError(
        "An access password is required while visibility is set to password.",
        400,
        "ACCESS_PASSWORD_REQUIRED",
      );
    } else if (
      input.accessPassword === undefined ||
      input.accessPassword === ""
    ) {
      if (!project.accessPasswordHash) {
        throw new AuthError(
          "Provide an access password to enable password-protected visibility.",
          400,
          "ACCESS_PASSWORD_REQUIRED",
        );
      }
      nextPasswordHash = project.accessPasswordHash;
    } else {
      if (
        input.accessPassword.trim().length === 0 ||
        input.accessPassword.length < MIN_ACCESS_PASSWORD_LENGTH
      ) {
        throw new AuthError(
          `Access password must be at least ${MIN_ACCESS_PASSWORD_LENGTH} characters long.`,
          400,
          "INVALID_ACCESS_PASSWORD",
        );
      }
      nextPasswordHash = await hashPassword(input.accessPassword);
    }
  }

  const explicitSlug =
    input.slug !== undefined ? validateExplicitSlug(input.slug) : undefined;

  const nowIso = new Date().toISOString();
  const db = getDb();

  const updated = db.transaction(
    (tx) => {
      const current = tx
        .select()
        .from(projects)
        .where(eq(projects.id, project.id))
        .get();
      if (!current) {
        throw new AuthError("Project not found", 404, "PROJECT_NOT_FOUND");
      }

      const freshWorkspace = tx
        .select()
        .from(workspaces)
        .where(eq(workspaces.id, current.workspaceId))
        .get();
      if (!freshWorkspace) {
        throw new AuthError("Workspace not found", 404, "WORKSPACE_NOT_FOUND");
      }

      if (input.visibility !== undefined) {
        assertVisibilityAllowedForPlan(freshWorkspace.plan, input.visibility);
      }

      const nextStatus = input.status ?? current.status;
      if (
        input.status !== undefined &&
        (nextStatus === "published" || nextStatus === "paused") &&
        !current.activeReleaseId
      ) {
        throw new AuthError(
          nextStatus === "published"
            ? "Publish at least one release before setting project status to published."
            : "Publish at least one release before pausing this showcase.",
          400,
          "NO_ACTIVE_RELEASE",
        );
      }

      const resolvedSlug =
        explicitSlug !== undefined
          ? finalizeSlugInTx(tx, {
              explicitSlug,
              baseInput: input.title ?? current.title,
              excludeProjectId: project.id,
            })
          : current.slug;

      const nextTagsJson =
        input.tags !== undefined
          ? JSON.stringify(normalizeTags(input.tags))
          : current.tagsJson;

      tx.update(projects)
        .set({
          title: input.title ?? current.title,
          slug: resolvedSlug,
          tagline: input.tagline ?? current.tagline,
          description: input.description ?? current.description,
          format: input.format ?? current.format,
          genre: input.genre ?? current.genre,
          tagsJson: nextTagsJson,
          coverWorldPack: input.coverWorldPack ?? current.coverWorldPack,
          coverAccent: input.coverAccent ?? current.coverAccent,
          visibility: nextVisibility,
          status: nextStatus,
          accessPasswordHash: nextPasswordHash,
          allowEmbed:
            input.allowEmbed !== undefined
              ? input.allowEmbed
                ? 1
                : 0
              : current.allowEmbed,
          allowFork:
            input.allowFork !== undefined
              ? input.allowFork
                ? 1
                : 0
              : current.allowFork,
          updatedAt: nowIso,
        })
        .where(eq(projects.id, project.id))
        .run();

      const refreshed = tx
        .select()
        .from(projects)
        .where(eq(projects.id, project.id))
        .get();
      if (!refreshed) {
        throw new AuthError("Project not found", 404, "PROJECT_NOT_FOUND");
      }
      return refreshed;
    },
    { behavior: "immediate" },
  );

  await emitPublishWebhookEvent(updated.workspaceId, "project.updated", {
    projectId: updated.id,
    slug: updated.slug,
    title: updated.title,
    format: updated.format,
    visibility: updated.visibility,
    status: updated.status,
    updatedAt: updated.updatedAt,
  });

  return serializeProject(updated);
}

export async function deleteWorkspaceProject(params: {
  project: ProjectRow;
  deletedById: string;
}): Promise<void> {
  const { project, deletedById } = params;
  const db = getDb();

  db.transaction(
    (tx) => {
      tx.update(projects)
        .set({ activeReleaseId: null })
        .where(eq(projects.id, project.id))
        .run();

      tx.update(projects)
        .set({ forkedFromProjectId: null })
        .where(eq(projects.forkedFromProjectId, project.id))
        .run();

      tx.delete(projects).where(eq(projects.id, project.id)).run();
    },
    { behavior: "immediate" },
  );

  await emitPublishWebhookEvent(project.workspaceId, "project.deleted", {
    projectId: project.id,
    slug: project.slug,
    title: project.title,
    deletedById,
    deletedAt: new Date().toISOString(),
  });
}
