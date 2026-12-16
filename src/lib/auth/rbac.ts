import { and, eq } from "drizzle-orm";
import { getDb } from "@/db";
import {
  workspaceMembers,
  workspaces,
  type WorkspaceMemberRow,
  type WorkspaceRow,
} from "@/db/schema";
import {
  WORKSPACE_ROLE_RANK,
  type PublicUser,
  type SessionContext,
  type WorkspaceRole,
  type WorkspaceSummary,
} from "@/lib/types";
import {
  AuthError,
  parseJsonBody,
  toErrorResponse,
  toPublicUser,
} from "./errors";
import { getCurrentSession } from "./session";

export {
  AuthError,
  WORKSPACE_ROLE_RANK,
  parseJsonBody,
  toErrorResponse,
  toPublicUser,
};
export type { PublicUser, SessionContext, WorkspaceRole, WorkspaceSummary };

export function hasRequiredRole(
  actual: WorkspaceRole,
  minRole: WorkspaceRole,
): boolean {
  return WORKSPACE_ROLE_RANK[actual] >= WORKSPACE_ROLE_RANK[minRole];
}

export async function requireAuth(req?: Request): Promise<SessionContext> {
  const session = await getCurrentSession(req);
  if (!session) {
    throw new AuthError("Authentication required", 401, "UNAUTHORIZED");
  }
  return session;
}

export async function requireWorkspaceRole(
  workspaceId: string,
  userId: string,
  minRole: WorkspaceRole,
): Promise<{
  workspace: WorkspaceRow;
  membership: WorkspaceMemberRow;
  role: WorkspaceRole;
}> {
  const db = getDb();

  const workspace = db
    .select()
    .from(workspaces)
    .where(eq(workspaces.id, workspaceId))
    .get();

  if (!workspace) {
    throw new AuthError("Workspace not found", 404, "WORKSPACE_NOT_FOUND");
  }

  const membership = db
    .select()
    .from(workspaceMembers)
    .where(
      and(
        eq(workspaceMembers.workspaceId, workspaceId),
        eq(workspaceMembers.userId, userId),
      ),
    )
    .get();

  if (!membership) {
    throw new AuthError(
      "You do not have access to this workspace",
      403,
      "FORBIDDEN",
    );
  }

  if (!hasRequiredRole(membership.role, minRole)) {
    throw new AuthError(
      `This action requires the ${minRole} role or higher`,
      403,
      "INSUFFICIENT_ROLE",
    );
  }

  return {
    workspace,
    membership,
    role: membership.role,
  };
}
