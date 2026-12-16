import { asc, desc, eq } from "drizzle-orm";
import { NextResponse } from "next/server";
import { z } from "zod";
import { getDb } from "@/db";
import {
  characters,
  customDomains,
  projects,
  releases,
  scenes,
  workspaces,
} from "@/db/schema";
import {
  AuthError,
  hashPassword,
  hasRequiredRole,
  parseJsonBody,
  requireAuth,
  toErrorResponse,
} from "@/lib/auth";
import { getPlanConfig } from "@/lib/plans";
import { emitPublishWebhookEvent } from "@/lib/publishing/webhook-bridge";
import {
  PROJECT_FORMATS,
  PROJECT_STATUSES,
  VISIBILITIES,
  WORLD_PACKS,
} from "@/lib/types";
import {
  assertVisibilityAllowedForPlan,
  finalizeSlugInTx,
  hexColorSchema,
  MIN_ACCESS_PASSWORD_LENGTH,
  normalizeTags,
  requireProjectAccess,
  serializeCharacter,
  serializeCustomDomain,
  serializeProject,
  serializeReleaseSummary,
  serializeScene,
  validateExplicitSlug,
} from "../_helpers";

export const dynamic = "force-dynamic";

const updateProjectSchema = z.object({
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

export async function GET(
  req: Request,
  context: { params: Promise<{ projectId: string }> },
) {
  try {
    const { projectId } = await context.params;
    const session = await requireAuth(req);
    const { project, workspace, role } = await requireProjectAccess(
      projectId,
      session.user.id,
      "viewer",
    );

    const db = getDb();

    const projectScenes = db
      .select()
      .from(scenes)
      .where(eq(scenes.projectId, project.id))
      .orderBy(asc(scenes.orderIndex), asc(scenes.createdAt), asc(scenes.id))
      .all();

    const projectCharacters = db
      .select()
      .from(characters)
      .where(eq(characters.projectId, project.id))
      .orderBy(asc(characters.createdAt), asc(characters.id))
      .all();

    const projectReleases = db
      .select()
      .from(releases)
      .where(eq(releases.projectId, project.id))
      .orderBy(desc(releases.versionNumber))
      .all();

    const projectDomains = db
      .select()
      .from(customDomains)
      .where(eq(customDomains.projectId, project.id))
      .orderBy(desc(customDomains.createdAt))
      .all();

    return NextResponse.json({
      project: serializeProject(project),
      scenes: projectScenes.map(serializeScene),
      characters: projectCharacters.map(serializeCharacter),
      releases: projectReleases.map(serializeReleaseSummary),
      customDomains: projectDomains.map(serializeCustomDomain),
      workspace: {
        id: workspace.id,
        name: workspace.name,
        slug: workspace.slug,
        plan: workspace.plan,
      },
      role,
      planLimits: getPlanConfig(workspace.plan),
    });
  } catch (error) {
    return toErrorResponse(error);
  }
}

export async function PATCH(
  req: Request,
  context: { params: Promise<{ projectId: string }> },
) {
  try {
    const { projectId } = await context.params;
    const session = await requireAuth(req);
    const { project, workspace, role } = await requireProjectAccess(
      projectId,
      session.user.id,
      "editor",
    );

    const body = await parseJsonBody(req);
    const parsed = updateProjectSchema.parse(body);

    const nextVisibility = parsed.visibility ?? project.visibility;
    if (parsed.visibility !== undefined) {
      assertVisibilityAllowedForPlan(workspace.plan, parsed.visibility);
    }

    // Visibility & access password state machine (hash BEFORE sync tx)
    let nextPasswordHash: string | null = project.accessPasswordHash;
    if (nextVisibility !== "password") {
      nextPasswordHash = null;
    } else {
      if (parsed.accessPassword === null) {
        throw new AuthError(
          "An access password is required while visibility is set to password.",
          400,
          "ACCESS_PASSWORD_REQUIRED",
        );
      } else if (
        parsed.accessPassword === undefined ||
        parsed.accessPassword === ""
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
          parsed.accessPassword.trim().length === 0 ||
          parsed.accessPassword.length < MIN_ACCESS_PASSWORD_LENGTH
        ) {
          throw new AuthError(
            `Access password must be at least ${MIN_ACCESS_PASSWORD_LENGTH} characters long.`,
            400,
            "INVALID_ACCESS_PASSWORD",
          );
        }
        nextPasswordHash = await hashPassword(parsed.accessPassword);
      }
    }

    const explicitSlug =
      parsed.slug !== undefined ? validateExplicitSlug(parsed.slug) : undefined;

    const nowIso = new Date().toISOString();
    const db = getDb();

    const updated = db.transaction(
      (tx) => {
        const current = tx
          .select()
          .from(projects)
          .where(eq(projects.id, projectId))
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

        if (parsed.visibility !== undefined) {
          assertVisibilityAllowedForPlan(freshWorkspace.plan, parsed.visibility);
        }

        const nextStatus = parsed.status ?? current.status;
        if (
          parsed.status !== undefined &&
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
                baseInput: parsed.title ?? current.title,
                excludeProjectId: projectId,
              })
            : current.slug;

        const nextTagsJson =
          parsed.tags !== undefined
            ? JSON.stringify(normalizeTags(parsed.tags))
            : current.tagsJson;

        tx.update(projects)
          .set({
            title: parsed.title ?? current.title,
            slug: resolvedSlug,
            tagline: parsed.tagline ?? current.tagline,
            description: parsed.description ?? current.description,
            format: parsed.format ?? current.format,
            genre: parsed.genre ?? current.genre,
            tagsJson: nextTagsJson,
            coverWorldPack: parsed.coverWorldPack ?? current.coverWorldPack,
            coverAccent: parsed.coverAccent ?? current.coverAccent,
            visibility: nextVisibility,
            status: nextStatus,
            accessPasswordHash: nextPasswordHash,
            allowEmbed:
              parsed.allowEmbed !== undefined
                ? parsed.allowEmbed
                  ? 1
                  : 0
                : current.allowEmbed,
            allowFork:
              parsed.allowFork !== undefined
                ? parsed.allowFork
                  ? 1
                  : 0
                : current.allowFork,
            updatedAt: nowIso,
          })
          .where(eq(projects.id, projectId))
          .run();

        const refreshed = tx
          .select()
          .from(projects)
          .where(eq(projects.id, projectId))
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

    return NextResponse.json({
      project: serializeProject(updated),
      role,
    });
  } catch (error) {
    return toErrorResponse(error);
  }
}

export async function DELETE(
  req: Request,
  context: { params: Promise<{ projectId: string }> },
) {
  try {
    const { projectId } = await context.params;
    const session = await requireAuth(req);
    const { project, role } = await requireProjectAccess(
      projectId,
      session.user.id,
      "editor",
    );

    const canDelete =
      hasRequiredRole(role, "admin") || project.authorId === session.user.id;
    if (!canDelete) {
      throw new AuthError(
        "Only workspace admins, owners, or the project author can delete this project.",
        403,
        "INSUFFICIENT_ROLE",
      );
    }

    const db = getDb();
    db.transaction(
      (tx) => {
        tx.update(projects)
          .set({ activeReleaseId: null })
          .where(eq(projects.id, projectId))
          .run();

        tx.update(projects)
          .set({ forkedFromProjectId: null })
          .where(eq(projects.forkedFromProjectId, projectId))
          .run();

        tx.delete(projects).where(eq(projects.id, projectId)).run();
      },
      { behavior: "immediate" },
    );

    await emitPublishWebhookEvent(project.workspaceId, "project.deleted", {
      projectId: project.id,
      slug: project.slug,
      title: project.title,
      deletedById: session.user.id,
      deletedAt: new Date().toISOString(),
    });

    return NextResponse.json({
      ok: true,
      deletedProjectId: projectId,
    });
  } catch (error) {
    return toErrorResponse(error);
  }
}
