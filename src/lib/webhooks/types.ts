import {
  WEBHOOK_EVENT_TYPES,
  type WebhookEventType,
} from "@/lib/types";
import type { DnsLookupFn } from "@/lib/providers/ssrf";

/**
 * Extended subscribable webhook events for M5 while keeping frozen
 * `WEBHOOK_EVENT_TYPES` in `src/lib/types.ts` intact.
 */
export const SUBSCRIBABLE_WEBHOOK_EVENTS = [
  ...WEBHOOK_EVENT_TYPES,
  "project.updated",
  "domain.verified",
] as const;

export type SubscribableWebhookEvent =
  (typeof SUBSCRIBABLE_WEBHOOK_EVENTS)[number];

/**
 * All event types that can appear in `webhook_deliveries` (subscribable
 * lifecycle events plus explicit on-demand `"webhook.test"` pings).
 */
export const WEBHOOK_DELIVERY_EVENT_TYPES = [
  ...SUBSCRIBABLE_WEBHOOK_EVENTS,
  "webhook.test",
] as const;

export type WebhookDeliveryEventType =
  (typeof WEBHOOK_DELIVERY_EVENT_TYPES)[number];

export type CanonicalWebhookEventType = WebhookEventType;

export const DEFAULT_WEBHOOK_EVENTS: readonly SubscribableWebhookEvent[] = [
  "release.published",
  "release.rolled_back",
  "lead.captured",
];

const SUBSCRIBABLE_EVENT_SET: ReadonlySet<string> = new Set(
  SUBSCRIBABLE_WEBHOOK_EVENTS,
);

const DELIVERY_EVENT_SET: ReadonlySet<string> = new Set(
  WEBHOOK_DELIVERY_EVENT_TYPES,
);

export function isSubscribableWebhookEvent(
  value: string,
): value is SubscribableWebhookEvent {
  return SUBSCRIBABLE_EVENT_SET.has(value);
}

export function isWebhookDeliveryEventType(
  value: string,
): value is WebhookDeliveryEventType {
  return DELIVERY_EVENT_SET.has(value);
}

export function parseWebhookEventsJson(raw: string): SubscribableWebhookEvent[] {
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) {
      return [];
    }
    const seen = new Set<string>();
    const out: SubscribableWebhookEvent[] = [];
    for (const item of parsed) {
      if (typeof item !== "string") {
        continue;
      }
      const trimmed = item.trim();
      if (isSubscribableWebhookEvent(trimmed) && !seen.has(trimmed)) {
        seen.add(trimmed);
        out.push(trimmed);
      }
    }
    return out;
  } catch {
    return [];
  }
}

export function normalizeWebhookEvents(
  events: readonly string[],
): SubscribableWebhookEvent[] {
  const seen = new Set<string>();
  const out: SubscribableWebhookEvent[] = [];
  for (const item of events) {
    const trimmed = item.trim();
    if (isSubscribableWebhookEvent(trimmed) && !seen.has(trimmed)) {
      seen.add(trimmed);
      out.push(trimmed);
    }
  }
  return out;
}

export interface WebhookDto {
  id: string;
  workspaceId: string;
  url: string;
  events: SubscribableWebhookEvent[];
  active: boolean;
  secretPreview: string;
  hasSecret: boolean;
  secret: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface WebhookDeliveryDto {
  id: string;
  webhookId: string;
  webhookUrl?: string;
  eventType: string;
  payloadJson: string;
  signature: string;
  statusCode: number;
  responseBody: string;
  success: boolean;
  attempt: number;
  createdAt: string;
}

export type WebhookFetchFn = (
  input: string | URL,
  init?: RequestInit,
) => Promise<Response>;

export interface WebhookDeliveryDeps {
  fetchFn?: WebhookFetchFn;
  lookup?: DnsLookupFn;
  timeoutMs?: number;
  now?: () => Date;
}

export type WebhookUrlValidationResult =
  | {
      valid: true;
      normalizedUrl: string;
      parsed: URL;
      hostname: string;
    }
  | {
      valid: false;
      code: "SSRF_BLOCKED" | "INVALID_WEBHOOK_URL";
      error: string;
    };

export type WebhookHostGuardResult =
  | {
      allowed: true;
      resolvedIps: string[];
    }
  | {
      allowed: false;
      kind: "ssrf_blocked" | "dns_error";
      reason: string;
    };
