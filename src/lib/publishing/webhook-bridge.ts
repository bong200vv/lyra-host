import type { WebhookEventType } from "@/lib/types";

export type PublishWebhookDispatcher = (
  workspaceId: string,
  eventType: WebhookEventType,
  payload: Record<string, unknown>,
) => Promise<void>;

const globalForWebhookBridge = globalThis as typeof globalThis & {
  __lyraWebhookDispatcher?: PublishWebhookDispatcher | null;
};

/**
 * Registers the M5 webhook dispatcher without coupling M3 publishing code to M5 modules.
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
 * Dispatches a lifecycle event if an M5 webhook dispatcher is registered.
 * Non-fatal by design: webhook delivery failures never abort committed publishes or rollbacks.
 */
export async function emitPublishWebhookEvent(
  workspaceId: string,
  eventType: WebhookEventType,
  payload: Record<string, unknown>,
): Promise<boolean> {
  const dispatcher = globalForWebhookBridge.__lyraWebhookDispatcher;
  if (!dispatcher) {
    return false;
  }
  try {
    await dispatcher(workspaceId, eventType, payload);
    return true;
  } catch (err) {
    console.warn(
      `[lyra] Webhook bridge failed for ${eventType} in workspace ${workspaceId}:`,
      err instanceof Error ? err.message : "Unknown error",
    );
    return false;
  }
}
