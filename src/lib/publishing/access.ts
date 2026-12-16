import { and, eq } from "drizzle-orm";
import { getDb } from "@/db";
import {
  projects,
  releases,
  workspaceMembers,
  workspaces,
  type ProjectRow,
  type ReleaseRow,
  type WorkspaceRow,
} from "@/db/schema";
import { getCurrentSession } from "@/lib/auth/session";
import { hasMonthlyVisitsQuota, shouldShowPlatformBadge } from "@/lib/plans";
import type { ReleaseSnapshot, WorkspaceRole } from "@/lib/types";
import { parseReleaseSnapshot } from "./snapshot";
import { hasValidProjectUnlockCookie } from "./unlock-cookie";

export type ProjectAccessDecision =
  | {
      allowed: true;
      reason:
        | "public"
        | "unlisted"
        | "workspace_member"
        | "password_unlocked"
        | "email_unlocked";
      viewerUserId: string | null;
      isWorkspaceMember: boolean;
      memberRole: WorkspaceRole | null;
    }
  | {
      allowed: false;
      reason:
        | "draft"
        | "paused"
        | "private_requires_auth"
        | "private_forbidden"
        | "password_required"
        | "email_gate_required";
      viewerUserId: string | null;
      isWorkspaceMember: boolean;
      memberRole: WorkspaceRole | null;
    };

export type HostedAccessOutcome =
  | { kind: "not_found" }
  | {
      kind: "paused";
      reason: "project_paused" | "quota_exceeded";
      slug: string;
    }
  | { kind: "forbidden_private"; slug: string }
  | { kind: "gate_password"; projectId: string; slug: string }
  | { kind: "gate_email"; projectId: string; slug: string }
  | { kind: "embed_disabled"; slug: string }
  | {
      kind: "allowed";
      project: ProjectRow;
      workspace: WorkspaceRow;
      release: ReleaseRow;
      snapshot: ReleaseSnapshot | null;
      isWorkspaceMember: boolean;
      memberRole: WorkspaceRole | null;
      isAuthenticated: boolean;
      showPlatformBadge: boolean;
    };

async function resolveViewerMembership(
  workspaceId: string,
  req?: Request,
): Promise<{
  viewerUserId: string | null;
  isWorkspaceMember: boolean;
  memberRole: WorkspaceRole | null;
}> {
  let session = null;
  try {
    session = await getCurrentSession(req);
  } catch {
    session = null;
  }

  if (!session) {
    return {
      viewerUserId: null,
      isWorkspaceMember: false,
      memberRole: null,
    };
  }

  const db = getDb();
  const membership = db
    .select({ role: workspaceMembers.role })
    .from(workspaceMembers)
    .where(
      and(
        eq(workspaceMembers.workspaceId, workspaceId),
        eq(workspaceMembers.userId, session.user.id),
      ),
    )
    .get();

  return {
    viewerUserId: session.user.id,
    isWorkspaceMember: Boolean(membership),
    memberRole: membership?.role ?? null,
  };
}

export function loadActiveReleaseSnapshot(
  project: ProjectRow,
): { release: ReleaseRow; snapshot: ReleaseSnapshot } | null {
  if (!project.activeReleaseId) {
    return null;
  }
  const db = getDb();
  const release = db
    .select()
    .from(releases)
    .where(
      and(
        eq(releases.id, project.activeReleaseId),
        eq(releases.projectId, project.id),
      ),
    )
    .get();

  if (!release) {
    return null;
  }
  const snapshot = parseReleaseSnapshot(release.snapshotJson);
  if (!snapshot) {
    return null;
  }
  return { release, snapshot };
}

/**
 * Single source of truth for per-project visibility & unlock gate enforcement.
 * - `private` grants access only to authenticated workspace members.
 * - `password` and `email_gate` ALWAYS require a valid signed unlock cookie (never auto-bypassed).
 * - `paused` or exceeded monthly visits quota returns `paused`.
 */
export async function evaluateProjectAccess(
  project: ProjectRow,
  req?: Request,
): Promise<ProjectAccessDecision> {
  const { viewerUserId, isWorkspaceMember, memberRole } =
    await resolveViewerMembership(project.workspaceId, req);

  if (
    !project.activeReleaseId ||
    (project.status !== "published" && project.status !== "paused")
  ) {
    return {
      allowed: false,
      reason: "draft",
      viewerUserId,
      isWorkspaceMember,
      memberRole,
    };
  }

  if (project.visibility === "private" && !isWorkspaceMember) {
    return {
      allowed: false,
      reason: viewerUserId ? "private_forbidden" : "private_requires_auth",
      viewerUserId,
      isWorkspaceMember,
      memberRole,
    };
  }

  if (project.status === "paused") {
    return {
      allowed: false,
      reason: "paused",
      viewerUserId,
      isWorkspaceMember,
      memberRole,
    };
  }

  const db = getDb();
  const workspace = db
    .select()
    .from(workspaces)
    .where(eq(workspaces.id, project.workspaceId))
    .get();

  if (
    workspace &&
    !hasMonthlyVisitsQuota(workspace.plan, workspace.monthlyVisitsUsed).allowed
  ) {
    return {
      allowed: false,
      reason: "paused",
      viewerUserId,
      isWorkspaceMember,
      memberRole,
    };
  }

  switch (project.visibility) {
    case "public":
      return {
        allowed: true,
        reason: "public",
        viewerUserId,
        isWorkspaceMember,
        memberRole,
      };
    case "unlisted":
      return {
        allowed: true,
        reason: "unlisted",
        viewerUserId,
        isWorkspaceMember,
        memberRole,
      };
    case "private":
      if (isWorkspaceMember) {
        return {
          allowed: true,
          reason: "workspace_member",
          viewerUserId,
          isWorkspaceMember,
          memberRole,
        };
      }
      return {
        allowed: false,
        reason: viewerUserId ? "private_forbidden" : "private_requires_auth",
        viewerUserId,
        isWorkspaceMember,
        memberRole,
      };
    case "password": {
      const unlocked = await hasValidProjectUnlockCookie(project, req);
      if (unlocked) {
        return {
          allowed: true,
          reason: "password_unlocked",
          viewerUserId,
          isWorkspaceMember,
          memberRole,
        };
      }
      return {
        allowed: false,
        reason: "password_required",
        viewerUserId,
        isWorkspaceMember,
        memberRole,
      };
    }
    case "email_gate": {
      const unlocked = await hasValidProjectUnlockCookie(project, req);
      if (unlocked) {
        return {
          allowed: true,
          reason: "email_unlocked",
          viewerUserId,
          isWorkspaceMember,
          memberRole,
        };
      }
      return {
        allowed: false,
        reason: "email_gate_required",
        viewerUserId,
        isWorkspaceMember,
        memberRole,
      };
    }
  }
}

/**
 * Resolves full hosted showcase or embed access by slug with zero metadata leakage
 * on private, locked, paused, or draft projects.
 */
export async function resolveHostedAccessBySlug(
  rawSlug: string,
  options: {
    mode: "viewer" | "embed";
    req?: Request;
    parseSnapshot?: boolean;
  },
): Promise<HostedAccessOutcome> {
  const slug = rawSlug.trim().toLowerCase();
  if (!slug) {
    return { kind: "not_found" };
  }

  const db = getDb();
  const row = db
    .select({
      project: projects,
      workspace: workspaces,
    })
    .from(projects)
    .innerJoin(workspaces, eq(projects.workspaceId, workspaces.id))
    .where(eq(projects.slug, slug))
    .get();

  if (!row) {
    return { kind: "not_found" };
  }

  const { project, workspace } = row;

  if (
    !project.activeReleaseId ||
    (project.status !== "published" && project.status !== "paused")
  ) {
    return { kind: "not_found" };
  }

  const release = db
    .select()
    .from(releases)
    .where(
      and(
        eq(releases.id, project.activeReleaseId),
        eq(releases.projectId, project.id),
      ),
    )
    .get();

  if (!release) {
    return { kind: "not_found" };
  }

  const { viewerUserId, isWorkspaceMember, memberRole } =
    await resolveViewerMembership(project.workspaceId, options.req);

  if (project.visibility === "private" && !isWorkspaceMember) {
    return { kind: "forbidden_private", slug: project.slug };
  }

  if (project.status === "paused") {
    return {
      kind: "paused",
      reason: "project_paused",
      slug: project.slug,
    };
  }

  if (
    !hasMonthlyVisitsQuota(workspace.plan, workspace.monthlyVisitsUsed).allowed
  ) {
    return {
      kind: "paused",
      reason: "quota_exceeded",
      slug: project.slug,
    };
  }

  if (options.mode === "embed" && project.allowEmbed !== 1) {
    return { kind: "embed_disabled", slug: project.slug };
  }

  if (project.visibility === "password") {
    const unlocked = await hasValidProjectUnlockCookie(project, options.req);
    if (!unlocked) {
      return {
        kind: "gate_password",
        projectId: project.id,
        slug: project.slug,
      };
    }
  } else if (project.visibility === "email_gate") {
    const unlocked = await hasValidProjectUnlockCookie(project, options.req);
    if (!unlocked) {
      return {
        kind: "gate_email",
        projectId: project.id,
        slug: project.slug,
      };
    }
  }

  const shouldParse = options.parseSnapshot !== false;
  let snapshot: ReleaseSnapshot | null = null;
  if (shouldParse) {
    snapshot = parseReleaseSnapshot(release.snapshotJson);
    if (!snapshot) {
      return { kind: "not_found" };
    }
  }

  return {
    kind: "allowed",
    project,
    workspace,
    release,
    snapshot,
    isWorkspaceMember,
    memberRole,
    isAuthenticated: Boolean(viewerUserId),
    showPlatformBadge: shouldShowPlatformBadge(workspace.plan),
  };
}
