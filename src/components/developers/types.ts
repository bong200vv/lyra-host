import type { SearchParamValue } from "@/components/dashboard/types";
import { firstSearchParam } from "@/components/dashboard/types";
import type { ApiKeyDto, ExtendedApiKeyScope } from "@/lib/api-keys/scopes-and-types";
import type {
  ProjectFormat,
  ProjectStatus,
  Visibility,
  WorkspaceRole,
} from "@/lib/types";
import type {
  SubscribableWebhookEvent,
  WebhookDeliveryDto,
  WebhookDto,
} from "@/lib/webhooks/types";

export type { ApiKeyDto, ExtendedApiKeyScope, SubscribableWebhookEvent, WebhookDeliveryDto, WebhookDto };

export const DEVELOPERS_TABS = ["keys", "webhooks", "mcp"] as const;
export type DevelopersTabId = (typeof DEVELOPERS_TABS)[number];

export function normalizeDevelopersTab(
  raw: SearchParamValue | null | undefined,
): DevelopersTabId {
  const value = firstSearchParam(raw ?? undefined).trim().toLowerCase();
  if (value === "webhooks" || value === "mcp" || value === "keys") {
    return value;
  }
  return "keys";
}

export function buildDevelopersSearchParams(
  tab: DevelopersTabId,
  workspaceId?: string | null,
): string {
  const params = new URLSearchParams();
  params.set("tab", tab);
  const ws = workspaceId?.trim();
  if (ws) {
    params.set("workspace", ws);
  }
  return params.toString();
}

export function canManageWorkspaceApiKeys(role: WorkspaceRole): boolean {
  return role === "owner" || role === "admin";
}

export function canManageWorkspaceWebhooks(role: WorkspaceRole): boolean {
  return role === "owner" || role === "admin";
}

export function canRunMcpWriteTools(role: WorkspaceRole): boolean {
  return role === "owner" || role === "admin" || role === "editor";
}

export function getRoleCapabilitySummary(role: WorkspaceRole): string {
  if (role === "owner" || role === "admin") {
    return "Full Developer Portal access: create and revoke API keys, manage webhooks, reveal or rotate signing secrets, send test pings, and invoke all MCP tools.";
  }
  if (role === "editor") {
    return "Editor access: inspect API keys and webhook deliveries in read-only mode, and invoke read or write MCP tools (list, create, publish, analytics). Admin role is required to mint keys or edit webhooks.";
  }
  return "Viewer access: inspect API key metadata, webhook configurations, and delivery logs in read-only mode, and run read-only MCP queries (list projects, analytics). Admin role is required to manage keys or webhooks.";
}

export interface DeveloperProjectOptionDto {
  id: string;
  title: string;
  slug: string;
  status: ProjectStatus;
  format: ProjectFormat;
  visibility: Visibility;
  activeReleaseId: string | null;
}

export interface ScopeMetadata {
  scope: ExtendedApiKeyScope;
  label: string;
  description: string;
}

export const API_KEY_SCOPE_META: readonly ScopeMetadata[] = [
  {
    scope: "projects:read",
    label: "projects:read",
    description: "List and inspect projects, scenes, characters, and release history.",
  },
  {
    scope: "projects:write",
    label: "projects:write",
    description: "Create, update, and delete workspace projects.",
  },
  {
    scope: "publish:write",
    label: "publish:write",
    description: "Publish immutable .host snapshots and roll back active releases.",
  },
  {
    scope: "domains:write",
    label: "domains:write",
    description: "Attach, verify, and remove custom domains (Creator plan or higher).",
  },
  {
    scope: "analytics:read",
    label: "analytics:read",
    description: "Read privacy-first view, referrer, and scene funnel summaries.",
  },
  {
    scope: "webhooks:write",
    label: "webhooks:write",
    description: "Manage webhook endpoints, secrets, test pings, and delivery logs.",
  },
  {
    scope: "keys:write",
    label: "keys:write",
    description: "List, mint, and revoke workspace API keys (no scope escalation).",
  },
  {
    scope: "mcp:invoke",
    label: "mcp:invoke",
    description: "Invoke HTTP MCP tools at /mcp and /api/mcp.",
  },
  {
    scope: "*",
    label: "*",
    description: "Wildcard access across all REST API v1 and MCP endpoints in this workspace.",
  },
];

export interface WebhookEventMetadata {
  event: SubscribableWebhookEvent;
  label: string;
  description: string;
}

export const WEBHOOK_EVENT_META: readonly WebhookEventMetadata[] = [
  {
    event: "release.published",
    label: "release.published",
    description: "Fired when a new immutable .host release goes live.",
  },
  {
    event: "release.rolled_back",
    label: "release.rolled_back",
    description: "Fired when an active project release rolls back to an earlier version.",
  },
  {
    event: "release.failed",
    label: "release.failed",
    description: "Fired when a publish build fails during compilation or storage.",
  },
  {
    event: "lead.captured",
    label: "lead.captured",
    description: "Fired when a viewer submits an email-gate lead capture form.",
  },
  {
    event: "project.created",
    label: "project.created",
    description: "Fired when a new project is created via Studio, REST API v1, or MCP.",
  },
  {
    event: "project.updated",
    label: "project.updated",
    description: "Fired when project metadata, slug, or visibility settings are updated.",
  },
  {
    event: "project.deleted",
    label: "project.deleted",
    description: "Fired when a project is permanently deleted from the workspace.",
  },
  {
    event: "domain.verified",
    label: "domain.verified",
    description: "Fired when custom domain DNS records pass live verification.",
  },
  {
    event: "quota.threshold",
    label: "quota.threshold",
    description: "Fired when workspace usage crosses metered plan alert thresholds.",
  },
];

export type McpPlaygroundPresetId =
  | "initialize"
  | "tools/list"
  | "list_projects"
  | "create_project"
  | "publish_project"
  | "get_project_analytics";

export interface McpPlaygroundBuildInput {
  preset: McpPlaygroundPresetId;
  requestId: number;
  workspaceId?: string;
  projectId?: string;
  createTitle?: string;
  createFormat?: ProjectFormat;
  commitMessage?: string;
  analyticsDays?: number;
}

export function buildMcpJsonRpcPayload(
  input: McpPlaygroundBuildInput,
): Record<string, unknown> {
  const trimmedWorkspaceId = input.workspaceId?.trim();

  if (input.preset === "initialize") {
    return {
      jsonrpc: "2.0",
      id: input.requestId,
      method: "initialize",
      params: {
        protocolVersion: "2025-03-26",
        clientInfo: {
          name: "lyra-developer-portal",
          version: "1.0.0",
        },
        capabilities: {},
      },
    };
  }

  if (input.preset === "tools/list") {
    return {
      jsonrpc: "2.0",
      id: input.requestId,
      method: "tools/list",
      params: {},
    };
  }

  if (input.preset === "list_projects") {
    return {
      jsonrpc: "2.0",
      id: input.requestId,
      method: "tools/call",
      params: {
        name: "list_projects",
        arguments: {
          ...(trimmedWorkspaceId ? { workspaceId: trimmedWorkspaceId } : {}),
          limit: 20,
        },
      },
    };
  }

  if (input.preset === "create_project") {
    const title = (input.createTitle ?? "").trim() || "Sakura Signal Storyboard";
    return {
      jsonrpc: "2.0",
      id: input.requestId,
      method: "tools/call",
      params: {
        name: "create_project",
        arguments: {
          ...(trimmedWorkspaceId ? { workspaceId: trimmedWorkspaceId } : {}),
          title,
          format: input.createFormat ?? "visual_novel",
          coverWorldPack: "sakura_rail",
          visibility: "public",
        },
      },
    };
  }

  if (input.preset === "publish_project") {
    const commitMessage = (input.commitMessage ?? "").trim();
    return {
      jsonrpc: "2.0",
      id: input.requestId,
      method: "tools/call",
      params: {
        name: "publish_project",
        arguments: {
          projectId: (input.projectId ?? "").trim(),
          ...(commitMessage ? { commitMessage } : {}),
        },
      },
    };
  }

  const days =
    typeof input.analyticsDays === "number" &&
    Number.isFinite(input.analyticsDays)
      ? Math.max(1, Math.min(365, Math.round(input.analyticsDays)))
      : 30;

  return {
    jsonrpc: "2.0",
    id: input.requestId,
    method: "tools/call",
    params: {
      name: "get_project_analytics",
      arguments: {
        projectId: (input.projectId ?? "").trim(),
        days,
      },
    },
  };
}

export function truncateResponseBody(raw: string, maxChars = 140): string {
  const clean = raw.replace(/\s+/g, " ").trim();
  if (clean.length <= maxChars) {
    return clean;
  }
  return `${clean.slice(0, maxChars)}...`;
}

export function maskSecretClientPreview(secret: string): string {
  const trimmed = secret.trim();
  if (!trimmed) {
    return "whsec_••••";
  }
  const suffix = trimmed.length >= 4 ? trimmed.slice(-4) : trimmed;
  const prefix = trimmed.startsWith("whsec_")
    ? "whsec_"
    : trimmed.slice(0, Math.min(6, trimmed.length));
  return `${prefix}••••${suffix}`;
}
