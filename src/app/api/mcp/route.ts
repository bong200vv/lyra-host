import { NextResponse } from "next/server";
import { z, ZodError } from "zod";
import { getProjectAnalyticsSummary } from "@/lib/analytics";
import {
  applyRateLimitHeaders,
  authenticateApiRequest,
  createPublishReadyProject,
  hasAnyScope,
  listWorkspaceProjects,
  MCP_TOOL_ACCESS,
  RateLimitError,
  resolveProjectForV1,
  resolveWorkspaceForV1,
  V1ApiError,
  v1CreateProjectSchema,
  type ApiAuthContext,
  type McpToolName,
  type RateLimitResult,
} from "@/lib/api-keys";
import { AuthError } from "@/lib/auth/errors";
import { getAppUrl } from "@/lib/env";
import { publishProject } from "@/lib/publishing";
import { StorageError } from "@/lib/storage/types";
import {
  PROJECT_FORMATS,
  PROJECT_STATUSES,
  VISIBILITIES,
  WORLD_PACKS,
} from "@/lib/types";

export const dynamic = "force-dynamic";

const DEFAULT_PROTOCOL_VERSION = "2025-03-26";
const SUPPORTED_PROTOCOL_VERSIONS = ["2025-03-26", "2024-11-05"] as const;

type JsonRpcId = string | number | null;

const MCP_TOOL_DEFINITIONS = [
  {
    name: "list_projects",
    description:
      "List anime showcase projects inside the authorized Lyra workspace with optional status, format, or keyword filters.",
    inputSchema: {
      type: "object",
      properties: {
        workspaceId: {
          type: "string",
          description: "Optional workspace ID (session auth only; API keys are bound to one workspace).",
        },
        status: {
          type: "string",
          enum: [...PROJECT_STATUSES],
          description: "Filter projects by publish status.",
        },
        format: {
          type: "string",
          enum: [...PROJECT_FORMATS],
          description: "Filter projects by creative format.",
        },
        search: {
          type: "string",
          description: "Case-insensitive keyword search across title, slug, tagline, genre, and tags.",
        },
        limit: {
          type: "integer",
          minimum: 1,
          maximum: 100,
          default: 50,
        },
        offset: {
          type: "integer",
          minimum: 0,
          default: 0,
        },
      },
      additionalProperties: false,
    },
  },
  {
    name: "create_project",
    description:
      "Create a publish-ready anime project pre-seeded with a starter character and Opening Cut scene so publish_project succeeds immediately.",
    inputSchema: {
      type: "object",
      required: ["title"],
      properties: {
        workspaceId: { type: "string" },
        title: { type: "string", minLength: 1, maxLength: 120 },
        slug: { type: "string" },
        tagline: { type: "string", maxLength: 240 },
        description: { type: "string", maxLength: 4000 },
        format: { type: "string", enum: [...PROJECT_FORMATS], default: "visual_novel" },
        genre: { type: "string", maxLength: 60 },
        tags: { type: "array", items: { type: "string" }, maxItems: 12 },
        coverWorldPack: { type: "string", enum: [...WORLD_PACKS], default: "kyoto_shrine" },
        coverAccent: { type: "string", description: "Hex color like #c50516" },
        visibility: { type: "string", enum: [...VISIBILITIES], default: "public" },
        accessPassword: { type: "string" },
        allowEmbed: { type: "boolean", default: true },
        allowFork: { type: "boolean", default: true },
      },
      additionalProperties: false,
    },
  },
  {
    name: "publish_project",
    description:
      "Compile and publish an immutable versioned snapshot of an anime showcase to .host, returning live, subdomain, and embed URLs.",
    inputSchema: {
      type: "object",
      required: ["projectId"],
      properties: {
        projectId: { type: "string", minLength: 1 },
        commitMessage: { type: "string", maxLength: 200 },
      },
      additionalProperties: false,
    },
  },
  {
    name: "get_project_analytics",
    description:
      "Retrieve privacy-first pageviews, unique visitors, embed views, reactions, leads, daily series, referrers, and scene funnel metrics.",
    inputSchema: {
      type: "object",
      required: ["projectId"],
      properties: {
        projectId: { type: "string", minLength: 1 },
        days: { type: "integer", minimum: 1, maximum: 365, default: 30 },
      },
      additionalProperties: false,
    },
  },
] as const;

const listProjectsArgsSchema = z.object({
  workspaceId: z.string().trim().min(1).max(80).optional(),
  status: z.enum(PROJECT_STATUSES).optional(),
  format: z.enum(PROJECT_FORMATS).optional(),
  search: z.string().trim().max(120).optional(),
  limit: z.number().int().min(1).max(100).optional(),
  offset: z.number().int().min(0).max(100_000).optional(),
});

const publishProjectArgsSchema = z.object({
  projectId: z.string().trim().min(1, "projectId is required.").max(80),
  commitMessage: z.string().trim().max(200).optional(),
});

const getAnalyticsArgsSchema = z.object({
  projectId: z.string().trim().min(1, "projectId is required.").max(80),
  days: z.number().int().min(1).max(365).optional().default(30),
});

function isMcpToolName(name: string): name is McpToolName {
  return Object.prototype.hasOwnProperty.call(MCP_TOOL_ACCESS, name);
}

function jsonRpcResult(
  id: JsonRpcId,
  result: unknown,
  rateLimit?: RateLimitResult | null,
  status = 200,
): NextResponse {
  const res = NextResponse.json(
    {
      jsonrpc: "2.0",
      id,
      result,
    },
    { status },
  );
  return applyRateLimitHeaders(res, rateLimit);
}

function jsonRpcError(
  id: JsonRpcId,
  code: number,
  message: string,
  status: number,
  data?: Record<string, unknown>,
  rateLimit?: RateLimitResult | null,
): NextResponse {
  const res = NextResponse.json(
    {
      jsonrpc: "2.0",
      id,
      error: {
        code,
        message,
        ...(data ? { data } : {}),
      },
    },
    { status },
  );
  return applyRateLimitHeaders(res, rateLimit);
}

function buildToolSuccessPayload(payload: Record<string, unknown>) {
  return {
    isError: false,
    content: [
      {
        type: "text" as const,
        text: JSON.stringify(payload),
      },
    ],
    structuredContent: payload,
  };
}

function mapExceptionToJsonRpc(
  id: JsonRpcId,
  error: unknown,
  rateLimit?: RateLimitResult | null,
): NextResponse {
  if (error instanceof RateLimitError) {
    const retryAfter = Math.max(1, error.rateLimit.retryAfterSeconds);
    return jsonRpcError(
      id,
      -32029,
      error.message,
      429,
      {
        code: "RATE_LIMIT_EXCEEDED",
        retryAfter,
        limit: error.rateLimit.limit,
        remaining: 0,
        resetAt: new Date(error.rateLimit.resetAtMs).toISOString(),
      },
      error.rateLimit,
    );
  }

  const effectiveRateLimit =
    error instanceof V1ApiError && error.rateLimit
      ? error.rateLimit
      : rateLimit;

  if (error instanceof ZodError) {
    const firstIssue = error.issues[0];
    return jsonRpcError(
      id,
      -32602,
      firstIssue?.message ?? "Invalid tool arguments.",
      200,
      {
        code: "VALIDATION_ERROR",
        issues: error.issues.map((issue) => ({
          path: issue.path.join("."),
          message: issue.message,
        })),
      },
      effectiveRateLimit,
    );
  }

  if (error instanceof AuthError) {
    if (error.status === 401) {
      return jsonRpcError(
        id,
        -32001,
        error.message,
        401,
        { code: error.code },
        effectiveRateLimit,
      );
    }
    if (error.status === 403) {
      return jsonRpcError(
        id,
        -32003,
        error.message,
        403,
        { code: error.code, ...(error.details ?? {}) },
        effectiveRateLimit,
      );
    }
    if (error.status === 404) {
      return jsonRpcError(
        id,
        -32004,
        error.message,
        200,
        { code: error.code, status: 404 },
        effectiveRateLimit,
      );
    }
    if (error.status === 400) {
      return jsonRpcError(
        id,
        -32602,
        error.message,
        200,
        { code: error.code, status: 400 },
        effectiveRateLimit,
      );
    }
    return jsonRpcError(
      id,
      -32000,
      error.message,
      200,
      { code: error.code, status: error.status, ...(error.details ?? {}) },
      effectiveRateLimit,
    );
  }

  if (error instanceof StorageError) {
    return jsonRpcError(
      id,
      -32000,
      error.message,
      200,
      { code: error.code, status: error.status },
      effectiveRateLimit,
    );
  }

  console.error("[lyra] Unhandled MCP error:", error);
  return jsonRpcError(
    id,
    -32603,
    "Internal MCP server error.",
    500,
    { code: "INTERNAL_ERROR" },
    effectiveRateLimit,
  );
}

async function executeMcpTool(
  auth: ApiAuthContext,
  toolName: McpToolName,
  rawArgs: Record<string, unknown>,
): Promise<Record<string, unknown>> {
  const access = MCP_TOOL_ACCESS[toolName];

  if (auth.mode === "api_key" && !hasAnyScope(auth.scopes, access.scopes)) {
    throw new AuthError(
      `API key requires one of scopes [${access.scopes.join(", ")}] to call "${toolName}".`,
      403,
      "INSUFFICIENT_SCOPE",
      { requiredScopes: [...access.scopes], tool: toolName },
    );
  }

  if (toolName === "list_projects") {
    const args = listProjectsArgsSchema.parse(rawArgs);
    const { workspace } = await resolveWorkspaceForV1(
      auth,
      args.workspaceId,
      access.minRole,
    );

    const listed = listWorkspaceProjects({
      workspaceId: workspace.id,
      status: args.status,
      format: args.format,
      search: args.search,
      limit: args.limit,
      offset: args.offset,
    });

    return {
      workspaceId: workspace.id,
      workspaceName: workspace.name,
      workspacePlan: workspace.plan,
      total: listed.total,
      projectCount: listed.projectCount,
      limit: listed.limit,
      offset: listed.offset,
      projects: listed.projects,
    };
  }

  if (toolName === "create_project") {
    const args = v1CreateProjectSchema.parse(rawArgs);
    const { workspace } = await resolveWorkspaceForV1(
      auth,
      args.workspaceId,
      access.minRole,
    );

    const created = await createPublishReadyProject({
      workspace,
      authorId: auth.actorUserId,
      input: args,
    });

    return {
      projectId: created.project.id,
      slug: created.project.slug,
      hostedUrl: created.project.hostedUrl,
      subdomainUrl: created.project.subdomainUrl,
      embedUrl: created.project.embedUrl,
      project: created.project,
      scenes: created.scenes,
      characters: created.characters,
    };
  }

  if (toolName === "publish_project") {
    const args = publishProjectArgsSchema.parse(rawArgs);
    const { project } = await resolveProjectForV1(
      auth,
      args.projectId,
      access.minRole,
    );

    const result = await publishProject(
      project.id,
      auth.actorUserId,
      args.commitMessage,
    );

    return {
      projectId: project.id,
      slug: project.slug,
      releaseId: result.release.id,
      versionNumber: result.release.versionNumber,
      assetHash: result.release.assetHash,
      sizeBytes: result.release.sizeBytes,
      liveUrl: result.liveUrl,
      subdomainUrl: result.subdomainUrl,
      embedUrl: result.embedUrl,
      release: result.release,
      project: result.project,
      logs: result.logs,
    };
  }

  // get_project_analytics
  const args = getAnalyticsArgsSchema.parse(rawArgs);
  const { project } = await resolveProjectForV1(
    auth,
    args.projectId,
    access.minRole,
  );
  const summary = getProjectAnalyticsSummary(project.id, args.days);

  return {
    ...summary,
    slug: project.slug,
    title: project.title,
  };
}

export async function GET() {
  const appUrl = getAppUrl();
  return NextResponse.json(
    {
      name: "lyra-host",
      version: "1.0.0",
      transport: "streamable-http",
      protocolVersion: DEFAULT_PROTOCOL_VERSION,
      supportedProtocolVersions: [...SUPPORTED_PROTOCOL_VERSIONS],
      endpoint: "/mcp",
      canonicalEndpoint: "/api/mcp",
      endpointUrl: `${appUrl}/mcp`,
      skillUrl: "/skill/SKILL.md",
      openApiUrl: "/api/v1/openapi.json",
      authentication: {
        bearerHeader: "Authorization: Bearer lyra_live_<key>",
        sessionCookie: "lyra_session",
      },
      tools: MCP_TOOL_DEFINITIONS,
    },
    { status: 200 },
  );
}

export async function OPTIONS() {
  return new NextResponse(null, {
    status: 204,
    headers: {
      Allow: "GET, POST, OPTIONS",
    },
  });
}

export async function POST(req: Request) {
  let rawBody: unknown;
  try {
    rawBody = await req.json();
  } catch {
    return jsonRpcError(
      null,
      -32700,
      "Parse error: request body must be valid JSON.",
      400,
      { code: "INVALID_JSON" },
    );
  }

  if (
    !rawBody ||
    typeof rawBody !== "object" ||
    Array.isArray(rawBody)
  ) {
    return jsonRpcError(
      null,
      -32600,
      "Invalid Request: expected a JSON-RPC 2.0 request object.",
      400,
      { code: "INVALID_REQUEST" },
    );
  }

  const envelope = rawBody as Record<string, unknown>;
  const hasId = Object.prototype.hasOwnProperty.call(envelope, "id");
  const rawId = envelope.id;
  const id: JsonRpcId =
    typeof rawId === "string" || typeof rawId === "number" || rawId === null
      ? rawId
      : null;

  if (
    envelope.jsonrpc !== "2.0" ||
    typeof envelope.method !== "string" ||
    envelope.method.trim().length === 0
  ) {
    return jsonRpcError(
      id,
      -32600,
      "Invalid Request: jsonrpc must be '2.0' and method must be a non-empty string.",
      400,
      { code: "INVALID_REQUEST" },
    );
  }

  if (
    hasId &&
    rawId !== null &&
    typeof rawId !== "string" &&
    typeof rawId !== "number"
  ) {
    return jsonRpcError(
      null,
      -32600,
      "Invalid Request: id must be a string, number, or null.",
      400,
      { code: "INVALID_REQUEST" },
    );
  }

  const method = envelope.method.trim();
  const params = envelope.params;
  let rateLimit: RateLimitResult | null = null;

  try {
    if (method === "notifications/initialized") {
      const auth = await authenticateApiRequest(req, { allowAnonymous: true });
      rateLimit = auth?.rateLimit ?? null;
      if (!hasId) {
        const res = new NextResponse(null, { status: 202 });
        return applyRateLimitHeaders(res, rateLimit);
      }
      return jsonRpcResult(id, {}, rateLimit, 200);
    }

    if (method === "ping") {
      const auth = await authenticateApiRequest(req, { allowAnonymous: true });
      rateLimit = auth?.rateLimit ?? null;
      return jsonRpcResult(id, {}, rateLimit, 200);
    }

    if (method === "initialize") {
      const auth = await authenticateApiRequest(req, { allowAnonymous: true });
      rateLimit = auth?.rateLimit ?? null;
      const requestedVersion =
        params &&
        typeof params === "object" &&
        !Array.isArray(params) &&
        typeof (params as Record<string, unknown>).protocolVersion === "string"
          ? ((params as Record<string, unknown>).protocolVersion as string)
          : DEFAULT_PROTOCOL_VERSION;
      const negotiatedVersion = (
        SUPPORTED_PROTOCOL_VERSIONS as readonly string[]
      ).includes(requestedVersion)
        ? requestedVersion
        : DEFAULT_PROTOCOL_VERSION;

      return jsonRpcResult(
        id,
        {
          protocolVersion: negotiatedVersion,
          capabilities: {
            tools: { listChanged: false },
          },
          serverInfo: {
            name: "lyra-host",
            version: "1.0.0",
          },
          instructions:
            "Authenticate tools/call with Authorization: Bearer lyra_live_<key> or an active Lyra session cookie.",
        },
        rateLimit,
        200,
      );
    }

    if (method === "tools/list") {
      const auth = await authenticateApiRequest(req, { allowAnonymous: true });
      rateLimit = auth?.rateLimit ?? null;
      return jsonRpcResult(
        id,
        {
          tools: MCP_TOOL_DEFINITIONS,
        },
        rateLimit,
        200,
      );
    }

    if (method === "tools/call") {
      const auth = await authenticateApiRequest(req, { allowAnonymous: false });
      if (!auth) {
        throw new AuthError("Authentication required.", 401, "UNAUTHORIZED");
      }
      rateLimit = auth.rateLimit;

      if (!params || typeof params !== "object" || Array.isArray(params)) {
        return jsonRpcError(
          id,
          -32602,
          "Invalid params: tools/call requires an object with 'name' and optional 'arguments'.",
          200,
          { code: "INVALID_PARAMS" },
          rateLimit,
        );
      }

      const callParams = params as Record<string, unknown>;
      const toolName =
        typeof callParams.name === "string" ? callParams.name.trim() : "";
      if (!toolName || !isMcpToolName(toolName)) {
        return jsonRpcError(
          id,
          -32602,
          `Unknown MCP tool "${toolName || "(empty)"}".`,
          200,
          {
            code: "UNKNOWN_TOOL",
            availableTools: MCP_TOOL_DEFINITIONS.map((t) => t.name),
          },
          rateLimit,
        );
      }

      const rawArgs = callParams.arguments ?? {};
      if (
        typeof rawArgs !== "object" ||
        rawArgs === null ||
        Array.isArray(rawArgs)
      ) {
        return jsonRpcError(
          id,
          -32602,
          "Invalid params: 'arguments' must be a JSON object.",
          200,
          { code: "INVALID_PARAMS" },
          rateLimit,
        );
      }

      const payload = await executeMcpTool(
        auth,
        toolName,
        rawArgs as Record<string, unknown>,
      );

      return jsonRpcResult(
        id,
        buildToolSuccessPayload(payload),
        rateLimit,
        200,
      );
    }

    // Any unknown JSON-RPC method: still enforce auth header validity if explicitly sent
    const auth = await authenticateApiRequest(req, { allowAnonymous: true });
    rateLimit = auth?.rateLimit ?? null;
    return jsonRpcError(
      id,
      -32601,
      `Method not found: "${method}".`,
      200,
      { code: "METHOD_NOT_FOUND" },
      rateLimit,
    );
  } catch (error) {
    return mapExceptionToJsonRpc(id, error, rateLimit);
  }
}
