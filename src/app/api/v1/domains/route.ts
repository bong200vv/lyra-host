import { desc, eq } from "drizzle-orm";
import { z } from "zod";
import { getDb } from "@/db";
import { customDomains } from "@/db/schema";
import { parseJsonBody } from "@/lib/auth/errors";
import {
  requireApiAuth,
  resolveProjectForV1,
  resolveWorkspaceForV1,
  toV1ErrorResponse,
  v1Json,
  type RateLimitResult,
} from "@/lib/api-keys";
import {
  createProjectCustomDomain,
  serializeCustomDomainDto,
} from "@/lib/domains";
import { canUseCustomDomains } from "@/lib/plans";

export const dynamic = "force-dynamic";

const createTopLevelDomainV1Schema = z.object({
  projectId: z.string().trim().min(1, "projectId is required.").max(80),
  hostname: z.string().trim().min(1, "hostname is required.").max(300),
});

export async function GET(req: Request) {
  let rateLimit: RateLimitResult | null = null;
  try {
    const auth = await requireApiAuth(req, {
      anyScopes: ["domains:write", "projects:read"],
    });
    rateLimit = auth.rateLimit;

    const url = new URL(req.url);
    const projectId = url.searchParams.get("projectId")?.trim();
    const workspaceIdParam = url.searchParams.get("workspaceId")?.trim();
    const db = getDb();

    if (projectId) {
      const { project, workspace } = await resolveProjectForV1(
        auth,
        projectId,
        "viewer",
      );

      const rows = db
        .select()
        .from(customDomains)
        .where(eq(customDomains.projectId, project.id))
        .orderBy(desc(customDomains.createdAt))
        .all();

      return v1Json(
        {
          projectId: project.id,
          domains: rows.map((row) => serializeCustomDomainDto(row)),
          plan: workspace.plan,
          customDomainsEnabled: canUseCustomDomains(workspace.plan),
        },
        { status: 200 },
        rateLimit,
      );
    }

    const { workspace } = await resolveWorkspaceForV1(
      auth,
      workspaceIdParam || undefined,
      "viewer",
    );

    const rows = db
      .select()
      .from(customDomains)
      .where(eq(customDomains.workspaceId, workspace.id))
      .orderBy(desc(customDomains.createdAt))
      .all();

    return v1Json(
      {
        workspaceId: workspace.id,
        domains: rows.map((row) => serializeCustomDomainDto(row)),
        plan: workspace.plan,
        customDomainsEnabled: canUseCustomDomains(workspace.plan),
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
    const auth = await requireApiAuth(req, { requiredScope: "domains:write" });
    rateLimit = auth.rateLimit;

    const rawBody = await parseJsonBody<unknown>(req);
    const parsed = createTopLevelDomainV1Schema.parse(rawBody);

    const { project, workspace } = await resolveProjectForV1(
      auth,
      parsed.projectId,
      "editor",
    );

    const dto = createProjectCustomDomain({
      project,
      workspace,
      hostname: parsed.hostname,
    });

    return v1Json(
      {
        domain: dto,
        dnsInstructions: dto.dnsInstructions,
      },
      { status: 201 },
      rateLimit,
    );
  } catch (error) {
    return toV1ErrorResponse(error, rateLimit);
  }
}
