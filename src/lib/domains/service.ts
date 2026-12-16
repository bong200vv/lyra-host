import crypto from "node:crypto";
import { count, eq } from "drizzle-orm";
import { getDb } from "@/db";
import {
  customDomains,
  projects,
  workspaces,
  type ProjectRow,
  type WorkspaceRow,
} from "@/db/schema";
import { AuthError } from "@/lib/auth/errors";
import { canUseCustomDomains } from "@/lib/plans";
import { validateCustomHostname } from "./validation";
import { serializeCustomDomainDto, type CustomDomainDto } from "./verifier";

export const MAX_DOMAINS_PER_PROJECT = 20;

export function assertCustomDomainPlanAllowed(workspace: WorkspaceRow): void {
  if (!canUseCustomDomains(workspace.plan)) {
    throw new AuthError(
      "Custom domains require the Creator plan or higher. Upgrade your workspace to connect a custom domain.",
      403,
      "PLAN_UPGRADE_REQUIRED",
      { plan: workspace.plan, feature: "customDomains" },
    );
  }
}

/**
 * Atomically validates plan entitlement, custom hostname format, global uniqueness,
 * and per-project domain cap inside an IMMEDIATE SQLite transaction, then inserts
 * the custom domain record and returns its serialized DTO with DNS instructions.
 */
export function createProjectCustomDomain(params: {
  project: ProjectRow;
  workspace: WorkspaceRow;
  hostname: string;
}): CustomDomainDto {
  const { project, workspace, hostname } = params;

  assertCustomDomainPlanAllowed(workspace);

  const hostCheck = validateCustomHostname(hostname);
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
  const db = getDb();

  const inserted = db.transaction(
    (tx) => {
      const freshWorkspace = tx
        .select()
        .from(workspaces)
        .where(eq(workspaces.id, project.workspaceId))
        .get();

      if (!freshWorkspace) {
        throw new AuthError("Workspace not found", 404, "WORKSPACE_NOT_FOUND");
      }

      assertCustomDomainPlanAllowed(freshWorkspace);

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

  return serializeCustomDomainDto(inserted);
}
