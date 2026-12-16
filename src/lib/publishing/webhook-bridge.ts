import type { WebhookEventType } from "@/lib/types";
import {
  dispatchWorkspaceWebhooks,
  type WebhookDeliveryEventType,
} from "@/lib/webhooks";

export type PublishWebhookDispatcher = (
  workspaceId: string,
  eventType: WebhookEventType,
  payload: Record<string, unknown>,
) => Promise<void>;

const PUBLISH_BRIDGE_SPY_EVENTS: ReadonlySet<string> = new Set([
  "release.published",
  "release.rolled_back",
  "release.failed",
  "lead.captured",
]);

const globalForWebhookBridge = globalThis as typeof globalThis & {
  __lyraWebhookDispatcher?: PublishWebhookDispatcher | null;
};

/**
 * Registers a test or custom publish webhook dispatcher.
 */
export function registerWebhookEventDispatcher(
  dispatcher: PublishWebhookDispatcher,
): void {
  globalForWebhookBridge.__lyraWebhookDispatcher = dispatcher;
}

export function resetWebhookEventDispatcherForTests(): void {
  globalForWebhookBridge.__lyraWebhookDispatcher = null;
}

/**
 * Dispatches a lifecycle webhook event to the registered test dispatcher (for
 * publish/lead bridge events) or directly to persisted workspace webhooks via
 * `dispatchWorkspaceWebhooks`.
 * Non-fatal by design: webhook delivery failures never abort committed mutations.
 */
export async function emitPublishWebhookEvent(
  workspaceId: string,
  eventType: WebhookDeliveryEventType,
  payload: Record<string, unknown>,
): Promise<boolean> {
  const customDispatcher = globalForWebhookBridge.__lyraWebhookDispatcher;
  try {
    if (customDispatcher && PUBLISH_BRIDGE_SPY_EVENTS.has(eventType)) {
      await customDispatcher(
        workspaceId,
        eventType as WebhookEventType,
        payload,
      );
      return true;
    }

    const deliveries = await dispatchWorkspaceWebhooks(
      workspaceId,
      eventType,
      payload,
    );
    return deliveries.length > 0;
  } catch (err) {
    console.warn(
      `[lyra] Webhook bridge failed for ${eventType} in workspace ${workspaceId}:`,
      err instanceof Error ? err.message : "Unknown error",
    );
    return false;
  }
}
