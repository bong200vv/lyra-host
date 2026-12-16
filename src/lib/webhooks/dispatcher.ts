import crypto from "node:crypto";
import { and, desc, eq, inArray } from "drizzle-orm";
import { getDb } from "@/db";
import {
  webhookDeliveries,
  webhooks,
  type WebhookDeliveryRow,
  type WebhookRow,
} from "@/db/schema";
import { AuthError } from "@/lib/auth/errors";
import { maskWebhookSecret, signWebhookPayload } from "./signing";
import { resolveAndGuardWebhookHost, validateWebhookUrl } from "./ssrf";
import {
  parseWebhookEventsJson,
  type WebhookDeliveryDeps,
  type WebhookDeliveryDto,
  type WebhookDeliveryEventType,
  type WebhookDto,
} from "./types";

export const DEFAULT_WEBHOOK_TIMEOUT_MS = 2500;
export const MAX_RESPONSE_BODY_CHARS = 2048;
export const MAX_RESPONSE_READ_BYTES = 16 * 1024;
export const MAX_WEBHOOKS_PER_WORKSPACE = 25;

export function generateWebhookId(): string {
  return `whk_${crypto.randomUUID().replace(/-/g, "")}`;
}

export function generateWebhookDeliveryId(): string {
  return `whd_${crypto.randomUUID().replace(/-/g, "")}`;
}

export function serializeWebhook(
  row: WebhookRow,
  options?: { includeSecret?: boolean },
): WebhookDto {
  const includeSecret = options?.includeSecret === true;
  return {
    id: row.id,
    workspaceId: row.workspaceId,
    url: row.url,
    events: parseWebhookEventsJson(row.eventsJson),
    active: row.active === 1,
    secretPreview: maskWebhookSecret(row.secret),
    hasSecret: row.secret.length > 0,
    secret: includeSecret ? row.secret : null,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  };
}

export function serializeWebhookDelivery(
  row: WebhookDeliveryRow,
  webhookUrl?: string,
): WebhookDeliveryDto {
  return {
    id: row.id,
    webhookId: row.webhookId,
    ...(webhookUrl !== undefined ? { webhookUrl } : {}),
    eventType: row.eventType,
    payloadJson: row.payloadJson,
    signature: row.signature,
    statusCode: row.statusCode,
    responseBody: row.responseBody,
    success: row.success === 1,
    attempt: row.attempt,
    createdAt: row.createdAt,
  };
}

function sanitizeResponseBody(raw: string): string {
  return raw.replace(/\u0000/g, "").slice(0, MAX_RESPONSE_BODY_CHARS);
}

async function readBoundedResponseBody(res: Response): Promise<string> {
  if (!res.body) {
    try {
      const text = await res.text();
      return sanitizeResponseBody(text);
    } catch {
      return "";
    }
  }

  const reader = res.body.getReader();
  const chunks: Uint8Array[] = [];
  let totalBytes = 0;

  try {
    while (totalBytes < MAX_RESPONSE_READ_BYTES) {
      const { done, value } = await reader.read();
      if (done) {
        break;
      }
      if (!value || value.byteLength === 0) {
        continue;
      }
      const remaining = MAX_RESPONSE_READ_BYTES - totalBytes;
      if (value.byteLength > remaining) {
        chunks.push(value.subarray(0, remaining));
        totalBytes += remaining;
        await reader.cancel().catch(() => {});
        break;
      }
      chunks.push(value);
      totalBytes += value.byteLength;
    }
  } catch {
    // Preserve whatever prefix was already buffered before stream error/abort
  } finally {
    reader.releaseLock();
  }

  if (chunks.length === 0) {
    return "";
  }

  const combined = new Uint8Array(totalBytes);
  let offset = 0;
  for (const chunk of chunks) {
    combined.set(chunk, offset);
    offset += chunk.byteLength;
  }

  return sanitizeResponseBody(new TextDecoder("utf-8", { fatal: false }).decode(combined));
}

function formatDeliveryNetworkError(err: unknown, timeoutMs: number): string {
  if (err && typeof err === "object") {
    const named = err as { name?: string; message?: string; cause?: { code?: string; message?: string } };
    if (named.name === "TimeoutError" || named.name === "AbortError") {
      return `Webhook delivery timed out after ${timeoutMs}ms.`;
    }
    const causeCode = named.cause?.code;
    if (typeof causeCode === "string" && causeCode.length > 0) {
      return `Webhook delivery failed (${causeCode}): ${named.cause?.message ?? named.message ?? "network error"}`;
    }
    if (typeof named.message === "string" && named.message.length > 0) {
      return `Webhook delivery failed: ${named.message}`;
    }
  }
  return "Webhook delivery failed due to a network error.";
}

const globalForWebhookDeps = globalThis as typeof globalThis & {
  __lyraWebhookDeliveryDeps?: WebhookDeliveryDeps | null;
};

export function setDefaultWebhookDeliveryDepsForTests(
  deps: WebhookDeliveryDeps | null,
): void {
  globalForWebhookDeps.__lyraWebhookDeliveryDeps = deps;
}

export function resetDefaultWebhookDeliveryDepsForTests(): void {
  globalForWebhookDeps.__lyraWebhookDeliveryDeps = null;
}

/**
 * Signs and delivers a single webhook event, ALWAYS persisting a signed
 * `webhook_deliveries` audit record (even on SSRF block, DNS error on RFC 2606
 * hosts, 3xx redirect block, timeout, or non-2xx HTTP status).
 */
export async function deliverWebhookEvent(
  webhook: WebhookRow,
  eventType: WebhookDeliveryEventType,
  data: Record<string, unknown>,
  deps?: WebhookDeliveryDeps,
): Promise<WebhookDeliveryDto> {
  const effectiveDeps: WebhookDeliveryDeps = {
    ...(globalForWebhookDeps.__lyraWebhookDeliveryDeps ?? {}),
    ...(deps ?? {}),
  };
  const nowDate = effectiveDeps.now ? effectiveDeps.now() : new Date();
  const createdAt = nowDate.toISOString();
  const timestampSeconds = Math.floor(nowDate.getTime() / 1000);
  const deliveryId = generateWebhookDeliveryId();
  const timeoutMs =
    typeof effectiveDeps.timeoutMs === "number" && effectiveDeps.timeoutMs > 0
      ? effectiveDeps.timeoutMs
      : DEFAULT_WEBHOOK_TIMEOUT_MS;

  const envelope = {
    id: deliveryId,
    event: eventType,
    workspaceId: webhook.workspaceId,
    createdAt,
    data,
  };
  const payloadJson = JSON.stringify(envelope);
  const signed = signWebhookPayload(
    webhook.secret,
    payloadJson,
    timestampSeconds,
  );

  let statusCode = 0;
  let responseBody = "";
  let success = false;

  const urlCheck = validateWebhookUrl(webhook.url);
  if (!urlCheck.valid) {
    responseBody = sanitizeResponseBody(urlCheck.error);
  } else {
    const hostGuard = await resolveAndGuardWebhookHost(urlCheck.parsed, {
      lookup: effectiveDeps.lookup,
      timeoutMs,
    });

    if (!hostGuard.allowed) {
      responseBody = sanitizeResponseBody(hostGuard.reason);
    } else {
      const fetchFn = effectiveDeps.fetchFn ?? globalThis.fetch;
      try {
        const res = await fetchFn(urlCheck.normalizedUrl, {
          method: "POST",
          headers: {
            "Content-Type": "application/json; charset=utf-8",
            "User-Agent": "lyra-host-webhooks/1.0",
            "X-Lyra-Event": eventType,
            "X-Lyra-Delivery": deliveryId,
            "X-Lyra-Signature": signed.signature,
          },
          body: payloadJson,
          redirect: "manual",
          signal: AbortSignal.timeout(timeoutMs),
        });

        statusCode = res.status;

        if (res.status >= 300 && res.status < 400) {
          success = false;
          responseBody =
            "Redirect responses (3xx) are blocked for SSRF protection.";
          if (res.body) {
            await res.body.cancel().catch(() => {});
          }
        } else {
          success = res.status >= 200 && res.status < 300;
          responseBody = await readBoundedResponseBody(res);
        }
      } catch (err) {
        statusCode = 0;
        success = false;
        responseBody = sanitizeResponseBody(
          formatDeliveryNetworkError(err, timeoutMs),
        );
      }
    }
  }

  const db = getDb();
  const rowToInsert: WebhookDeliveryRow = {
    id: deliveryId,
    webhookId: webhook.id,
    eventType,
    payloadJson,
    signature: signed.signature,
    statusCode,
    responseBody,
    success: success ? 1 : 0,
    attempt: 1,
    createdAt,
  };

  db.insert(webhookDeliveries).values(rowToInsert).run();

  return serializeWebhookDelivery(rowToInsert, webhook.url);
}

/**
 * Dispatches a lifecycle event to every active webhook in `workspaceId`
 * subscribed to `eventType`. Returns immediately (`[]`) if no webhooks match
 * and never throws out of lifecycle callers.
 */
export async function dispatchWorkspaceWebhooks(
  workspaceId: string,
  eventType: WebhookDeliveryEventType,
  data: Record<string, unknown>,
  deps?: WebhookDeliveryDeps,
): Promise<WebhookDeliveryDto[]> {
  const db = getDb();
  const activeHooks = db
    .select()
    .from(webhooks)
    .where(and(eq(webhooks.workspaceId, workspaceId), eq(webhooks.active, 1)))
    .all();

  if (activeHooks.length === 0) {
    return [];
  }

  const matchingHooks = activeHooks.filter((hook) => {
    const subscribed = parseWebhookEventsJson(hook.eventsJson);
    return (subscribed as readonly string[]).includes(eventType);
  });

  if (matchingHooks.length === 0) {
    return [];
  }

  const settled = await Promise.allSettled(
    matchingHooks.map((hook) =>
      deliverWebhookEvent(hook, eventType, data, deps),
    ),
  );

  const delivered: WebhookDeliveryDto[] = [];
  for (const outcome of settled) {
    if (outcome.status === "fulfilled") {
      delivered.push(outcome.value);
    } else {
      console.warn(
        `[lyra] Webhook delivery threw unexpectedly for ${eventType}:`,
        outcome.reason instanceof Error
          ? outcome.reason.message
          : "Unknown error",
      );
    }
  }

  return delivered;
}

/**
 * Sends a signed `"webhook.test"` ping directly to a specific workspace webhook
 * regardless of its subscribed `eventsJson` filter, and persists the delivery.
 */
export async function sendWebhookTestPing(
  webhookId: string,
  workspaceId: string,
  deps?: WebhookDeliveryDeps,
): Promise<{ webhook: WebhookDto; delivery: WebhookDeliveryDto }> {
  const db = getDb();
  const hook = db
    .select()
    .from(webhooks)
    .where(
      and(eq(webhooks.id, webhookId), eq(webhooks.workspaceId, workspaceId)),
    )
    .get();

  if (!hook) {
    throw new AuthError("Webhook not found", 404, "WEBHOOK_NOT_FOUND");
  }

  const delivery = await deliverWebhookEvent(
    hook,
    "webhook.test",
    {
      webhookId: hook.id,
      workspaceId: hook.workspaceId,
      url: hook.url,
      message: "Signed test ping from lyra.host webhook dispatcher.",
    },
    deps,
  );

  return {
    webhook: serializeWebhook(hook),
    delivery,
  };
}

export function listWebhookDeliveries(
  workspaceId: string,
  options?: { webhookId?: string; limit?: number },
): WebhookDeliveryDto[] {
  const db = getDb();
  const limit = Math.max(1, Math.min(options?.limit ?? 50, 100));

  const workspaceHooks = db
    .select({ id: webhooks.id, url: webhooks.url })
    .from(webhooks)
    .where(eq(webhooks.workspaceId, workspaceId))
    .all();

  if (workspaceHooks.length === 0) {
    return [];
  }

  const urlMap = new Map(workspaceHooks.map((h) => [h.id, h.url]));

  if (options?.webhookId) {
    if (!urlMap.has(options.webhookId)) {
      return [];
    }
    const rows = db
      .select()
      .from(webhookDeliveries)
      .where(eq(webhookDeliveries.webhookId, options.webhookId))
      .orderBy(desc(webhookDeliveries.createdAt), desc(webhookDeliveries.id))
      .limit(limit)
      .all();
    return rows.map((row) =>
      serializeWebhookDelivery(row, urlMap.get(row.webhookId)),
    );
  }

  const hookIds = workspaceHooks.map((h) => h.id);
  const rows = db
    .select()
    .from(webhookDeliveries)
    .where(inArray(webhookDeliveries.webhookId, hookIds))
    .orderBy(desc(webhookDeliveries.createdAt), desc(webhookDeliveries.id))
    .limit(limit)
    .all();

  return rows.map((row) =>
    serializeWebhookDelivery(row, urlMap.get(row.webhookId)),
  );
}
