import { desc, eq } from "drizzle-orm";
import { NextResponse } from "next/server";
import { z } from "zod";
import { getDb } from "@/db";
import { deployLogs, projects, releases } from "@/db/schema";
import { AuthError, parseJsonBody, requireAuth, requireWorkspaceRole } from "@/lib/auth";
import {
  buildEmbedProjectUrl,
  buildHostedProjectUrl,
  buildSubdomainUrl,
  getStorageDriver,
} from "@/lib/env";
import { getPlanConfig } from "@/lib/plans";
import { publishProject, serializeRelease } from "@/lib/publishing";
import { toPublishErrorResponse } from "./_helpers";

export const dynamic = "force-dynamic";

const publishBodySchema = z.object({
  projectId: z.string().trim().min(1, "projectId is required.").max(80),
  commitMessage: z.string().trim().max(200).optional(),
});

export async function GET(req: Request) {
  try {
    const session = await requireAuth(req);
    const url = new URL(req.url);
    const projectId = url.searchParams.get("projectId")?.trim();

    if (!projectId) {
      throw new AuthError(
        "projectId query parameter is required.",
        400,
        "VALIDATION_ERROR",
      );
    }

    const db = getDb();
    const project = db
      .select()
      .from(projects)
      .where(eq(projects.id, projectId))
      .get();

    if (!project) {
      throw new AuthError("Project not found", 404, "PROJECT_NOT_FOUND");
    }

    const { workspace, role } = await requireWorkspaceRole(
      project.workspaceId,
      session.user.id,
      "viewer",
    );

    const projectReleases = db
      .select()
      .from(releases)
      .where(eq(releases.projectId, project.id))
      .orderBy(desc(releases.versionNumber))
      .all();

    const projectLogs = db
      .select()
      .from(deployLogs)
      .where(eq(deployLogs.projectId, project.id))
      .orderBy(desc(deployLogs.createdAt))
      .limit(100)
      .all();

    const serializedReleases = projectReleases.map(serializeRelease);
    const activeRelease = project.activeReleaseId
      ? (serializedReleases.find((r) => r.id === project.activeReleaseId) ?? null)
      : null;

    const planCfg = getPlanConfig(workspace.plan);

    return NextResponse.json(
      {
        project: {
          id: project.id,
          slug: project.slug,
          title: project.title,
          status: project.status,
          visibility: project.visibility,
          activeReleaseId: project.activeReleaseId,
          liveUrl: buildHostedProjectUrl(project.slug),
          subdomainUrl: buildSubdomainUrl(project.slug),
          embedUrl: buildEmbedProjectUrl(project.slug),
        },
        activeRelease,
        releases: serializedReleases,
        logs: projectLogs,
        storage: {
          driver: getStorageDriver(),
          usedBytes: workspace.storageBytesUsed,
          limitBytes: planCfg.maxStorageBytes,
        },
        role,
      },
      { status: 200 },
    );
  } catch (error) {
    return toPublishErrorResponse(error);
  }
}

export async function POST(req: Request) {
  try {
    const session = await requireAuth(req);
    const rawContentType = req.headers.get("content-type");
    if (rawContentType !== null && rawContentType.trim().length > 0) {
      const baseMime = rawContentType.split(";")[0]?.trim().toLowerCase() ?? "";
      if (baseMime !== "application/json" && !baseMime.endsWith("+json")) {
        throw new AuthError(
          `Unsupported Content-Type "${baseMime || "unknown"}". Expected application/json.`,
          415,
          "UNSUPPORTED_MEDIA_TYPE",
        );
      }
    }
    const rawBody = await parseJsonBody<unknown>(req);
    const parsed = publishBodySchema.parse(rawBody);

    const result = await publishProject(
      parsed.projectId,
      session.user.id,
      parsed.commitMessage,
    );

    return NextResponse.json(result, { status: 201 });
  } catch (error) {
    return toPublishErrorResponse(error);
  }
}
