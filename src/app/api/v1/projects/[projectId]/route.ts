import { asc, desc, eq } from "drizzle-orm";
import {
  serializeCharacter,
  serializeCustomDomain,
  serializeProject,
  serializeReleaseSummary,
  serializeScene,
} from "@/app/api/projects/_helpers";
import { getDb } from "@/db";
import {
  characters,
  customDomains,
  releases,
  scenes,
} from "@/db/schema";
import { AuthError, parseJsonBody } from "@/lib/auth/errors";
import { hasRequiredRole } from "@/lib/auth/rbac";
import {
  deleteWorkspaceProject,
  requireApiAuth,
  resolveProjectForV1,
  toV1ErrorResponse,
  updateWorkspaceProject,
  v1Json,
  v1UpdateProjectSchema,
  type RateLimitResult,
} from "@/lib/api-keys";
import { getPlanConfig } from "@/lib/plans";

export const dynamic = "force-dynamic";

export async function GET(
  req: Request,
  context: { params: Promise<{ projectId: string }> },
) {
  let rateLimit: RateLimitResult | null = null;
  try {
    const { projectId } = await context.params;
    const auth = await requireApiAuth(req, { requiredScope: "projects:read" });
    rateLimit = auth.rateLimit;

    const { project, workspace } = await resolveProjectForV1(
      auth,
      projectId,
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

    return v1Json(
      {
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
        planLimits: getPlanConfig(workspace.plan),
      },
      { status: 200 },
      rateLimit,
    );
  } catch (error) {
    return toV1ErrorResponse(error, rateLimit);
  }
}

export async function PATCH(
  req: Request,
  context: { params: Promise<{ projectId: string }> },
) {
  let rateLimit: RateLimitResult | null = null;
  try {
    const { projectId } = await context.params;
    const auth = await requireApiAuth(req, { requiredScope: "projects:write" });
    rateLimit = auth.rateLimit;

    const { project, workspace } = await resolveProjectForV1(
      auth,
      projectId,
      "editor",
    );

    const rawBody = await parseJsonBody<unknown>(req);
    const parsed = v1UpdateProjectSchema.parse(rawBody);

    const updatedProject = await updateWorkspaceProject({
      project,
      workspace,
      input: parsed,
    });

    return v1Json({ project: updatedProject }, { status: 200 }, rateLimit);
  } catch (error) {
    return toV1ErrorResponse(error, rateLimit);
  }
}

export async function DELETE(
  req: Request,
  context: { params: Promise<{ projectId: string }> },
) {
  let rateLimit: RateLimitResult | null = null;
  try {
    const { projectId } = await context.params;
    const auth = await requireApiAuth(req, { requiredScope: "projects:write" });
    rateLimit = auth.rateLimit;

    const { project, role } = await resolveProjectForV1(
      auth,
      projectId,
      "editor",
    );

    if (auth.mode === "session") {
      const canDelete =
        (role !== null && hasRequiredRole(role, "admin")) ||
        project.authorId === auth.session.user.id;
      if (!canDelete) {
        throw new AuthError(
          "Only workspace admins, owners, or the project author can delete this project.",
          403,
          "INSUFFICIENT_ROLE",
        );
      }
    }

    await deleteWorkspaceProject({
      project,
      deletedById: auth.actorUserId,
    });

    return v1Json(
      { ok: true, deletedProjectId: project.id },
      { status: 200 },
      rateLimit,
    );
  } catch (error) {
    return toV1ErrorResponse(error, rateLimit);
  }
}
