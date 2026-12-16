import { desc, eq } from "drizzle-orm";
import { getDb } from "@/db";
import { deployLogs, releases } from "@/db/schema";
import {
  requireApiAuth,
  resolveProjectForV1,
  toV1ErrorResponse,
  v1Json,
  type RateLimitResult,
} from "@/lib/api-keys";
import {
  buildEmbedProjectUrl,
  buildHostedProjectUrl,
  buildSubdomainUrl,
  getStorageDriver,
} from "@/lib/env";
import { getPlanConfig } from "@/lib/plans";
import { serializeRelease } from "@/lib/publishing";

export const dynamic = "force-dynamic";

export async function GET(
  req: Request,
  context: { params: Promise<{ projectId: string }> },
) {
  let rateLimit: RateLimitResult | null = null;
  try {
    const { projectId } = await context.params;
    const auth = await requireApiAuth(req, {
      anyScopes: ["projects:read", "publish:write"],
    });
    rateLimit = auth.rateLimit;

    const { project, workspace } = await resolveProjectForV1(
      auth,
      projectId,
      "viewer",
    );

    const db = getDb();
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
      ? (serializedReleases.find((r) => r.id === project.activeReleaseId) ??
        null)
      : null;

    const planCfg = getPlanConfig(workspace.plan);

    return v1Json(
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
      },
      { status: 200 },
      rateLimit,
    );
  } catch (error) {
    return toV1ErrorResponse(error, rateLimit);
  }
}
