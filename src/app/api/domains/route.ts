import crypto from "node:crypto";
import { count, desc, eq } from "drizzle-orm";
import { NextResponse } from "next/server";
import { z } from "zod";
import { getDb } from "@/db";
import { customDomains, projects, workspaces } from "@/db/schema";
import {
  AuthError,
  parseJsonBody,
  requireAuth,
  requireWorkspaceRole,
  toErrorResponse,
} from "@/lib/auth";
import {
  serializeCustomDomainDto,
  validateCustomHostname,
} from "@/lib/domains";
import { canUseCustomDomains } from "@/lib/plans";

export const dynamic = "force-dynamic";

const MAX_DOMAINS_PER_PROJECT = 20;

const createDomainSchema = z.object({
  projectId: z.string().trim().min(1, "projectId is required.").max(80),
  hostname: z.string().trim().min(1, "hostname is required.").max(300),
});

export async function GET(req: Request) {
  try {
    const session = await requireAuth(req);
    const url = new URL(req.url);
    const projectId = url.searchParams.get("projectId")?.trim();
    const workspaceIdParam = url.searchParams.get("workspaceId")?.trim();
    const db = getDb();

    if (projectId) {
      const project = db
        .select()
        .from(projects)
        .where(eq(projects.id, projectId))
        .get();

      if (!project) {
        throw new AuthError("Project not found", 404, "PROJECT_NOT_FOUND");
      }

      const { workspace } = await requireWorkspaceRole(
        project.workspaceId,
        session.user.id,
        "viewer",
      );

      const rows = db
        .select()
        .from(customDomains)
        .where(eq(customDomains.projectId, project.id))
        .orderBy(desc(customDomains.createdAt))
        .all();

      return NextResponse.json(
        {
          domains: rows.map((row) => serializeCustomDomainDto(row)),
          plan: workspace.plan,
          customDomainsEnabled: canUseCustomDomains(workspace.plan),
        },
        { status: 200 },
      );
    }

    const targetWorkspaceId = workspaceIdParam || session.workspace.id;
    const { workspace } = await requireWorkspaceRole(
      targetWorkspaceId,
      session.user.id,
      "viewer",
    );

    const rows = db
      .select()
      .from(customDomains)
      .where(eq(customDomains.workspaceId, workspace.id))
      .orderBy(desc(customDomains.createdAt))
      .all();

    return NextResponse.json(
      {
        domains: rows.map((row) => serializeCustomDomainDto(row)),
        plan: workspace.plan,
        customDomainsEnabled: canUseCustomDomains(workspace.plan),
      },
      { status: 200 },
    );
  } catch (error) {
    return toErrorResponse(error);
  }
}

export async function POST(req: Request) {
  try {
    const session = await requireAuth(req);
    const rawBody = await parseJsonBody<unknown>(req);
    const parsed = createDomainSchema.parse(rawBody);

    const db = getDb();
    const project = db
      .select()
      .from(projects)
      .where(eq(projects.id, parsed.projectId))
      .get();

    if (!project) {
      throw new AuthError("Project not found", 404, "PROJECT_NOT_FOUND");
    }

    const { workspace } = await requireWorkspaceRole(
      project.workspaceId,
      session.user.id,
      "editor",
    );

    if (!canUseCustomDomains(workspace.plan)) {
      throw new AuthError(
        "Custom domains require the Creator plan or higher. Upgrade your workspace to connect a custom domain.",
        403,
        "PLAN_UPGRADE_REQUIRED",
        { plan: workspace.plan, feature: "customDomains" },
      );
    }

    const hostCheck = validateCustomHostname(parsed.hostname);
    if (!hostCheck.valid) {
      throw new AuthError(
        hostCheck.error ?? "Invalid custom hostname.",
        400,
        hostCheck.code ?? "INVALID_HOSTNAME",
      );
    }

    const nowIso = new Date().toISOString();
    const domainId = `dom_${crypto.randomUUID().replace(/-/g, "")}`;
    const verificationToken = crypto.randomBytes(16).toString("hex");

    const inserted = db.transaction(
      (tx) => {
        const freshWorkspace = tx
          .select()
          .from(workspaces)
          .where(eq(workspaces.id, project.workspaceId))
          .get();

        if (!freshWorkspace) {
          throw new AuthError(
            "Workspace not found",
            404,
            "WORKSPACE_NOT_FOUND",
          );
        }

        if (!canUseCustomDomains(freshWorkspace.plan)) {
          throw new AuthError(
            "Custom domains require the Creator plan or higher. Upgrade your workspace to connect a custom domain.",
            403,
            "PLAN_UPGRADE_REQUIRED",
            { plan: freshWorkspace.plan, feature: "customDomains" },
          );
        }

        const freshProject = tx
          .select()
          .from(projects)
          .where(eq(projects.id, project.id))
          .get();

        if (!freshProject) {
          throw new AuthError("Project not found", 404, "PROJECT_NOT_FOUND");
        }

        const existingHost = tx
          .select({ id: customDomains.id })
          .from(customDomains)
          .where(eq(customDomains.hostname, hostCheck.normalized))
          .get();

        if (existingHost) {
          throw new AuthError(
            `Hostname "${hostCheck.normalized}" is already connected to a project.`,
            409,
            "HOSTNAME_TAKEN",
          );
        }

        const countRow = tx
          .select({ value: count() })
          .from(customDomains)
          .where(eq(customDomains.projectId, freshProject.id))
          .get();

        if ((countRow?.value ?? 0) >= MAX_DOMAINS_PER_PROJECT) {
          throw new AuthError(
            `A project can have at most ${MAX_DOMAINS_PER_PROJECT} custom domains.`,
            400,
            "DOMAIN_LIMIT_REACHED",
          );
        }

        return tx
          .insert(customDomains)
          .values({
            id: domainId,
            projectId: freshProject.id,
            workspaceId: freshProject.workspaceId,
            hostname: hostCheck.normalized,
            verificationToken,
            status: "pending",
            sslStatus: "pending",
            lastCheckedAt: null,
            diagnosticsJson: null,
            createdAt: nowIso,
          })
          .returning()
          .get();
      },
      { behavior: "immediate" },
    );

    const dto = serializeCustomDomainDto(inserted);

    return NextResponse.json(
      {
        domain: dto,
        dnsInstructions: dto.dnsInstructions,
      },
      { status: 201 },
    );
  } catch (error) {
    return toErrorResponse(error);
  }
}
