---
name: lyra-host
description: Author, publish, roll back, and analyze interactive anime visual novels, character codices, storyboards, and lore worlds on lyra.host via HTTP MCP and REST API v1.
homepage: https://lyra.host
metadata:
  api_base: https://lyra.host/api/v1
  openapi_spec: https://lyra.host/api/v1/openapi.json
  mcp_endpoint: https://lyra.host/mcp
  mcp_canonical_endpoint: https://lyra.host/api/mcp
---

# Lyra Host Agent Skill

Use this skill to create interactive anime showcases, publish immutable `.host` snapshots, verify custom domains, inspect privacy-first analytics, and manage HMAC-SHA256 signed webhooks on `lyra.host`.

## Authentication

Create a scoped workspace API key from `/dashboard/developers` (or `POST /api/v1/keys`). Keys start with `lyra_live_` and are passed via Bearer authentication:

```http
Authorization: Bearer lyra_live_your_api_key
```

Supported scopes:

- `projects:read`: list and inspect workspace projects and release histories
- `projects:write`: create, update, and delete projects
- `publish:write`: publish immutable snapshots and roll back active releases
- `domains:write`: attach, verify, and remove custom domains (Creator plan or higher)
- `analytics:read`: read privacy-first view and scene funnel summaries
- `webhooks:write`: manage webhook endpoints, rotate secrets, send test pings, and inspect deliveries
- `keys:write`: list, create, and revoke workspace API keys
- `mcp:invoke`: invoke MCP tools (`list_projects`, `create_project`, `publish_project`, `get_project_analytics`)
- `*`: full workspace access

Rate limits return `HTTP 429` with standard `Retry-After`, `X-RateLimit-Limit`, `X-RateLimit-Remaining`, and `X-RateLimit-Reset` headers.

## HTTP MCP Server (`/mcp` and `/api/mcp`)

Lyra exposes a JSON-RPC 2.0 HTTP MCP server at `POST /mcp` (rewritten internally to `POST /api/mcp`). Discovery metadata is available via `GET /mcp`.

### MCP Client Configuration

```json
{
  "mcpServers": {
    "lyra-host": {
      "url": "https://lyra.host/mcp",
      "headers": {
        "Authorization": "Bearer lyra_live_your_api_key"
      }
    }
  }
}
```

### Available MCP Tools

1. `list_projects`: list projects in the authorized workspace (`status`, `format`, `search`, `limit`, `offset`).
2. `create_project`: create a publish-ready project pre-seeded with a starter character and `Opening Cut` scene (`title`, optional `slug`, `format`, `coverWorldPack`, `visibility`).
3. `publish_project`: compile and publish an immutable versioned snapshot (`projectId`, optional `commitMessage`), returning `liveUrl`, `subdomainUrl`, `embedUrl`, and `versionNumber`.
4. `get_project_analytics`: fetch traffic, unique visitors, embed views, reactions, leads, and scene funnel counts (`projectId`, optional `days`).

### Example JSON-RPC 2.0 Workflow

```bash
curl -X POST "https://lyra.host/mcp" \
  -H "Content-Type: application/json" \
  -H "Authorization: Bearer lyra_live_your_api_key" \
  -d '{
    "jsonrpc": "2.0",
    "id": 1,
    "method": "tools/call",
    "params": {
      "name": "create_project",
      "arguments": {
        "title": "Sakura Signal Chronicle",
        "format": "visual_novel",
        "coverWorldPack": "sakura_rail"
      }
    }
  }'
```

## REST API v1 Reference

Full OpenAPI 3.1 schema: `GET /api/v1/openapi.json`

| Method | Path | Scope | Purpose |
| --- | --- | --- | --- |
| `GET` | `/api/v1/projects` | `projects:read` | List workspace projects |
| `POST` | `/api/v1/projects` | `projects:write` | Create a publish-ready project |
| `GET` | `/api/v1/projects/{projectId}` | `projects:read` | Get project with scenes, characters, releases, and domains |
| `PATCH` | `/api/v1/projects/{projectId}` | `projects:write` | Update project metadata, slug, or visibility |
| `DELETE` | `/api/v1/projects/{projectId}` | `projects:write` | Permanently delete a project |
| `POST` | `/api/v1/projects/{projectId}/publish` | `publish:write` | Publish an immutable `.host` snapshot |
| `GET` | `/api/v1/projects/{projectId}/releases` | `projects:read` or `publish:write` | List release versions and deploy logs |
| `POST` | `/api/v1/projects/{projectId}/rollback` | `publish:write` | Roll back to `targetReleaseId`, `releaseId`, or `versionNumber` |
| `GET` | `/api/v1/projects/{projectId}/domains` | `domains:write` or `projects:read` | List project custom domains |
| `POST` | `/api/v1/projects/{projectId}/domains` | `domains:write` | Attach a custom domain |
| `POST` | `/api/v1/projects/{projectId}/domains/{domainId}/verify` | `domains:write` | Run CNAME, TXT, and CAA diagnostics |
| `DELETE` | `/api/v1/projects/{projectId}/domains/{domainId}` | `domains:write` | Remove a custom domain |
| `GET` | `/api/v1/projects/{projectId}/analytics` | `analytics:read` | Read privacy-first analytics summary |
| `GET` | `/api/v1/keys` | `keys:write` | List workspace API key metadata |
| `POST` | `/api/v1/keys` | `keys:write` | Mint a new scoped API key (plaintext shown once) |
| `DELETE` | `/api/v1/keys/{keyId}` | `keys:write` | Revoke an API key immediately |
| `GET` | `/api/v1/webhooks` | `webhooks:write` | List webhooks (`?includeDeliveries=true` optional) |
| `POST` | `/api/v1/webhooks` | `webhooks:write` | Register an SSRF-guarded webhook endpoint |
| `GET` | `/api/v1/webhooks/{webhookId}` | `webhooks:write` | Inspect a webhook and its deliveries |
| `PATCH` | `/api/v1/webhooks/{webhookId}` | `webhooks:write` | Update webhook URL, events, or active state |
| `DELETE` | `/api/v1/webhooks/{webhookId}` | `webhooks:write` | Delete a webhook and its delivery logs |
| `GET` | `/api/v1/webhooks/{webhookId}/secret` | `webhooks:write` | Reveal signing secret on demand |
| `POST` | `/api/v1/webhooks/{webhookId}/rotate-secret` | `webhooks:write` | Rotate signing secret (alias: `POST .../secret`) |
| `POST` | `/api/v1/webhooks/{webhookId}/test` | `webhooks:write` | Send signed `webhook.test` ping and log delivery |
| `GET` | `/api/v1/webhooks/{webhookId}/deliveries` | `webhooks:write` | List persisted delivery attempts and signatures |

## Verifying Webhook Signatures

Every outbound delivery includes `X-Lyra-Signature: t=<unix_seconds>,v1=<hex>` computed as `HMAC-SHA256(secret, `${t}.${rawBody}`)`. Private, loopback, link-local, metadata, and non-HTTP(S) URLs are blocked for SSRF safety.

```ts
import crypto from "node:crypto";

export function verifyLyraWebhookSignature(
  rawBody: string,
  signatureHeader: string,
  secret: string,
  toleranceSeconds = 300,
): boolean {
  const entries = Object.fromEntries(
    signatureHeader.split(",").map((part) => {
      const idx = part.indexOf("=");
      return idx > 0
        ? [part.slice(0, idx).trim(), part.slice(idx + 1).trim()]
        : ["", ""];
    }),
  );

  const timestamp = Number.parseInt(entries.t ?? "", 10);
  const v1 = (entries.v1 ?? "").toLowerCase();
  if (!Number.isSafeInteger(timestamp) || !/^[0-9a-f]{64}$/.test(v1)) {
    return false;
  }

  const nowSeconds = Math.floor(Date.now() / 1000);
  if (toleranceSeconds > 0 && Math.abs(nowSeconds - timestamp) > toleranceSeconds) {
    return false;
  }

  const expected = crypto
    .createHmac("sha256", secret)
    .update(`${timestamp}.${rawBody}`)
    .digest("hex");

  return crypto.timingSafeEqual(
    Buffer.from(expected, "utf8"),
    Buffer.from(v1, "utf8"),
  );
}
```
