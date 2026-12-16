import { and, eq } from "drizzle-orm";
import { getDb } from "@/db";
import {
  apiKeys,
  customDomains,
  projects,
  webhooks,
  workspaceMembers,
  workspaces,
  type ApiKeyRow,
  type CustomDomainRow,
  type ProjectRow,
  type WebhookRow,
  type WorkspaceRow,
} from "@/db/schema";
import { AuthError } from "@/lib/auth/errors";
import { hasRequiredRole, requireWorkspaceRole } from "@/lib/auth/rbac";
import { getCurrentSession } from "@/lib/auth/session";
import type { SessionContext, WorkspaceRole } from "@/lib/types";
import { RateLimitError, V1ApiError } from "./http";
import { touchApiKeyLastUsed, verifyApiKeyToken } from "./keys";
import { consumeApiRateLimit, type RateLimitResult } from "./rate-limit";
import {
  hasAnyScope,
  hasScope,
  type ExtendedApiKeyScope,
} from "./scopes";

const BEARER_HEADER_REGEX = /^Bearer\s+(\S+)$/i;

export interface ApiKeyAuthContext {
  mode: "api_key";
  workspace: WorkspaceRow;
  apiKey: ApiKeyRow;
  scopes: ExtendedApiKeyScope[];
  actorUserId: string;
  rateLimit: RateLimitResult;
}

export interface SessionApiAuthContext {
  mode: "session";
  session: SessionContext;
  workspace: WorkspaceRow;
  role: WorkspaceRole;
  actorUserId: string;
  rateLimit: RateLimitResult;
}

export type ApiAuthContext = ApiKeyAuthContext | SessionApiAuthContext;

export interface AuthenticateApiOptions {
  requiredScope?: ExtendedApiKeyScope;
  anyScopes?: readonly ExtendedApiKeyScope[];
  allowAnonymous?: boolean;
}

/**
 * Resolves a valid `editor+` actorUserId inside `workspaceId` so API-key
 * publishes/rollbacks satisfy `publishProject`'s internal workspace RBAC check
 * even if the key creator's role later changed.
 */
export function resolveApiKeyActorUserId(
  workspaceId: string,
  createdById: string,
  workspaceOwnerId: string,
): string {
  const db = getDb();
  const creatorMembership = db
    .select({ role: workspaceMembers.role })
    .from(workspaceMembers)
    .where(
      and(
        eq(workspaceMembers.workspaceId, workspaceId),
        eq(workspaceMembers.userId, createdById),
      ),
    )
    .get();

  if (creatorMembership && hasRequiredRole(creatorMembership.role, "editor")) {
    return createdById;
  }

  return workspaceOwnerId;
}

/**
 * Unified REST API v1 & MCP authenticator.
 *
 * Strict precedence: if an `Authorization` header is present at all, it MUST
 * be a valid, non-revoked `Bearer lyra_live_...` API key — NEVER falls back
 * to a session cookie on malformed, unknown, or revoked Bearer headers.
 */
export async function authenticateApiRequest(
  req: Request,
  options: AuthenticateApiOptions = {},
): Promise<ApiAuthContext | null> {
  const authHeader = req.headers.get("authorization");

  if (authHeader !== null) {
    const trimmedHeader = authHeader.trim();
    const match = BEARER_HEADER_REGEX.exec(trimmedHeader);
    if (!match || !match[1]) {
      throw new AuthError(
        "Authorization header must use the format: Bearer <api_key>.",
        401,
        "INVALID_AUTH_HEADER",
      );
    }

    const verified = verifyApiKeyToken(match[1]);
    if (!verified.ok) {
      throw new AuthError(verified.message, 401, verified.code);
    }

    const rateLimit = consumeApiRateLimit(`key:${verified.row.id}`);
    if (!rateLimit.allowed) {
      throw new RateLimitError(rateLimit);
    }

    const db = getDb();
    const workspace = db
      .select()
      .from(workspaces)
      .where(eq(workspaces.id, verified.row.workspaceId))
      .get();

    if (!workspace) {
      throw new V1ApiError(
        "Workspace not found",
        404,
        "WORKSPACE_NOT_FOUND",
        undefined,
        rateLimit,
      );
    }

    touchApiKeyLastUsed(verified.row.id);

    if (
      options.requiredScope &&
      !hasScope(verified.scopes, options.requiredScope)
    ) {
      throw new V1ApiError(
        `API key is missing required scope "${options.requiredScope}".`,
        403,
        "INSUFFICIENT_SCOPE",
        { requiredScope: options.requiredScope },
        rateLimit,
      );
    }

    if (
      options.anyScopes &&
      options.anyScopes.length > 0 &&
      !hasAnyScope(verified.scopes, options.anyScopes)
    ) {
      throw new V1ApiError(
        `API key requires one of scopes: ${options.anyScopes.join(", ")}.`,
        403,
        "INSUFFICIENT_SCOPE",
        { requiredScopes: [...options.anyScopes] },
        rateLimit,
      );
    }

    const actorUserId = resolveApiKeyActorUserId(
      workspace.id,
      verified.row.createdById,
      workspace.ownerId,
    );

    return {
      mode: "api_key",
      workspace,
      apiKey: verified.row,
      scopes: verified.scopes,
      actorUserId,
      rateLimit,
    };
  }

  const session = await getCurrentSession(req);
  if (!session) {
    if (options.allowAnonymous) {
      return null;
    }
    throw new AuthError(
      "Authentication required. Provide an Authorization: Bearer lyra_live_... API key or sign in.",
      401,
      "UNAUTHORIZED",
    );
  }

  const rateLimit = consumeApiRateLimit(`session:${session.user.id}`);
  if (!rateLimit.allowed) {
    throw new RateLimitError(rateLimit);
  }

  const db = getDb();
  const workspace = db
    .select()
    .from(workspaces)
    .where(eq(workspaces.id, session.workspace.id))
    .get();

  if (!workspace) {
    throw new V1ApiError(
      "Workspace not found",
      404,
      "WORKSPACE_NOT_FOUND",
      undefined,
      rateLimit,
    );
  }

  return {
    mode: "session",
    session,
    workspace,
    role: session.role,
    actorUserId: session.user.id,
    rateLimit,
  };
}

export async function requireApiAuth(
  req: Request,
  options: Omit<AuthenticateApiOptions, "allowAnonymous"> = {},
): Promise<ApiAuthContext> {
  const ctx = await authenticateApiRequest(req, {
    ...options,
    allowAnonymous: false,
  });
  if (!ctx) {
    throw new AuthError("Authentication required.", 401, "UNAUTHORIZED");
  }
  return ctx;
}

/**
 * Resolves the target workspace for a REST API v1 request.
 * API keys are strictly pinned to their bound workspace (`403 WORKSPACE_SCOPE_MISMATCH`
 * if a different workspaceId is requested). Sessions validate RBAC on the target.
 */
export async function resolveWorkspaceForV1(
  auth: ApiAuthContext,
  requestedWorkspaceId: string | null | undefined,
  minSessionRole: WorkspaceRole,
): Promise<{ workspace: WorkspaceRow; role: WorkspaceRole | null }> {
  const cleanRequested = requestedWorkspaceId?.trim() || null;

  if (auth.mode === "api_key") {
    if (cleanRequested && cleanRequested !== auth.workspace.id) {
      throw new AuthError(
        "API keys are scoped to a single workspace and cannot access another workspace.",
        403,
        "WORKSPACE_SCOPE_MISMATCH",
      );
    }
    const db = getDb();
    const freshWorkspace =
      db
        .select()
        .from(workspaces)
        .where(eq(workspaces.id, auth.workspace.id))
        .get() ?? auth.workspace;
    return { workspace: freshWorkspace, role: null };
  }

  const targetWorkspaceId = cleanRequested ?? auth.workspace.id;
  const { workspace, role } = await requireWorkspaceRole(
    targetWorkspaceId,
    auth.session.user.id,
    minSessionRole,
  );
  return { workspace, role };
}

/**
 * Resolves a project by ID with strict workspace anti-IDOR isolation:
 * API keys receive `404 PROJECT_NOT_FOUND` for projects in other workspaces
 * (zero cross-tenant existence leak).
 */
export async function resolveProjectForV1(
  auth: ApiAuthContext,
  projectId: string,
  minSessionRole: WorkspaceRole,
): Promise<{
  project: ProjectRow;
  workspace: WorkspaceRow;
  role: WorkspaceRole | null;
}> {
  const db = getDb();
  const project = db
    .select()
    .from(projects)
    .where(eq(projects.id, projectId))
    .get();

  if (!project) {
    throw new AuthError("Project not found", 404, "PROJECT_NOT_FOUND");
  }

  if (auth.mode === "api_key") {
    if (project.workspaceId !== auth.workspace.id) {
      throw new AuthError("Project not found", 404, "PROJECT_NOT_FOUND");
    }
    const freshWorkspace =
      db
        .select()
        .from(workspaces)
        .where(eq(workspaces.id, auth.workspace.id))
        .get() ?? auth.workspace;
    return { project, workspace: freshWorkspace, role: null };
  }

  const { workspace, role } = await requireWorkspaceRole(
    project.workspaceId,
    auth.session.user.id,
    minSessionRole,
  );
  return { project, workspace, role };
}

export async function resolveScopedDomainForV1(
  auth: ApiAuthContext,
  projectId: string,
  domainId: string,
  minSessionRole: WorkspaceRole,
): Promise<{
  domain: CustomDomainRow;
  project: ProjectRow;
  workspace: WorkspaceRow;
  role: WorkspaceRole | null;
}> {
  const { project, workspace, role } = await resolveProjectForV1(
    auth,
    projectId,
    minSessionRole,
  );

  const db = getDb();
  const domain = db
    .select()
    .from(customDomains)
    .where(
      and(
        eq(customDomains.id, domainId),
        eq(customDomains.projectId, project.id),
        eq(customDomains.workspaceId, workspace.id),
      ),
    )
    .get();

  if (!domain) {
    throw new AuthError("Custom domain not found", 404, "DOMAIN_NOT_FOUND");
  }

  return { domain, project, workspace, role };
}

export async function resolveScopedWebhookForV1(
  auth: ApiAuthContext,
  webhookId: string,
  minSessionRole: WorkspaceRole,
): Promise<{
  webhook: WebhookRow;
  workspace: WorkspaceRow;
  role: WorkspaceRole | null;
}> {
  const db = getDb();
  const webhook = db
    .select()
    .from(webhooks)
    .where(eq(webhooks.id, webhookId))
    .get();

  if (!webhook) {
    throw new AuthError("Webhook not found", 404, "WEBHOOK_NOT_FOUND");
  }

  if (auth.mode === "api_key") {
    if (webhook.workspaceId !== auth.workspace.id) {
      throw new AuthError("Webhook not found", 404, "WEBHOOK_NOT_FOUND");
    }
    const freshWorkspace =
      db
        .select()
        .from(workspaces)
        .where(eq(workspaces.id, auth.workspace.id))
        .get() ?? auth.workspace;
    return { webhook, workspace: freshWorkspace, role: null };
  }

  const { workspace, role } = await requireWorkspaceRole(
    webhook.workspaceId,
    auth.session.user.id,
    minSessionRole,
  );
  return { webhook, workspace, role };
}

export async function resolveScopedApiKeyForV1(
  auth: ApiAuthContext,
  keyId: string,
  minSessionRole: WorkspaceRole,
): Promise<{
  apiKey: ApiKeyRow;
  workspace: WorkspaceRow;
  role: WorkspaceRole | null;
}> {
  const db = getDb();
  const keyRow = db
    .select()
    .from(apiKeys)
    .where(eq(apiKeys.id, keyId))
    .get();

  if (!keyRow) {
    throw new AuthError("API key not found", 404, "API_KEY_NOT_FOUND");
  }

  if (auth.mode === "api_key") {
    if (keyRow.workspaceId !== auth.workspace.id) {
      throw new AuthError("API key not found", 404, "API_KEY_NOT_FOUND");
    }
    const freshWorkspace =
      db
        .select()
        .from(workspaces)
        .where(eq(workspaces.id, auth.workspace.id))
        .get() ?? auth.workspace;
    return { apiKey: keyRow, workspace: freshWorkspace, role: null };
  }

  const { workspace, role } = await requireWorkspaceRole(
    keyRow.workspaceId,
    auth.session.user.id,
    minSessionRole,
  );
  return { apiKey: keyRow, workspace, role };
}
