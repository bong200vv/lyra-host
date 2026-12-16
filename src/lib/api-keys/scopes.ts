import { API_KEY_SCOPES, type WorkspaceRole } from "@/lib/types";

/**
 * Extended API key scopes for M5 without mutating frozen `API_KEY_SCOPES`
 * in `src/lib/types.ts`.
 */
export const EXTENDED_API_KEY_SCOPES = [
  ...API_KEY_SCOPES,
  "keys:write",
  "mcp:invoke",
  "*",
] as const;

export type ExtendedApiKeyScope = (typeof EXTENDED_API_KEY_SCOPES)[number];

export const DEFAULT_API_KEY_SCOPES: readonly ExtendedApiKeyScope[] = [
  "projects:read",
  "projects:write",
  "publish:write",
  "analytics:read",
];

const EXTENDED_SCOPE_SET: ReadonlySet<string> = new Set(
  EXTENDED_API_KEY_SCOPES,
);

export function isExtendedApiKeyScope(
  value: string,
): value is ExtendedApiKeyScope {
  return EXTENDED_SCOPE_SET.has(value);
}

export function normalizeApiKeyScopes(
  rawScopes: readonly string[],
): ExtendedApiKeyScope[] {
  const seen = new Set<string>();
  const out: ExtendedApiKeyScope[] = [];
  for (const item of rawScopes) {
    const trimmed = item.trim();
    if (isExtendedApiKeyScope(trimmed) && !seen.has(trimmed)) {
      seen.add(trimmed);
      out.push(trimmed);
    }
  }
  return out;
}

export function parseApiKeyScopesJson(raw: string): ExtendedApiKeyScope[] {
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) {
      return [];
    }
    return normalizeApiKeyScopes(
      parsed.filter((item): item is string => typeof item === "string"),
    );
  } catch {
    return [];
  }
}

export function hasScope(
  granted: readonly ExtendedApiKeyScope[],
  required: ExtendedApiKeyScope,
): boolean {
  if (granted.includes("*")) {
    return true;
  }
  return granted.includes(required);
}

export function hasAnyScope(
  granted: readonly ExtendedApiKeyScope[],
  candidates: readonly ExtendedApiKeyScope[],
): boolean {
  if (granted.includes("*")) {
    return true;
  }
  return candidates.some((candidate) => granted.includes(candidate));
}

/**
 * Anti-escalation rule: a non-wildcard API key may only mint child keys whose
 * scopes are a strict subset of its own granted scopes.
 */
export function canApiKeyGrantScopes(
  callerScopes: readonly ExtendedApiKeyScope[],
  requestedScopes: readonly ExtendedApiKeyScope[],
): boolean {
  if (callerScopes.includes("*")) {
    return true;
  }
  return requestedScopes.every((scope) => callerScopes.includes(scope));
}

export type McpToolName =
  | "list_projects"
  | "create_project"
  | "publish_project"
  | "get_project_analytics";

export const MCP_TOOL_ACCESS: Readonly<
  Record<
    McpToolName,
    {
      scopes: readonly ExtendedApiKeyScope[];
      minRole: WorkspaceRole;
    }
  >
> = {
  list_projects: {
    scopes: ["projects:read", "mcp:invoke"],
    minRole: "viewer",
  },
  create_project: {
    scopes: ["projects:write", "mcp:invoke"],
    minRole: "editor",
  },
  publish_project: {
    scopes: ["publish:write", "mcp:invoke"],
    minRole: "editor",
  },
  get_project_analytics: {
    scopes: ["analytics:read", "mcp:invoke"],
    minRole: "viewer",
  },
};
