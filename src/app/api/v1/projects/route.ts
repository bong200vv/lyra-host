import { AuthError, parseJsonBody } from "@/lib/auth/errors";
import {
  createPublishReadyProject,
  isProjectFormatValue,
  isProjectStatusValue,
  listWorkspaceProjects,
  requireApiAuth,
  resolveWorkspaceForV1,
  toV1ErrorResponse,
  v1CreateProjectSchema,
  v1Json,
  type RateLimitResult,
} from "@/lib/api-keys";
import { getPlanConfig } from "@/lib/plans";
import type { ProjectFormat, ProjectStatus } from "@/lib/types";

export const dynamic = "force-dynamic";

function parseBoundedIntParam(
  raw: string | null,
  name: string,
  fallback: number,
  min: number,
  max: number,
): number {
  if (raw === null || raw.trim() === "") {
    return fallback;
  }
  const trimmed = raw.trim();
  if (!/^\d+$/.test(trimmed)) {
    throw new AuthError(
      `${name} must be an integer between ${min} and ${max}.`,
      400,
      "VALIDATION_ERROR",
    );
  }
  const value = Number.parseInt(trimmed, 10);
  if (!Number.isSafeInteger(value) || value < min || value > max) {
    throw new AuthError(
      `${name} must be an integer between ${min} and ${max}.`,
      400,
      "VALIDATION_ERROR",
    );
  }
  return value;
}

export async function GET(req: Request) {
  let rateLimit: RateLimitResult | null = null;
  try {
    const auth = await requireApiAuth(req, { requiredScope: "projects:read" });
    rateLimit = auth.rateLimit;

    const { searchParams } = new URL(req.url);
    const requestedWorkspaceId = searchParams.get("workspaceId");
    const rawStatus = searchParams.get("status")?.trim() || "";
    const rawFormat = searchParams.get("format")?.trim() || "";
    const rawSearch = searchParams.get("search")?.trim() || "";

    const limit = parseBoundedIntParam(
      searchParams.get("limit"),
      "limit",
      50,
      1,
      100,
    );
    const offset = parseBoundedIntParam(
      searchParams.get("offset"),
      "offset",
      0,
      0,
      100_000,
    );

    const { workspace, role } = await resolveWorkspaceForV1(
      auth,
      requestedWorkspaceId,
      "viewer",
    );

    let statusFilter: ProjectStatus | undefined;
    if (rawStatus && rawStatus !== "all") {
      if (!isProjectStatusValue(rawStatus)) {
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
      if (!isProjectFormatValue(rawFormat)) {
        throw new AuthError(
          `Invalid format filter "${rawFormat}".`,
          400,
          "VALIDATION_ERROR",
        );
      }
      formatFilter = rawFormat;
    }

    const result = listWorkspaceProjects({
      workspaceId: workspace.id,
      status: statusFilter,
      format: formatFilter,
      search: rawSearch,
      limit,
      offset,
    });

    return v1Json(
      {
        projects: result.projects,
        total: result.total,
        projectCount: result.projectCount,
        limit: result.limit,
        offset: result.offset,
        workspace: {
          id: workspace.id,
          name: workspace.name,
          slug: workspace.slug,
          plan: workspace.plan,
          ...(role ? { role } : {}),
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

export async function POST(req: Request) {
  let rateLimit: RateLimitResult | null = null;
  try {
    const auth = await requireApiAuth(req, { requiredScope: "projects:write" });
    rateLimit = auth.rateLimit;

    const rawBody = await parseJsonBody<unknown>(req);
    const parsed = v1CreateProjectSchema.parse(rawBody);

    const { workspace } = await resolveWorkspaceForV1(
      auth,
      parsed.workspaceId,
      "editor",
    );

    const created = await createPublishReadyProject({
      workspace,
      authorId: auth.actorUserId,
      input: parsed,
    });

    return v1Json(created, { status: 201 }, rateLimit);
  } catch (error) {
    return toV1ErrorResponse(error, rateLimit);
  }
}
