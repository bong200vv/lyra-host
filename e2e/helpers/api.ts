import http from "node:http";
import https from "node:https";
import { expect, type APIRequestContext, type Page } from "@playwright/test";
import type {
  ApiKeyScope,
  Atmosphere,
  Emotion,
  HairStyle,
  OutfitStyle,
  PlanId,
  ProjectFormat,
  SpeakerPosition,
  TimeOfDay,
  Visibility,
  WebhookEventType,
  WorldPack,
} from "./constants";

export type JsonRecord = Record<string, unknown>;

export function isRecord(value: unknown): value is JsonRecord {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

export function pickEntity(
  body: unknown,
  candidateKeys: readonly string[],
): JsonRecord {
  if (!isRecord(body)) {
    throw new Error(`Expected JSON object body, got: ${typeof body}`);
  }
  for (const key of candidateKeys) {
    const candidate = body[key];
    if (isRecord(candidate)) {
      return candidate;
    }
  }
  return body;
}

export function pickList(
  body: unknown,
  candidateKeys: readonly string[],
): JsonRecord[] {
  if (Array.isArray(body)) {
    return body.filter(isRecord);
  }
  if (isRecord(body)) {
    for (const key of candidateKeys) {
      const candidate = body[key];
      if (Array.isArray(candidate)) {
        return candidate.filter(isRecord);
      }
    }
    const nested = body.data;
    if (isRecord(nested)) {
      for (const key of candidateKeys) {
        const candidate = nested[key];
        if (Array.isArray(candidate)) {
          return candidate.filter(isRecord);
        }
      }
    }
  }
  throw new Error(
    `Expected array under [${candidateKeys.join(", ")}] in response body: ${JSON.stringify(body)}`,
  );
}

export function requireStringField(
  entity: JsonRecord,
  keys: readonly string[],
  label: string,
): string {
  for (const key of keys) {
    const value = entity[key];
    if (typeof value === "string" && value.length > 0) {
      return value;
    }
  }
  throw new Error(
    `Missing required string field "${label}" (checked [${keys.join(", ")}]) in ${JSON.stringify(entity)}`,
  );
}

export function requireNumberField(
  entity: JsonRecord,
  keys: readonly string[],
  label: string,
): number {
  for (const key of keys) {
    const value = entity[key];
    if (typeof value === "number" && Number.isFinite(value)) {
      return value;
    }
  }
  throw new Error(
    `Missing required number field "${label}" (checked [${keys.join(", ")}]) in ${JSON.stringify(entity)}`,
  );
}

export interface CreateProjectInput {
  title: string;
  slug?: string;
  tagline?: string;
  description?: string;
  format?: ProjectFormat;
  genre?: string;
  tags?: string[];
  coverWorldPack?: WorldPack;
  coverAccent?: string;
  visibility?: Visibility;
  accessPassword?: string;
  allowEmbed?: boolean;
  allowFork?: boolean;
  workspaceId?: string;
}

export interface ProjectSummary {
  id: string;
  slug: string;
  title: string;
  raw: JsonRecord;
}

export async function createProjectApi(
  request: APIRequestContext,
  input: CreateProjectInput,
  headers?: Record<string, string>,
): Promise<ProjectSummary> {
  const res = await request.post("/api/projects", {
    data: input,
    headers,
  });
  expect(
    res.status(),
    `POST /api/projects failed (${res.status()}): ${await res.text()}`,
  ).toBe(201);
  const body = (await res.json()) as unknown;
  const project = pickEntity(body, ["project", "data"]);
  return {
    id: requireStringField(project, ["id"], "project.id"),
    slug: requireStringField(project, ["slug"], "project.slug"),
    title: requireStringField(project, ["title"], "project.title"),
    raw: project,
  };
}

export interface CreateSceneInput {
  title: string;
  orderIndex?: number;
  worldPack?: WorldPack;
  timeOfDay?: TimeOfDay;
  atmosphere?: Atmosphere;
  speakerName?: string;
  speakerCharacterId?: string | null;
  speakerEmotion?: Emotion;
  speakerPosition?: SpeakerPosition;
  narration?: string;
  dialogue?: string;
  choices?: Array<{ id: string; label: string; targetSceneId: string | null }>;
  cameraNote?: string;
}

export async function addSceneApi(
  request: APIRequestContext,
  projectId: string,
  input: CreateSceneInput,
  headers?: Record<string, string>,
): Promise<{ id: string; raw: JsonRecord }> {
  const res = await request.post(`/api/projects/${projectId}/scenes`, {
    data: input,
    headers,
  });
  expect(
    res.status(),
    `POST /api/projects/${projectId}/scenes failed (${res.status()}): ${await res.text()}`,
  ).toBe(201);
  const body = (await res.json()) as unknown;
  const scene = pickEntity(body, ["scene", "data"]);
  return {
    id: requireStringField(scene, ["id"], "scene.id"),
    raw: scene,
  };
}

export interface CreateCharacterInput {
  name: string;
  epithet?: string;
  japaneseName?: string;
  role?: string;
  bio?: string;
  hairStyle?: HairStyle;
  hairColor?: string;
  eyeColor?: string;
  accentColor?: string;
  outfitStyle?: OutfitStyle;
  defaultEmotion?: Emotion;
  stats?: Array<{ label: string; value: number }>;
}

export async function addCharacterApi(
  request: APIRequestContext,
  projectId: string,
  input: CreateCharacterInput,
  headers?: Record<string, string>,
): Promise<{ id: string; raw: JsonRecord }> {
  const res = await request.post(`/api/projects/${projectId}/characters`, {
    data: input,
    headers,
  });
  expect(
    res.status(),
    `POST /api/projects/${projectId}/characters failed (${res.status()}): ${await res.text()}`,
  ).toBe(201);
  const body = (await res.json()) as unknown;
  const character = pickEntity(body, ["character", "data"]);
  return {
    id: requireStringField(character, ["id"], "character.id"),
    raw: character,
  };
}

export interface PublishResult {
  releaseId: string;
  versionNumber: number;
  assetHash: string;
  sizeBytes: number;
  liveUrl: string;
  embedUrl: string;
  logs: JsonRecord[];
  raw: JsonRecord;
}

export async function publishProjectApi(
  request: APIRequestContext,
  projectId: string,
  commitMessage = "E2E studio publish",
  headers?: Record<string, string>,
): Promise<PublishResult> {
  const res = await request.post("/api/publish", {
    data: { projectId, commitMessage },
    headers,
  });
  expect(
    [200, 201],
    `POST /api/publish failed (${res.status()}): ${await res.text()}`,
  ).toContain(res.status());
  const body = (await res.json()) as JsonRecord;
  const release = pickEntity(body, ["release", "data"]);
  const logs = Array.isArray(body.logs)
    ? body.logs.filter(isRecord)
    : Array.isArray(body.deployLogs)
      ? body.deployLogs.filter(isRecord)
      : [];

  return {
    releaseId: requireStringField(release, ["id"], "release.id"),
    versionNumber: requireNumberField(
      release,
      ["versionNumber"],
      "release.versionNumber",
    ),
    assetHash: requireStringField(release, ["assetHash"], "release.assetHash"),
    sizeBytes: requireNumberField(release, ["sizeBytes"], "release.sizeBytes"),
    liveUrl:
      typeof body.liveUrl === "string"
        ? body.liveUrl
        : typeof release.liveUrl === "string"
          ? release.liveUrl
          : "",
    embedUrl:
      typeof body.embedUrl === "string"
        ? body.embedUrl
        : typeof release.embedUrl === "string"
          ? release.embedUrl
          : "",
    logs,
    raw: body,
  };
}

export async function rollbackProjectApi(
  request: APIRequestContext,
  projectId: string,
  targetReleaseId: string,
  headers?: Record<string, string>,
): Promise<JsonRecord> {
  const res = await request.post("/api/publish/rollback", {
    data: { projectId, targetReleaseId, releaseId: targetReleaseId },
    headers,
  });
  expect(
    res.status(),
    `POST /api/publish/rollback failed (${res.status()}): ${await res.text()}`,
  ).toBe(200);
  return (await res.json()) as JsonRecord;
}

export async function switchPlanApi(
  request: APIRequestContext,
  plan: PlanId,
  workspaceId?: string,
): Promise<JsonRecord> {
  const payload = workspaceId ? { plan, workspaceId } : { plan };
  let res = await request.patch("/api/billing", { data: payload });
  if (res.status() === 405) {
    res = await request.post("/api/billing", { data: payload });
  }
  expect(
    res.status(),
    `Billing plan switch to "${plan}" failed (${res.status()}): ${await res.text()}`,
  ).toBe(200);
  return (await res.json()) as JsonRecord;
}

export interface CreatedApiKey {
  id: string;
  key: string;
  keyPrefix: string;
  scopes: string[];
  raw: JsonRecord;
}

export async function createApiKeyApi(
  request: APIRequestContext,
  input: { name: string; scopes: readonly ApiKeyScope[] },
): Promise<CreatedApiKey> {
  const res = await request.post("/api/v1/keys", {
    data: { name: input.name, scopes: [...input.scopes] },
  });
  expect(
    res.status(),
    `POST /api/v1/keys failed (${res.status()}): ${await res.text()}`,
  ).toBe(201);
  const body = (await res.json()) as JsonRecord;
  const entity = pickEntity(body, ["apiKey", "key", "data"]);
  const rawSecret =
    typeof body.token === "string"
      ? body.token
      : typeof body.plainTextKey === "string"
        ? body.plainTextKey
        : typeof body.rawKey === "string"
          ? body.rawKey
          : typeof body.key === "string"
            ? body.key
            : requireStringField(
                entity,
                ["token", "plainTextKey", "rawKey", "key", "secret"],
                "apiKey.token",
              );

  return {
    id: requireStringField(entity, ["id"], "apiKey.id"),
    key: rawSecret,
    keyPrefix: requireStringField(entity, ["keyPrefix"], "apiKey.keyPrefix"),
    scopes: Array.isArray(entity.scopes)
      ? entity.scopes.filter((item): item is string => typeof item === "string")
      : [...input.scopes],
    raw: body,
  };
}

export interface CreatedWebhook {
  id: string;
  url: string;
  secret: string;
  events: string[];
  raw: JsonRecord;
}

export async function createWebhookApi(
  request: APIRequestContext,
  input: { url: string; events: readonly WebhookEventType[]; active?: boolean },
  headers?: Record<string, string>,
): Promise<CreatedWebhook> {
  const res = await request.post("/api/v1/webhooks", {
    data: {
      url: input.url,
      events: [...input.events],
      ...(input.active !== undefined ? { active: input.active } : {}),
    },
    headers,
  });
  expect(
    res.status(),
    `POST /api/v1/webhooks failed (${res.status()}): ${await res.text()}`,
  ).toBe(201);
  const body = (await res.json()) as JsonRecord;
  const entity = pickEntity(body, ["webhook", "data"]);
  const secret =
    typeof body.secret === "string"
      ? body.secret
      : requireStringField(entity, ["secret"], "webhook.secret");

  return {
    id: requireStringField(entity, ["id"], "webhook.id"),
    url: requireStringField(entity, ["url"], "webhook.url"),
    secret,
    events: Array.isArray(entity.events)
      ? entity.events.filter((item): item is string => typeof item === "string")
      : [...input.events],
    raw: body,
  };
}

export interface McpResponse {
  status: number;
  body: JsonRecord;
}

export async function mcpCall(
  request: APIRequestContext,
  endpoint: "/api/mcp" | "/mcp",
  payload: {
    id?: string | number;
    method: string;
    params?: JsonRecord;
  },
  headers?: Record<string, string>,
): Promise<McpResponse> {
  const res = await request.post(endpoint, {
    data: {
      jsonrpc: "2.0",
      id: payload.id ?? 1,
      method: payload.method,
      ...(payload.params ? { params: payload.params } : {}),
    },
    headers: {
      "Content-Type": "application/json",
      ...headers,
    },
  });
  const body = (await res.json()) as JsonRecord;
  return { status: res.status(), body };
}

export interface RawHttpResponse {
  status: number;
  headers: http.IncomingHttpHeaders;
  body: string;
}

export function rawHostRequest(
  baseUrl: string,
  reqPath: string,
  hostHeader: string,
  options?: {
    method?: string;
    headers?: Record<string, string>;
    body?: string;
  },
): Promise<RawHttpResponse> {
  return new Promise((resolve, reject) => {
    const parsed = new URL(baseUrl);
    const isHttps = parsed.protocol === "https:";
    const transport = isHttps ? https : http;
    const port = parsed.port
      ? Number.parseInt(parsed.port, 10)
      : isHttps
        ? 443
        : 80;

    const req = transport.request(
      {
        hostname: parsed.hostname,
        port,
        path: reqPath,
        method: options?.method ?? "GET",
        headers: {
          Host: hostHeader,
          ...(options?.headers ?? {}),
        },
      },
      (res) => {
        const chunks: Buffer[] = [];
        res.on("data", (chunk: Buffer) => chunks.push(chunk));
        res.on("end", () => {
          resolve({
            status: res.statusCode ?? 0,
            headers: res.headers,
            body: Buffer.concat(chunks).toString("utf8"),
          });
        });
      },
    );

    req.on("error", reject);
    if (options?.body) {
      req.write(options.body);
    }
    req.end();
  });
}

const ANALYTICS_CONTAINER_KEYS = [
  "summary",
  "totals",
  "analytics",
  "metrics",
  "stats",
  "data",
  "counts",
  "project",
] as const;

const ANALYTICS_VIEW_KEYS = [
  "totalPageviews",
  "totalViews",
  "pageviews",
  "views",
  "pageviewCount",
  "viewCount",
] as const;

const ANALYTICS_EVENT_MAP_KEYS = [
  "byEventType",
  "eventsByType",
  "eventCounts",
  "counts",
] as const;

const ANALYTICS_REACTION_KEYS = [
  "totalReactions",
  "reactionCount",
  "reactionsCount",
  "reactions",
  "reactionsByKind",
] as const;

function collectAnalyticsContainers(body: JsonRecord): JsonRecord[] {
  const containers: JsonRecord[] = [body];
  for (const key of ANALYTICS_CONTAINER_KEYS) {
    const nested = body[key];
    if (isRecord(nested)) {
      containers.push(nested);
      for (const innerKey of ANALYTICS_CONTAINER_KEYS) {
        const inner = nested[innerKey];
        if (isRecord(inner)) {
          containers.push(inner);
        }
      }
    }
  }
  return containers;
}

export function extractAnalyticsViews(body: unknown): number {
  if (!isRecord(body)) {
    throw new Error(
      `Expected JSON object analytics payload, got ${typeof body}: ${JSON.stringify(body)}`,
    );
  }
  const containers = collectAnalyticsContainers(body);
  for (const container of containers) {
    for (const key of ANALYTICS_VIEW_KEYS) {
      const value = container[key];
      if (typeof value === "number" && Number.isFinite(value) && value >= 0) {
        return value;
      }
    }
    for (const mapKey of ANALYTICS_EVENT_MAP_KEYS) {
      const eventMap = container[mapKey];
      if (isRecord(eventMap)) {
        const pv = eventMap.pageview ?? eventMap.pageviews;
        if (typeof pv === "number" && Number.isFinite(pv) && pv >= 0) {
          return pv;
        }
      }
    }
  }
  return 0;
}

export function extractAnalyticsReactions(body: unknown): number {
  if (!isRecord(body)) {
    throw new Error(
      `Expected JSON object analytics payload, got ${typeof body}: ${JSON.stringify(body)}`,
    );
  }
  const containers = collectAnalyticsContainers(body);
  for (const container of containers) {
    for (const key of ANALYTICS_REACTION_KEYS) {
      const value = container[key];
      if (typeof value === "number" && Number.isFinite(value) && value >= 0) {
        return value;
      }
      if (Array.isArray(value)) {
        return value.length;
      }
      if (isRecord(value)) {
        if (
          typeof value.total === "number" &&
          Number.isFinite(value.total) &&
          value.total >= 0
        ) {
          return value.total;
        }
        const sum = Object.values(value).reduce<number>(
          (acc, item) =>
            typeof item === "number" && Number.isFinite(item) && item >= 0
              ? acc + item
              : acc,
          0,
        );
        if (sum > 0) {
          return sum;
        }
      }
    }
  }
  return 0;
}

function tryParseJsonRecord(raw: string): JsonRecord | null {
  const trimmed = raw.trim();
  if (!trimmed) {
    return null;
  }
  try {
    const direct: unknown = JSON.parse(trimmed);
    if (isRecord(direct)) {
      return direct;
    }
  } catch {
    // Fall through to check markdown JSON code fence
  }
  const fenced = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i);
  if (fenced && fenced[1]) {
    try {
      const parsed: unknown = JSON.parse(fenced[1].trim());
      if (isRecord(parsed)) {
        return parsed;
      }
    } catch {
      return null;
    }
  }
  return null;
}

export function assertMcpToolSuccess(
  res: McpResponse,
  toolName: string,
): JsonRecord {
  expect(
    res.status,
    `MCP tool "${toolName}" returned HTTP ${res.status}: ${JSON.stringify(res.body)}`,
  ).toBe(200);
  expect(
    res.body.error,
    `MCP tool "${toolName}" returned JSON-RPC error: ${JSON.stringify(res.body.error)}`,
  ).toBeUndefined();
  expect(
    isRecord(res.body.result),
    `MCP tool "${toolName}" missing object result: ${JSON.stringify(res.body)}`,
  ).toBe(true);
  const result = res.body.result as JsonRecord;
  expect(
    result.isError,
    `MCP tool "${toolName}" returned isError=true: ${JSON.stringify(result)}`,
  ).not.toBe(true);
  return result;
}

export function extractMcpToolJson(
  res: McpResponse,
  toolName: string,
): JsonRecord {
  const result = assertMcpToolSuccess(res, toolName);
  if (isRecord(result.structuredContent)) {
    return result.structuredContent;
  }
  if (Array.isArray(result.content)) {
    for (const item of result.content) {
      if (!isRecord(item)) {
        continue;
      }
      if (typeof item.text === "string") {
        const parsed = tryParseJsonRecord(item.text);
        if (parsed !== null) {
          return parsed;
        }
      }
      if (isRecord(item.json)) {
        return item.json;
      }
      if (isRecord(item.resource) && typeof item.resource.text === "string") {
        const parsed = tryParseJsonRecord(item.resource.text);
        if (parsed !== null) {
          return parsed;
        }
      }
    }
  }
  const directStructuredKeys: readonly string[] = [
    ...ANALYTICS_CONTAINER_KEYS,
    ...ANALYTICS_VIEW_KEYS,
    ...ANALYTICS_REACTION_KEYS,
    "projects",
    "release",
  ];
  for (const key of directStructuredKeys) {
    if (key in result) {
      return result;
    }
  }
  throw new Error(
    `MCP tool "${toolName}" did not return structured JSON in result.structuredContent or result.content: ${JSON.stringify(result)}`,
  );
}

export async function assertShareModalContainsEmbedAndQr(
  page: Page,
  slug: string,
): Promise<void> {
  const expectedSharePath = `/s/${slug}`;
  const expectedEmbedPath = `/embed/${slug}`;

  await expect
    .poll(
      async () => {
        const dialog = page.getByRole("dialog");
        const hasDialog =
          (await dialog.count()) > 0 && (await dialog.first().isVisible());
        const container = hasDialog ? dialog.first() : page.getByRole("main");

        const visibleText = await container.innerText();
        const formValues = await container
          .locator("input, textarea")
          .evaluateAll((elements) =>
            elements.map((el) =>
              el instanceof HTMLInputElement ||
              el instanceof HTMLTextAreaElement
                ? el.value
                : "",
            ),
          );

        const combinedText = [visibleText, ...formValues].join("\n");
        const hasSharePath = combinedText.includes(expectedSharePath);
        const hasEmbedPath = combinedText.includes(expectedEmbedPath);
        const hasIframeTag = /<iframe\b/i.test(combinedText);

        const hasDedicatedQrSvg = await container.locator("svg").evaluateAll(
          (svgs, inDialog) => {
            return svgs.some((svg) => {
              const style = window.getComputedStyle(svg);
              if (
                style.display === "none" ||
                style.visibility === "hidden" ||
                style.opacity === "0"
              ) {
                return false;
              }
              const rect = svg.getBoundingClientRect();
              if (rect.width < 48 || rect.height < 48) {
                return false;
              }
              const aspectRatio =
                Math.max(rect.width, rect.height) /
                Math.min(rect.width, rect.height);
              if (aspectRatio > 1.35) {
                return false;
              }
              const hasGradient =
                svg.querySelector("linearGradient, radialGradient") !== null;
              if (hasGradient) {
                return false;
              }
              const ariaLabel = svg.getAttribute("aria-label") ?? "";
              const titleText = svg.querySelector("title")?.textContent ?? "";
              const parentText = svg.parentElement?.textContent ?? "";
              const hasQrLabel =
                /\bqr\b/i.test(ariaLabel) ||
                /\bqr\b/i.test(titleText) ||
                (inDialog && /\bqr\b/i.test(parentText));

              const rectCount = svg.querySelectorAll("rect").length;
              const pathDLength = Array.from(svg.querySelectorAll("path")).reduce(
                (acc, p) => acc + (p.getAttribute("d")?.length ?? 0),
                0,
              );
              const looksLikeQrMatrix = rectCount >= 20 || pathDLength >= 200;

              return hasQrLabel || looksLikeQrMatrix;
            });
          },
          hasDialog,
        );

        return {
          container: hasDialog ? "dialog" : "main",
          hasSharePath,
          hasEmbedPath,
          hasIframeTag,
          hasDedicatedQrSvg,
        };
      },
      {
        timeout: 10_000,
        message: `Expected Share container to contain "${expectedSharePath}", "${expectedEmbedPath}", "<iframe", and a dedicated inline QR <svg>`,
      },
    )
    .toMatchObject({
      hasSharePath: true,
      hasEmbedPath: true,
      hasIframeTag: true,
      hasDedicatedQrSvg: true,
    });

  const externalQrImgCount = await page.evaluate(() => {
    return Array.from(document.querySelectorAll("img")).filter((img) =>
      /qrserver|chart\.googleapis|quickchart/i.test(img.src),
    ).length;
  });
  expect(
    externalQrImgCount,
    "QR code must be a self-contained inline SVG with zero external QR image hosts",
  ).toBe(0);
}
