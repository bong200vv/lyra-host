import { and, count, desc, eq, inArray } from "drizzle-orm";
import { NextResponse } from "next/server";
import { z } from "zod";
import { getDb } from "@/db";
import {
  characters,
  projects,
  releases,
  scenes,
  type CharacterRow,
  type ProjectRow,
  type SceneRow,
} from "@/db/schema";
import {
  AuthError,
  hashPassword,
  parseJsonBody,
  requireAuth,
  requireWorkspaceRole,
  toErrorResponse,
} from "@/lib/auth";
import { getPlanConfig } from "@/lib/plans";
import { emitPublishWebhookEvent } from "@/lib/publishing/webhook-bridge";
import {
  PROJECT_FORMATS,
  PROJECT_STATUSES,
  VISIBILITIES,
  WORLD_PACKS,
  type ProjectFormat,
  type ProjectStatus,
} from "@/lib/types";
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
} from "./_helpers";

export const dynamic = "force-dynamic";

const createProjectSchema = z.object({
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
  seedStarter: z.boolean().optional().default(false),
});

function isProjectStatus(value: string): value is ProjectStatus {
  return (PROJECT_STATUSES as readonly string[]).includes(value);
}

function isProjectFormat(value: string): value is ProjectFormat {
  return (PROJECT_FORMATS as readonly string[]).includes(value);
}

export async function GET(req: Request) {
  try {
    const session = await requireAuth(req);
    const { searchParams } = new URL(req.url);

    const targetWorkspaceId =
      searchParams.get("workspaceId")?.trim() || session.workspace.id;
    const rawStatus = searchParams.get("status")?.trim() || "";
    const rawFormat = searchParams.get("format")?.trim() || "";
    const rawSearch = searchParams.get("search")?.trim().toLowerCase() || "";

    const { workspace, role } = await requireWorkspaceRole(
      targetWorkspaceId,
      session.user.id,
      "viewer",
    );

    let statusFilter: ProjectStatus | undefined;
    if (rawStatus && rawStatus !== "all") {
      if (!isProjectStatus(rawStatus)) {
        throw new AuthError(
          `Invalid status filter "${rawStatus}".`,
          400,
          "VALIDATION_ERROR",
        );
      }
      statusFilter = rawStatus;
    }

    let formatFilter: ProjectFormat | undefined;
    if (rawFormat && rawFormat !== "all") {
      if (!isProjectFormat(rawFormat)) {
        throw new AuthError(
          `Invalid format filter "${rawFormat}".`,
          400,
          "VALIDATION_ERROR",
        );
      }
      formatFilter = rawFormat;
    }

    const db = getDb();

    const totalCountRow = db
      .select({ value: count() })
      .from(projects)
      .where(eq(projects.workspaceId, workspace.id))
      .get();

    const conditions = [eq(projects.workspaceId, workspace.id)];
    if (statusFilter) {
      conditions.push(eq(projects.status, statusFilter));
    }
    if (formatFilter) {
      conditions.push(eq(projects.format, formatFilter));
    }

    let rows = db
      .select()
      .from(projects)
      .where(and(...conditions))
      .orderBy(desc(projects.updatedAt), desc(projects.createdAt))
      .all();

    if (rawSearch) {
      rows = rows.filter((row) => {
        const tags = safeParseTags(row.tagsJson);
        return (
          row.title.toLowerCase().includes(rawSearch) ||
          row.slug.toLowerCase().includes(rawSearch) ||
          row.tagline.toLowerCase().includes(rawSearch) ||
          row.genre.toLowerCase().includes(rawSearch) ||
          tags.some((t) => t.toLowerCase().includes(rawSearch))
        );
      });
    }

    const projectIds = rows.map((r) => r.id);
    const sceneCountMap = new Map<string, number>();
    const charCountMap = new Map<string, number>();
    const releaseCountMap = new Map<string, number>();

    if (projectIds.length > 0) {
      const sceneCounts = db
        .select({ projectId: scenes.projectId, total: count() })
        .from(scenes)
        .where(inArray(scenes.projectId, projectIds))
        .groupBy(scenes.projectId)
        .all();
      for (const entry of sceneCounts) {
        sceneCountMap.set(entry.projectId, entry.total);
      }

      const charCounts = db
        .select({ projectId: characters.projectId, total: count() })
        .from(characters)
        .where(inArray(characters.projectId, projectIds))
        .groupBy(characters.projectId)
        .all();
      for (const entry of charCounts) {
        charCountMap.set(entry.projectId, entry.total);
      }

      const relCounts = db
        .select({ projectId: releases.projectId, total: count() })
        .from(releases)
        .where(inArray(releases.projectId, projectIds))
        .groupBy(releases.projectId)
        .all();
      for (const entry of relCounts) {
        releaseCountMap.set(entry.projectId, entry.total);
      }
    }

    return NextResponse.json({
      workspace: {
        id: workspace.id,
        name: workspace.name,
        slug: workspace.slug,
        plan: workspace.plan,
        role,
      },
      planLimits: getPlanConfig(workspace.plan),
      projectCount: totalCountRow?.value ?? 0,
      projects: rows.map((row) => ({
        ...serializeProject(row),
        sceneCount: sceneCountMap.get(row.id) ?? 0,
        characterCount: charCountMap.get(row.id) ?? 0,
        releaseCount: releaseCountMap.get(row.id) ?? 0,
      })),
    });
  } catch (error) {
    return toErrorResponse(error);
  }
}

export async function POST(req: Request) {
  try {
    const session = await requireAuth(req);
    const body = await parseJsonBody(req);
    const parsed = createProjectSchema.parse(body);

    const targetWorkspaceId = parsed.workspaceId ?? session.workspace.id;
    const { workspace, role } = await requireWorkspaceRole(
      targetWorkspaceId,
      session.user.id,
      "editor",
    );

    assertVisibilityAllowedForPlan(workspace.plan, parsed.visibility);

    // Async password hashing BEFORE entering sync SQLite transaction
    let accessPasswordHash: string | null = null;
    if (parsed.visibility === "password") {
      if (
        typeof parsed.accessPassword !== "string" ||
        parsed.accessPassword.trim().length === 0
      ) {
        throw new AuthError(
          "An access password is required when visibility is set to password.",
          400,
          "ACCESS_PASSWORD_REQUIRED",
        );
      }
      if (parsed.accessPassword.length < MIN_ACCESS_PASSWORD_LENGTH) {
        throw new AuthError(
          `Access password must be at least ${MIN_ACCESS_PASSWORD_LENGTH} characters long.`,
          400,
          "INVALID_ACCESS_PASSWORD",
        );
      }
      accessPasswordHash = await hashPassword(parsed.accessPassword);
    }

    // Validate explicit slug OR pre-allocate auto slug BEFORE sync tx
    const hasExplicitSlug =
      typeof parsed.slug === "string" && parsed.slug.length > 0;
    const explicitSlug = hasExplicitSlug
      ? validateExplicitSlug(parsed.slug as string)
      : undefined;
    const preallocatedSlug = hasExplicitSlug
      ? undefined
      : await preallocateAutoSlug(parsed.title);

    const normalizedTags = normalizeTags(parsed.tags);
    const nowIso = new Date().toISOString();
    const db = getDb();

    const created = db.transaction(
      (tx) => {
        const freshWorkspace = assertProjectQuotaInTx(tx, workspace.id);
        assertVisibilityAllowedForPlan(freshWorkspace.plan, parsed.visibility);

        const resolvedSlug = finalizeSlugInTx(tx, {
          explicitSlug,
          preallocatedSlug,
          baseInput: parsed.title,
        });

        const projectId = generateProjectId();

        const projectRow: ProjectRow = {
          id: projectId,
          workspaceId: freshWorkspace.id,
          authorId: session.user.id,
          title: parsed.title,
          slug: resolvedSlug,
          tagline: parsed.tagline,
          description: parsed.description,
          format: parsed.format,
          genre: parsed.genre,
          tagsJson: JSON.stringify(normalizedTags),
          coverWorldPack: parsed.coverWorldPack,
          coverAccent: parsed.coverAccent,
          visibility: parsed.visibility,
          accessPasswordHash,
          status: "draft",
          activeReleaseId: null,
          forkedFromProjectId: null,
          allowEmbed: parsed.allowEmbed ? 1 : 0,
          allowFork: parsed.allowFork ? 1 : 0,
          viewCount: 0,
          reactionCount: 0,
          createdAt: nowIso,
          updatedAt: nowIso,
        };

        tx.insert(projects).values(projectRow).run();

        const createdCharacters: CharacterRow[] = [];
        const createdScenes: SceneRow[] = [];

        if (parsed.seedStarter) {
          const starterCharId = generateCharacterId();
          const starterSceneId = generateSceneId();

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
            eyeColor: parsed.coverAccent,
            accentColor: parsed.coverAccent,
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
            worldPack: parsed.coverWorldPack,
            timeOfDay: "dusk",
            atmosphere: "sakura",
            speakerName: starterCharacter.name,
            speakerCharacterId: starterCharId,
            speakerEmotion: "calm",
            speakerPosition: "center",
            narration: `Late afternoon light settles across ${parsed.title}, marking the first cut on the production sheet.`,
            dialogue:
              '"The stage is set. Let us test the framing and write the first turning point."',
            choicesJson: "[]",
            cameraNote:
              "35mm establishing wide shot easing into a medium portrait.",
            createdAt: nowIso,
            updatedAt: nowIso,
          };

          tx.insert(characters).values(starterCharacter).run();
          tx.insert(scenes).values(starterScene).run();
          createdCharacters.push(starterCharacter);
          createdScenes.push(starterScene);
        }

        return {
          project: projectRow,
          characters: createdCharacters,
          scenes: createdScenes,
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

    return NextResponse.json(
      {
        project: serializeProject(created.project),
        scenes: created.scenes.map(serializeScene),
        characters: created.characters.map(serializeCharacter),
        role,
      },
      { status: 201 },
    );
  } catch (error) {
    return toErrorResponse(error);
  }
}
