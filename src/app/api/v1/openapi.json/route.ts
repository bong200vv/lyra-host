import { NextResponse } from "next/server";
import { EXTENDED_API_KEY_SCOPES } from "@/lib/api-keys";
import { getAppUrl, getHostBaseDomain } from "@/lib/env";
import {
  PROJECT_FORMATS,
  PROJECT_STATUSES,
  VISIBILITIES,
  WORLD_PACKS,
} from "@/lib/types";
import { SUBSCRIBABLE_WEBHOOK_EVENTS } from "@/lib/webhooks";

export const dynamic = "force-dynamic";

function rateLimitHeaders() {
  return {
    "X-RateLimit-Limit": {
      description: "Maximum requests allowed in the current fixed window.",
      schema: { type: "integer" },
    },
    "X-RateLimit-Remaining": {
      description: "Remaining requests allowed in the current fixed window.",
      schema: { type: "integer" },
    },
    "X-RateLimit-Reset": {
      description: "Unix epoch timestamp (seconds) when the current window resets.",
      schema: { type: "integer" },
    },
  };
}

function standardErrorResponses() {
  return {
    "400": {
      description: "Validation, SSRF, or malformed JSON error",
      content: {
        "application/json": {
          schema: { $ref: "#/components/schemas/ErrorResponse" },
        },
      },
    },
    "401": {
      description: "Missing, invalid, or revoked Bearer API key or session",
      content: {
        "application/json": {
          schema: { $ref: "#/components/schemas/ErrorResponse" },
        },
      },
    },
    "403": {
      description: "Insufficient API key scope, workspace role, or plan entitlement",
      content: {
        "application/json": {
          schema: { $ref: "#/components/schemas/ErrorResponse" },
        },
      },
    },
    "404": {
      description: "Resource not found inside the authorized workspace",
      content: {
        "application/json": {
          schema: { $ref: "#/components/schemas/ErrorResponse" },
        },
      },
    },
    "429": {
      description: "Rate limit exceeded",
      headers: {
        ...rateLimitHeaders(),
        "Retry-After": {
          description: "Whole seconds to wait before retrying.",
          schema: { type: "integer", minimum: 1 },
        },
      },
      content: {
        "application/json": {
          schema: { $ref: "#/components/schemas/RateLimitErrorResponse" },
        },
      },
    },
  };
}

function buildOpenApiDocument() {
  const appUrl = getAppUrl();
  const hostBaseDomain = getHostBaseDomain();
  const security = [{ bearerAuth: [] }, { sessionCookie: [] }];
  const commonErrors = standardErrorResponses();
  const rlHeaders = rateLimitHeaders();

  return {
    openapi: "3.1.0",
    info: {
      title: "Lyra Host Public REST API",
      version: "1.0.0",
      description: `Versioned REST API v1 for authoring, publishing, rolling back, connecting custom domains, inspecting analytics, managing scoped workspace API keys, and dispatching HMAC-SHA256 signed webhooks on ${hostBaseDomain}. Agent-native JSON-RPC 2.0 MCP tools are available at ${appUrl}/mcp (${appUrl}/api/mcp).`,
      contact: {
        name: "Lyra Host Developer Platform",
        url: `${appUrl}/docs`,
      },
    },
    servers: [
      {
        url: appUrl,
        description: "Active Lyra Host environment",
      },
    ],
    tags: [
      { name: "Projects", description: "Anime showcase projects CRUD" },
      { name: "Publishing", description: "Immutable .host snapshot publishing, releases, and atomic rollback" },
      { name: "Domains", description: "Custom domain onboarding and DNS verification diagnostics" },
      { name: "Analytics", description: "Privacy-first showcase traffic and scene funnel metrics" },
      { name: "API Keys", description: "Scoped SHA-256 hashed workspace API key management" },
      { name: "Webhooks", description: "SSRF-guarded HMAC-SHA256 signed webhooks and persisted delivery logs" },
      { name: "Discovery", description: "OpenAPI 3.1 schema discovery" },
    ],
    components: {
      securitySchemes: {
        bearerAuth: {
          type: "http",
          scheme: "bearer",
          bearerFormat: "lyra_live_<hex>",
          description:
            "Workspace-scoped API key prefixed with `lyra_live_`. Pass via `Authorization: Bearer lyra_live_...`.",
        },
        sessionCookie: {
          type: "apiKey",
          in: "cookie",
          name: "lyra_session",
          description: "Authenticated httpOnly browser session cookie.",
        },
      },
      schemas: {
        ErrorResponse: {
          type: "object",
          required: ["error", "code"],
          properties: {
            error: { type: "string" },
            code: { type: "string" },
            details: { type: "object", additionalProperties: true },
          },
        },
        RateLimitErrorResponse: {
          type: "object",
          required: ["error", "code", "retryAfter", "limit", "remaining", "resetAt"],
          properties: {
            error: { type: "string" },
            code: { type: "string", const: "RATE_LIMIT_EXCEEDED" },
            retryAfter: { type: "integer", minimum: 1 },
            limit: { type: "integer" },
            remaining: { type: "integer", const: 0 },
            resetAt: { type: "string", format: "date-time" },
          },
        },
        Project: {
          type: "object",
          required: [
            "id",
            "workspaceId",
            "authorId",
            "title",
            "slug",
            "format",
            "visibility",
            "status",
            "hostedUrl",
            "embedUrl",
            "subdomainUrl",
            "createdAt",
            "updatedAt",
          ],
          properties: {
            id: { type: "string" },
            workspaceId: { type: "string" },
            authorId: { type: "string" },
            title: { type: "string" },
            slug: { type: "string" },
            tagline: { type: "string" },
            description: { type: "string" },
            format: { type: "string", enum: [...PROJECT_FORMATS] },
            genre: { type: "string" },
            tags: { type: "array", items: { type: "string" } },
            coverWorldPack: { type: "string", enum: [...WORLD_PACKS] },
            coverAccent: { type: "string" },
            visibility: { type: "string", enum: [...VISIBILITIES] },
            hasAccessPassword: { type: "boolean" },
            status: { type: "string", enum: [...PROJECT_STATUSES] },
            activeReleaseId: { type: ["string", "null"] },
            forkedFromProjectId: { type: ["string", "null"] },
            allowEmbed: { type: "boolean" },
            allowFork: { type: "boolean" },
            viewCount: { type: "integer" },
            reactionCount: { type: "integer" },
            hostedUrl: { type: "string", format: "uri" },
            embedUrl: { type: "string", format: "uri" },
            subdomainUrl: { type: "string", format: "uri" },
            createdAt: { type: "string", format: "date-time" },
            updatedAt: { type: "string", format: "date-time" },
          },
        },
        CreateProjectRequest: {
          type: "object",
          required: ["title"],
          properties: {
            workspaceId: { type: "string" },
            title: { type: "string", minLength: 1, maxLength: 120 },
            slug: { type: "string" },
            tagline: { type: "string", maxLength: 240 },
            description: { type: "string", maxLength: 4000 },
            format: { type: "string", enum: [...PROJECT_FORMATS] },
            genre: { type: "string", maxLength: 60 },
            tags: { type: "array", items: { type: "string" }, maxItems: 12 },
            coverWorldPack: { type: "string", enum: [...WORLD_PACKS] },
            coverAccent: { type: "string" },
            visibility: { type: "string", enum: [...VISIBILITIES] },
            accessPassword: { type: ["string", "null"] },
            allowEmbed: { type: "boolean" },
            allowFork: { type: "boolean" },
          },
        },
        UpdateProjectRequest: {
          type: "object",
          properties: {
            title: { type: "string", minLength: 1, maxLength: 120 },
            slug: { type: "string" },
            tagline: { type: "string", maxLength: 240 },
            description: { type: "string", maxLength: 4000 },
            format: { type: "string", enum: [...PROJECT_FORMATS] },
            genre: { type: "string", maxLength: 60 },
            tags: { type: "array", items: { type: "string" }, maxItems: 12 },
            coverWorldPack: { type: "string", enum: [...WORLD_PACKS] },
            coverAccent: { type: "string" },
            visibility: { type: "string", enum: [...VISIBILITIES] },
            status: { type: "string", enum: [...PROJECT_STATUSES] },
            accessPassword: { type: ["string", "null"] },
            allowEmbed: { type: "boolean" },
            allowFork: { type: "boolean" },
          },
        },
        ReleaseSummary: {
          type: "object",
          required: ["id", "projectId", "versionNumber", "commitMessage", "assetHash", "sizeBytes", "status", "createdAt"],
          properties: {
            id: { type: "string" },
            projectId: { type: "string" },
            versionNumber: { type: "integer" },
            commitMessage: { type: "string" },
            assetHash: { type: "string" },
            sizeBytes: { type: "integer" },
            status: { type: "string", enum: ["building", "live", "superseded", "failed"] },
            publishedById: { type: ["string", "null"] },
            createdAt: { type: "string", format: "date-time" },
          },
        },
        CustomDomain: {
          type: "object",
          required: ["id", "projectId", "workspaceId", "hostname", "status", "sslStatus", "createdAt"],
          properties: {
            id: { type: "string" },
            projectId: { type: "string" },
            workspaceId: { type: "string" },
            hostname: { type: "string" },
            verificationToken: { type: "string" },
            status: { type: "string", enum: ["pending", "verified", "error"] },
            sslStatus: { type: "string", enum: ["pending", "active"] },
            lastCheckedAt: { type: ["string", "null"] },
            diagnostics: { type: ["object", "null"], additionalProperties: true },
            dnsInstructions: { type: "object", additionalProperties: true },
            createdAt: { type: "string", format: "date-time" },
          },
        },
        AnalyticsSummary: {
          type: "object",
          required: [
            "projectId",
            "days",
            "totalViews",
            "lifetimeViews",
            "uniqueVisitors",
            "embedViews",
            "reactionsCount",
            "leadsCount",
            "dailySeries",
            "topReferrers",
            "topUtmSources",
            "sceneFunnel",
          ],
          properties: {
            projectId: { type: "string" },
            days: { type: "integer" },
            totalViews: { type: "integer" },
            lifetimeViews: { type: "integer" },
            uniqueVisitors: { type: "integer" },
            embedViews: { type: "integer" },
            reactionsCount: { type: "integer" },
            leadsCount: { type: "integer" },
            dailySeries: { type: "array", items: { type: "object", additionalProperties: true } },
            topReferrers: { type: "array", items: { type: "object", additionalProperties: true } },
            topUtmSources: { type: "array", items: { type: "object", additionalProperties: true } },
            sceneFunnel: { type: "array", items: { type: "object", additionalProperties: true } },
          },
        },
        ApiKey: {
          type: "object",
          required: ["id", "workspaceId", "createdById", "name", "keyPrefix", "scopes", "active", "createdAt"],
          properties: {
            id: { type: "string" },
            workspaceId: { type: "string" },
            createdById: { type: "string" },
            name: { type: "string" },
            keyPrefix: { type: "string", example: "lyra_live_a1b2c3d4" },
            scopes: {
              type: "array",
              items: { type: "string", enum: [...EXTENDED_API_KEY_SCOPES] },
            },
            lastUsedAt: { type: ["string", "null"], format: "date-time" },
            revokedAt: { type: ["string", "null"], format: "date-time" },
            active: { type: "boolean" },
            createdAt: { type: "string", format: "date-time" },
          },
        },
        Webhook: {
          type: "object",
          required: ["id", "workspaceId", "url", "events", "active", "secretPreview", "hasSecret", "createdAt", "updatedAt"],
          properties: {
            id: { type: "string" },
            workspaceId: { type: "string" },
            url: { type: "string", format: "uri" },
            events: {
              type: "array",
              items: { type: "string", enum: [...SUBSCRIBABLE_WEBHOOK_EVENTS] },
            },
            active: { type: "boolean" },
            secretPreview: { type: "string", example: "whsec_••••9f0a" },
            hasSecret: { type: "boolean" },
            secret: {
              type: ["string", "null"],
              description: "Returned only on creation or secret rotation; null on list/get/update endpoints.",
            },
            createdAt: { type: "string", format: "date-time" },
            updatedAt: { type: "string", format: "date-time" },
          },
        },
        WebhookDelivery: {
          type: "object",
          required: ["id", "webhookId", "eventType", "payloadJson", "signature", "statusCode", "responseBody", "success", "attempt", "createdAt"],
          properties: {
            id: { type: "string" },
            webhookId: { type: "string" },
            webhookUrl: { type: "string", format: "uri" },
            eventType: { type: "string" },
            payloadJson: { type: "string" },
            signature: { type: "string", example: "t=1765880000,v1=0123abcd..." },
            statusCode: { type: "integer" },
            responseBody: { type: "string" },
            success: { type: "boolean" },
            attempt: { type: "integer" },
            createdAt: { type: "string", format: "date-time" },
          },
        },
      },
    },
    paths: {
      "/api/v1/openapi.json": {
        get: {
          tags: ["Discovery"],
          operationId: "getOpenApiSpec",
          summary: "Get OpenAPI 3.1 specification",
          responses: {
            "200": {
              description: "OpenAPI 3.1 JSON document",
              content: {
                "application/json": {
                  schema: { type: "object", additionalProperties: true },
                },
              },
            },
          },
        },
      },
      "/api/v1/projects": {
        get: {
          tags: ["Projects"],
          operationId: "listProjects",
          summary: "List projects in the authorized workspace",
          security,
          parameters: [
            { name: "workspaceId", in: "query", schema: { type: "string" } },
            { name: "status", in: "query", schema: { type: "string", enum: ["all", ...PROJECT_STATUSES] } },
            { name: "format", in: "query", schema: { type: "string", enum: ["all", ...PROJECT_FORMATS] } },
            { name: "search", in: "query", schema: { type: "string" } },
            { name: "limit", in: "query", schema: { type: "integer", minimum: 1, maximum: 100, default: 50 } },
            { name: "offset", in: "query", schema: { type: "integer", minimum: 0, default: 0 } },
          ],
          responses: {
            "200": {
              description: "Paginated workspace projects",
              headers: rlHeaders,
              content: {
                "application/json": {
                  schema: {
                    type: "object",
                    required: ["projects", "total", "projectCount", "limit", "offset", "workspace", "planLimits"],
                    properties: {
                      projects: { type: "array", items: { $ref: "#/components/schemas/Project" } },
                      total: { type: "integer" },
                      projectCount: { type: "integer" },
                      limit: { type: "integer" },
                      offset: { type: "integer" },
                      workspace: { type: "object", additionalProperties: true },
                      planLimits: { type: "object", additionalProperties: true },
                    },
                  },
                },
              },
            },
            ...commonErrors,
          },
        },
        post: {
          tags: ["Projects"],
          operationId: "createProject",
          summary: "Create a publish-ready anime project with starter scene and character",
          security,
          requestBody: {
            required: true,
            content: {
              "application/json": {
                schema: { $ref: "#/components/schemas/CreateProjectRequest" },
              },
            },
          },
          responses: {
            "201": {
              description: "Created publish-ready project",
              headers: rlHeaders,
              content: {
                "application/json": {
                  schema: {
                    type: "object",
                    required: ["project", "scenes", "characters"],
                    properties: {
                      project: { $ref: "#/components/schemas/Project" },
                      scenes: { type: "array", items: { type: "object", additionalProperties: true } },
                      characters: { type: "array", items: { type: "object", additionalProperties: true } },
                    },
                  },
                },
              },
            },
            "402": {
              description: "Workspace project quota exceeded",
              content: {
                "application/json": {
                  schema: { $ref: "#/components/schemas/ErrorResponse" },
                },
              },
            },
            "409": {
              description: "Requested slug is already in use",
              content: {
                "application/json": {
                  schema: { $ref: "#/components/schemas/ErrorResponse" },
                },
              },
            },
            ...commonErrors,
          },
        },
      },
      "/api/v1/projects/{projectId}": {
        get: {
          tags: ["Projects"],
          operationId: "getProject",
          summary: "Get project details, scenes, characters, releases, and custom domains",
          security,
          parameters: [
            { name: "projectId", in: "path", required: true, schema: { type: "string" } },
          ],
          responses: {
            "200": {
              description: "Project detail payload",
              headers: rlHeaders,
              content: {
                "application/json": {
                  schema: {
                    type: "object",
                    required: ["project", "scenes", "characters", "releases", "customDomains", "workspace", "planLimits"],
                    properties: {
                      project: { $ref: "#/components/schemas/Project" },
                      scenes: { type: "array", items: { type: "object", additionalProperties: true } },
                      characters: { type: "array", items: { type: "object", additionalProperties: true } },
                      releases: { type: "array", items: { $ref: "#/components/schemas/ReleaseSummary" } },
                      customDomains: { type: "array", items: { $ref: "#/components/schemas/CustomDomain" } },
                      workspace: { type: "object", additionalProperties: true },
                      planLimits: { type: "object", additionalProperties: true },
                    },
                  },
                },
              },
            },
            ...commonErrors,
          },
        },
        patch: {
          tags: ["Projects"],
          operationId: "updateProject",
          summary: "Update project metadata, slug, or visibility settings",
          security,
          parameters: [
            { name: "projectId", in: "path", required: true, schema: { type: "string" } },
          ],
          requestBody: {
            required: true,
            content: {
              "application/json": {
                schema: { $ref: "#/components/schemas/UpdateProjectRequest" },
              },
            },
          },
          responses: {
            "200": {
              description: "Updated project",
              headers: rlHeaders,
              content: {
                "application/json": {
                  schema: {
                    type: "object",
                    required: ["project"],
                    properties: {
                      project: { $ref: "#/components/schemas/Project" },
                    },
                  },
                },
              },
            },
            "409": {
              description: "Requested slug is already in use",
              content: {
                "application/json": {
                  schema: { $ref: "#/components/schemas/ErrorResponse" },
                },
              },
            },
            ...commonErrors,
          },
        },
        delete: {
          tags: ["Projects"],
          operationId: "deleteProject",
          summary: "Permanently delete a project and its releases, scenes, and domains",
          security,
          parameters: [
            { name: "projectId", in: "path", required: true, schema: { type: "string" } },
          ],
          responses: {
            "200": {
              description: "Project deleted",
              headers: rlHeaders,
              content: {
                "application/json": {
                  schema: {
                    type: "object",
                    required: ["ok", "deletedProjectId"],
                    properties: {
                      ok: { type: "boolean", const: true },
                      deletedProjectId: { type: "string" },
                    },
                  },
                },
              },
            },
            ...commonErrors,
          },
        },
      },
      "/api/v1/projects/{projectId}/publish": {
        post: {
          tags: ["Publishing"],
          operationId: "publishProject",
          summary: "Publish an immutable versioned snapshot to .host",
          security,
          parameters: [
            { name: "projectId", in: "path", required: true, schema: { type: "string" } },
          ],
          requestBody: {
            required: false,
            content: {
              "application/json": {
                schema: {
                  type: "object",
                  properties: {
                    commitMessage: { type: "string", maxLength: 200 },
                  },
                },
              },
            },
          },
          responses: {
            "201": {
              description: "Published release snapshot and hosted URLs",
              headers: rlHeaders,
              content: {
                "application/json": {
                  schema: {
                    type: "object",
                    required: ["release", "liveUrl", "subdomainUrl", "embedUrl", "storageKey", "storageDriver", "logs", "project"],
                    properties: {
                      release: { $ref: "#/components/schemas/ReleaseSummary" },
                      liveUrl: { type: "string", format: "uri" },
                      subdomainUrl: { type: "string", format: "uri" },
                      embedUrl: { type: "string", format: "uri" },
                      storageKey: { type: "string" },
                      storageDriver: { type: "string", enum: ["local", "s3"] },
                      logs: { type: "array", items: { type: "object", additionalProperties: true } },
                      project: { type: "object", additionalProperties: true },
                    },
                  },
                },
              },
            },
            "402": {
              description: "Workspace release or storage quota exceeded",
              content: {
                "application/json": {
                  schema: { $ref: "#/components/schemas/ErrorResponse" },
                },
              },
            },
            "409": {
              description: "Another publish operation is already in progress for this project",
              content: {
                "application/json": {
                  schema: { $ref: "#/components/schemas/ErrorResponse" },
                },
              },
            },
            "422": {
              description: "Project has no publishable scenes or failed snapshot validation",
              content: {
                "application/json": {
                  schema: { $ref: "#/components/schemas/ErrorResponse" },
                },
              },
            },
            ...commonErrors,
          },
        },
      },
      "/api/v1/projects/{projectId}/releases": {
        get: {
          tags: ["Publishing"],
          operationId: "listProjectReleases",
          summary: "List immutable release history and deploy logs for a project",
          security,
          parameters: [
            { name: "projectId", in: "path", required: true, schema: { type: "string" } },
          ],
          responses: {
            "200": {
              description: "Release history and deploy logs",
              headers: rlHeaders,
              content: {
                "application/json": {
                  schema: {
                    type: "object",
                    required: ["project", "activeRelease", "releases", "logs", "storage"],
                    properties: {
                      project: { type: "object", additionalProperties: true },
                      activeRelease: { oneOf: [{ $ref: "#/components/schemas/ReleaseSummary" }, { type: "null" }] },
                      releases: { type: "array", items: { $ref: "#/components/schemas/ReleaseSummary" } },
                      logs: { type: "array", items: { type: "object", additionalProperties: true } },
                      storage: { type: "object", additionalProperties: true },
                    },
                  },
                },
              },
            },
            ...commonErrors,
          },
        },
      },
      "/api/v1/projects/{projectId}/rollback": {
        post: {
          tags: ["Publishing"],
          operationId: "rollbackProject",
          summary: "Atomically roll back active release pointer to an earlier snapshot",
          security,
          parameters: [
            { name: "projectId", in: "path", required: true, schema: { type: "string" } },
          ],
          requestBody: {
            required: true,
            content: {
              "application/json": {
                schema: {
                  type: "object",
                  properties: {
                    targetReleaseId: { type: "string" },
                    releaseId: { type: "string" },
                    versionNumber: { type: "integer", minimum: 1 },
                  },
                },
              },
            },
          },
          responses: {
            "200": {
              description: "Rollback completed",
              headers: rlHeaders,
              content: {
                "application/json": {
                  schema: {
                    type: "object",
                    required: ["release", "previousReleaseId", "liveUrl", "subdomainUrl", "embedUrl", "logs", "project"],
                    properties: {
                      release: { $ref: "#/components/schemas/ReleaseSummary" },
                      previousReleaseId: { type: ["string", "null"] },
                      liveUrl: { type: "string", format: "uri" },
                      subdomainUrl: { type: "string", format: "uri" },
                      embedUrl: { type: "string", format: "uri" },
                      logs: { type: "array", items: { type: "object", additionalProperties: true } },
                      project: { type: "object", additionalProperties: true },
                    },
                  },
                },
              },
            },
            "409": {
              description: "Rollback cannot proceed while another publish is in progress",
              content: {
                "application/json": {
                  schema: { $ref: "#/components/schemas/ErrorResponse" },
                },
              },
            },
            "422": {
              description: "Target release is already live or lacks a valid immutable snapshot",
              content: {
                "application/json": {
                  schema: { $ref: "#/components/schemas/ErrorResponse" },
                },
              },
            },
            ...commonErrors,
          },
        },
      },
      "/api/v1/domains": {
        get: {
          tags: ["Domains"],
          operationId: "listDomains",
          summary: "List custom domains for a workspace or specific project",
          security,
          parameters: [
            { name: "projectId", in: "query", schema: { type: "string" } },
            { name: "workspaceId", in: "query", schema: { type: "string" } },
          ],
          responses: {
            "200": {
              description: "Custom domains and plan entitlement",
              headers: rlHeaders,
              content: {
                "application/json": {
                  schema: {
                    type: "object",
                    required: ["domains", "plan", "customDomainsEnabled"],
                    properties: {
                      projectId: { type: "string" },
                      workspaceId: { type: "string" },
                      domains: { type: "array", items: { $ref: "#/components/schemas/CustomDomain" } },
                      plan: { type: "string" },
                      customDomainsEnabled: { type: "boolean" },
                    },
                  },
                },
              },
            },
            ...commonErrors,
          },
        },
        post: {
          tags: ["Domains"],
          operationId: "createDomain",
          summary: "Attach a custom domain to a project by projectId (Creator+ plan)",
          security,
          requestBody: {
            required: true,
            content: {
              "application/json": {
                schema: {
                  type: "object",
                  required: ["projectId", "hostname"],
                  properties: {
                    projectId: { type: "string", example: "prj_example_123" },
                    hostname: { type: "string", example: "showcase.studio.example.com" },
                  },
                },
              },
            },
          },
          responses: {
            "201": {
              description: "Custom domain created with DNS instructions",
              headers: rlHeaders,
              content: {
                "application/json": {
                  schema: {
                    type: "object",
                    required: ["domain", "dnsInstructions"],
                    properties: {
                      domain: { $ref: "#/components/schemas/CustomDomain" },
                      dnsInstructions: { type: "object", additionalProperties: true },
                    },
                  },
                },
              },
            },
            "409": {
              description: "Hostname is already connected",
              content: {
                "application/json": {
                  schema: { $ref: "#/components/schemas/ErrorResponse" },
                },
              },
            },
            ...commonErrors,
          },
        },
      },
      "/api/v1/projects/{projectId}/domains": {
        get: {
          tags: ["Domains"],
          operationId: "listProjectDomains",
          summary: "List custom domains attached to a project",
          security,
          parameters: [
            { name: "projectId", in: "path", required: true, schema: { type: "string" } },
          ],
          responses: {
            "200": {
              description: "Project custom domains and plan entitlement",
              headers: rlHeaders,
              content: {
                "application/json": {
                  schema: {
                    type: "object",
                    required: ["projectId", "domains", "plan", "customDomainsEnabled"],
                    properties: {
                      projectId: { type: "string" },
                      domains: { type: "array", items: { $ref: "#/components/schemas/CustomDomain" } },
                      plan: { type: "string" },
                      customDomainsEnabled: { type: "boolean" },
                    },
                  },
                },
              },
            },
            ...commonErrors,
          },
        },
        post: {
          tags: ["Domains"],
          operationId: "addProjectDomain",
          summary: "Attach a custom domain to a project (Creator+ plan)",
          security,
          parameters: [
            { name: "projectId", in: "path", required: true, schema: { type: "string" } },
          ],
          requestBody: {
            required: true,
            content: {
              "application/json": {
                schema: {
                  type: "object",
                  required: ["hostname"],
                  properties: {
                    hostname: { type: "string", example: "showcase.studio.example.com" },
                  },
                },
              },
            },
          },
          responses: {
            "201": {
              description: "Custom domain created with DNS instructions",
              headers: rlHeaders,
              content: {
                "application/json": {
                  schema: {
                    type: "object",
                    required: ["domain", "dnsInstructions"],
                    properties: {
                      domain: { $ref: "#/components/schemas/CustomDomain" },
                      dnsInstructions: { type: "object", additionalProperties: true },
                    },
                  },
                },
              },
            },
            "409": {
              description: "Hostname is already connected",
              content: {
                "application/json": {
                  schema: { $ref: "#/components/schemas/ErrorResponse" },
                },
              },
            },
            ...commonErrors,
          },
        },
      },
      "/api/v1/projects/{projectId}/domains/{domainId}": {
        delete: {
          tags: ["Domains"],
          operationId: "deleteProjectDomain",
          summary: "Remove a custom domain from a project",
          security,
          parameters: [
            { name: "projectId", in: "path", required: true, schema: { type: "string" } },
            { name: "domainId", in: "path", required: true, schema: { type: "string" } },
          ],
          responses: {
            "200": {
              description: "Custom domain deleted",
              headers: rlHeaders,
              content: {
                "application/json": {
                  schema: {
                    type: "object",
                    required: ["ok", "deletedDomainId"],
                    properties: {
                      ok: { type: "boolean", const: true },
                      deletedDomainId: { type: "string" },
                    },
                  },
                },
              },
            },
            ...commonErrors,
          },
        },
      },
      "/api/v1/projects/{projectId}/domains/{domainId}/verify": {
        post: {
          tags: ["Domains"],
          operationId: "verifyProjectDomain",
          summary: "Run live CNAME, TXT, and CAA verification diagnostics",
          security,
          parameters: [
            { name: "projectId", in: "path", required: true, schema: { type: "string" } },
            { name: "domainId", in: "path", required: true, schema: { type: "string" } },
          ],
          responses: {
            "200": {
              description: "Verification diagnostics result",
              headers: rlHeaders,
              content: {
                "application/json": {
                  schema: {
                    type: "object",
                    required: ["domain", "diagnostics", "dnsInstructions"],
                    properties: {
                      domain: { $ref: "#/components/schemas/CustomDomain" },
                      diagnostics: { type: "object", additionalProperties: true },
                      dnsInstructions: { type: "object", additionalProperties: true },
                    },
                  },
                },
              },
            },
            ...commonErrors,
          },
        },
      },
      "/api/v1/projects/{projectId}/analytics": {
        get: {
          tags: ["Analytics"],
          operationId: "getProjectAnalytics",
          summary: "Get privacy-first traffic and scene funnel metrics",
          security,
          parameters: [
            { name: "projectId", in: "path", required: true, schema: { type: "string" } },
            { name: "days", in: "query", schema: { type: "integer", minimum: 1, maximum: 365, default: 30 } },
          ],
          responses: {
            "200": {
              description: "Project analytics summary",
              headers: rlHeaders,
              content: {
                "application/json": {
                  schema: { $ref: "#/components/schemas/AnalyticsSummary" },
                },
              },
            },
            ...commonErrors,
          },
        },
      },
      "/api/v1/keys": {
        get: {
          tags: ["API Keys"],
          operationId: "listApiKeys",
          summary: "List workspace API keys (metadata only, never exposes hashes or raw tokens)",
          security,
          parameters: [
            { name: "workspaceId", in: "query", schema: { type: "string" } },
            { name: "includeRevoked", in: "query", schema: { type: "boolean", default: true } },
          ],
          responses: {
            "200": {
              description: "Workspace API keys",
              headers: rlHeaders,
              content: {
                "application/json": {
                  schema: {
                    type: "object",
                    required: ["workspaceId", "keys", "availableScopes"],
                    properties: {
                      workspaceId: { type: "string" },
                      keys: { type: "array", items: { $ref: "#/components/schemas/ApiKey" } },
                      availableScopes: { type: "array", items: { type: "string" } },
                    },
                  },
                },
              },
            },
            ...commonErrors,
          },
        },
        post: {
          tags: ["API Keys"],
          operationId: "createApiKey",
          summary: "Create a scoped API key (returns plaintext key once)",
          security,
          requestBody: {
            required: true,
            content: {
              "application/json": {
                schema: {
                  type: "object",
                  required: ["name"],
                  properties: {
                    workspaceId: { type: "string" },
                    name: { type: "string", minLength: 1, maxLength: 80 },
                    scopes: {
                      type: "array",
                      items: { type: "string", enum: [...EXTENDED_API_KEY_SCOPES] },
                    },
                  },
                },
              },
            },
          },
          responses: {
            "201": {
              description: "Created API key with one-time plaintext value",
              headers: rlHeaders,
              content: {
                "application/json": {
                  schema: {
                    type: "object",
                    required: ["apiKey", "key"],
                    properties: {
                      apiKey: { $ref: "#/components/schemas/ApiKey" },
                      key: { type: "string", example: "lyra_live_0123456789abcdef..." },
                    },
                  },
                },
              },
            },
            ...commonErrors,
          },
        },
      },
      "/api/v1/keys/{keyId}": {
        delete: {
          tags: ["API Keys"],
          operationId: "revokeApiKey",
          summary: "Revoke an API key immediately (idempotent)",
          security,
          parameters: [
            { name: "keyId", in: "path", required: true, schema: { type: "string" } },
          ],
          responses: {
            "200": {
              description: "API key revoked",
              headers: rlHeaders,
              content: {
                "application/json": {
                  schema: {
                    type: "object",
                    required: ["ok", "revokedKeyId", "apiKey"],
                    properties: {
                      ok: { type: "boolean", const: true },
                      revokedKeyId: { type: "string" },
                      apiKey: { $ref: "#/components/schemas/ApiKey" },
                    },
                  },
                },
              },
            },
            ...commonErrors,
          },
        },
      },
      "/api/v1/webhooks": {
        get: {
          tags: ["Webhooks"],
          operationId: "listWebhooks",
          summary: "List workspace webhooks and optionally recent persisted deliveries",
          security,
          parameters: [
            { name: "workspaceId", in: "query", schema: { type: "string" } },
            { name: "includeDeliveries", in: "query", schema: { type: "boolean", default: false } },
            { name: "deliveryLimit", in: "query", schema: { type: "integer", minimum: 1, maximum: 100, default: 50 } },
          ],
          responses: {
            "200": {
              description: "Workspace webhooks (redacted secrets)",
              headers: rlHeaders,
              content: {
                "application/json": {
                  schema: {
                    type: "object",
                    required: ["workspaceId", "webhooks", "availableEvents"],
                    properties: {
                      workspaceId: { type: "string" },
                      webhooks: { type: "array", items: { $ref: "#/components/schemas/Webhook" } },
                      deliveries: { type: "array", items: { $ref: "#/components/schemas/WebhookDelivery" } },
                      availableEvents: { type: "array", items: { type: "string" } },
                    },
                  },
                },
              },
            },
            ...commonErrors,
          },
        },
        post: {
          tags: ["Webhooks"],
          operationId: "createWebhook",
          summary: "Register an SSRF-guarded webhook endpoint and receive its HMAC signing secret",
          security,
          requestBody: {
            required: true,
            content: {
              "application/json": {
                schema: {
                  type: "object",
                  required: ["url"],
                  properties: {
                    workspaceId: { type: "string" },
                    url: { type: "string", format: "uri", example: "https://hooks.example.com/lyra" },
                    events: {
                      type: "array",
                      items: { type: "string", enum: [...SUBSCRIBABLE_WEBHOOK_EVENTS] },
                    },
                    active: { type: "boolean", default: true },
                  },
                },
              },
            },
          },
          responses: {
            "201": {
              description: "Created webhook with signing secret",
              headers: rlHeaders,
              content: {
                "application/json": {
                  schema: {
                    type: "object",
                    required: ["webhook", "secret"],
                    properties: {
                      webhook: { $ref: "#/components/schemas/Webhook" },
                      secret: { type: "string", example: "whsec_0123456789abcdef..." },
                    },
                  },
                },
              },
            },
            ...commonErrors,
          },
        },
      },
      "/api/v1/webhooks/{webhookId}": {
        get: {
          tags: ["Webhooks"],
          operationId: "getWebhook",
          summary: "Get webhook metadata and recent deliveries",
          security,
          parameters: [
            { name: "webhookId", in: "path", required: true, schema: { type: "string" } },
          ],
          responses: {
            "200": {
              description: "Webhook metadata and deliveries",
              headers: rlHeaders,
              content: {
                "application/json": {
                  schema: {
                    type: "object",
                    required: ["webhook", "deliveries"],
                    properties: {
                      webhook: { $ref: "#/components/schemas/Webhook" },
                      deliveries: { type: "array", items: { $ref: "#/components/schemas/WebhookDelivery" } },
                    },
                  },
                },
              },
            },
            ...commonErrors,
          },
        },
        patch: {
          tags: ["Webhooks"],
          operationId: "updateWebhook",
          summary: "Update webhook URL, subscribed events, or active state",
          security,
          parameters: [
            { name: "webhookId", in: "path", required: true, schema: { type: "string" } },
          ],
          requestBody: {
            required: true,
            content: {
              "application/json": {
                schema: {
                  type: "object",
                  properties: {
                    url: { type: "string", format: "uri" },
                    events: {
                      type: "array",
                      items: { type: "string", enum: [...SUBSCRIBABLE_WEBHOOK_EVENTS] },
                    },
                    active: { type: "boolean" },
                  },
                },
              },
            },
          },
          responses: {
            "200": {
              description: "Updated webhook",
              headers: rlHeaders,
              content: {
                "application/json": {
                  schema: {
                    type: "object",
                    required: ["webhook"],
                    properties: {
                      webhook: { $ref: "#/components/schemas/Webhook" },
                    },
                  },
                },
              },
            },
            ...commonErrors,
          },
        },
        delete: {
          tags: ["Webhooks"],
          operationId: "deleteWebhook",
          summary: "Delete a webhook endpoint and its persisted delivery logs",
          security,
          parameters: [
            { name: "webhookId", in: "path", required: true, schema: { type: "string" } },
          ],
          responses: {
            "200": {
              description: "Webhook deleted",
              headers: rlHeaders,
              content: {
                "application/json": {
                  schema: {
                    type: "object",
                    required: ["ok", "deletedWebhookId"],
                    properties: {
                      ok: { type: "boolean", const: true },
                      deletedWebhookId: { type: "string" },
                    },
                  },
                },
              },
            },
            ...commonErrors,
          },
        },
      },
      "/api/v1/webhooks/{webhookId}/secret": {
        get: {
          tags: ["Webhooks"],
          operationId: "revealWebhookSecret",
          summary: "Reveal the HMAC-SHA256 signing secret on demand (admin+ or webhooks:write)",
          security,
          parameters: [
            { name: "webhookId", in: "path", required: true, schema: { type: "string" } },
          ],
          responses: {
            "200": {
              description: "Revealed signing secret",
              headers: rlHeaders,
              content: {
                "application/json": {
                  schema: {
                    type: "object",
                    required: ["webhookId", "secret", "secretPreview"],
                    properties: {
                      webhookId: { type: "string" },
                      secret: { type: "string" },
                      secretPreview: { type: "string" },
                    },
                  },
                },
              },
            },
            ...commonErrors,
          },
        },
        post: {
          tags: ["Webhooks"],
          operationId: "rotateWebhookSecretAlias",
          summary: "Rotate the webhook signing secret (alias for /rotate-secret)",
          security,
          parameters: [
            { name: "webhookId", in: "path", required: true, schema: { type: "string" } },
          ],
          responses: {
            "200": {
              description: "Rotated webhook secret",
              headers: rlHeaders,
              content: {
                "application/json": {
                  schema: {
                    type: "object",
                    required: ["webhook", "secret"],
                    properties: {
                      webhook: { $ref: "#/components/schemas/Webhook" },
                      secret: { type: "string" },
                    },
                  },
                },
              },
            },
            ...commonErrors,
          },
        },
      },
      "/api/v1/webhooks/{webhookId}/rotate-secret": {
        post: {
          tags: ["Webhooks"],
          operationId: "rotateWebhookSecret",
          summary: "Rotate the HMAC-SHA256 signing secret for a webhook",
          security,
          parameters: [
            { name: "webhookId", in: "path", required: true, schema: { type: "string" } },
          ],
          responses: {
            "200": {
              description: "Rotated webhook secret",
              headers: rlHeaders,
              content: {
                "application/json": {
                  schema: {
                    type: "object",
                    required: ["webhook", "secret"],
                    properties: {
                      webhook: { $ref: "#/components/schemas/Webhook" },
                      secret: { type: "string" },
                    },
                  },
                },
              },
            },
            ...commonErrors,
          },
        },
      },
      "/api/v1/webhooks/{webhookId}/test": {
        post: {
          tags: ["Webhooks"],
          operationId: "sendWebhookTestPing",
          summary: "Send a signed webhook.test ping and persist the delivery log",
          security,
          parameters: [
            { name: "webhookId", in: "path", required: true, schema: { type: "string" } },
          ],
          responses: {
            "200": {
              description: "Persisted test-ping delivery record",
              headers: rlHeaders,
              content: {
                "application/json": {
                  schema: {
                    type: "object",
                    required: ["webhook", "delivery"],
                    properties: {
                      webhook: { $ref: "#/components/schemas/Webhook" },
                      delivery: { $ref: "#/components/schemas/WebhookDelivery" },
                    },
                  },
                },
              },
            },
            ...commonErrors,
          },
        },
      },
      "/api/v1/webhooks/{webhookId}/deliveries": {
        get: {
          tags: ["Webhooks"],
          operationId: "listWebhookDeliveries",
          summary: "List persisted delivery attempts and signatures for a webhook",
          security,
          parameters: [
            { name: "webhookId", in: "path", required: true, schema: { type: "string" } },
            { name: "limit", in: "query", schema: { type: "integer", minimum: 1, maximum: 100, default: 50 } },
          ],
          responses: {
            "200": {
              description: "Persisted delivery logs",
              headers: rlHeaders,
              content: {
                "application/json": {
                  schema: {
                    type: "object",
                    required: ["webhookId", "deliveries"],
                    properties: {
                      webhookId: { type: "string" },
                      deliveries: { type: "array", items: { $ref: "#/components/schemas/WebhookDelivery" } },
                    },
                  },
                },
              },
            },
            ...commonErrors,
          },
        },
      },
    },
  };
}

export async function GET() {
  return NextResponse.json(buildOpenApiDocument(), {
    status: 200,
    headers: {
      "Cache-Control": "public, max-age=300",
    },
  });
}
