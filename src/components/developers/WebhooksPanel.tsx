"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import {
  Check,
  ChevronDown,
  ChevronUp,
  Copy,
  Eye,
  EyeOff,
  RefreshCw,
  RotateCcw,
  Send,
  Trash2,
} from "lucide-react";
import {
  DASHBOARD_CONTROL_CLASSES,
  formatUtcTimestamp,
  readApiError,
} from "@/components/dashboard/types";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { DeleteWebhookModal } from "./DeleteWebhookModal";
import {
  WEBHOOK_EVENT_META,
  truncateResponseBody,
  type SubscribableWebhookEvent,
  type WebhookDeliveryDto,
  type WebhookDto,
} from "./types";

export interface WebhooksPanelProps {
  workspaceId: string;
  workspaceName: string;
  canManageWebhooks: boolean;
  webhooks: WebhookDto[];
  deliveries: WebhookDeliveryDto[];
  loading: boolean;
  switchingWorkspace: boolean;
  onWebhookCreated: (webhook: WebhookDto) => void;
  onWebhookUpdated: (webhook: WebhookDto) => void;
  onWebhookDeleted: (webhookId: string, workspaceId: string) => void;
  onDeliveryRecorded: (delivery: WebhookDeliveryDto) => void;
  onRefreshDeliveries: () => Promise<void>;
}

type WebhookBusyAction = "test" | "toggle" | "reveal" | "rotate";

const DEFAULT_SELECTED_EVENTS: readonly SubscribableWebhookEvent[] = [
  "release.published",
  "release.rolled_back",
  "lead.captured",
];

export function WebhooksPanel({
  workspaceId,
  workspaceName,
  canManageWebhooks,
  webhooks,
  deliveries,
  loading,
  switchingWorkspace,
  onWebhookCreated,
  onWebhookUpdated,
  onWebhookDeleted,
  onDeliveryRecorded,
  onRefreshDeliveries,
}: WebhooksPanelProps) {
  const activeWorkspaceIdRef = useRef(workspaceId);
  const deleteReturnFocusRef = useRef<HTMLElement | null>(null);
  const unmountedRef = useRef(false);

  const [url, setUrl] = useState("");
  const [selectedEvents, setSelectedEvents] = useState<
    SubscribableWebhookEvent[]
  >([...DEFAULT_SELECTED_EVENTS]);
  const [creating, setCreating] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  // Ephemeral client-only revealed secrets map — wiped immediately on workspace switch
  const [revealedSecrets, setRevealedSecrets] = useState<
    Record<string, string>
  >({});
  const [busyWebhook, setBusyWebhook] = useState<{
    id: string;
    action: WebhookBusyAction;
  } | null>(null);
  const [confirmRotateId, setConfirmRotateId] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [webhookToDelete, setWebhookToDelete] = useState<WebhookDto | null>(
    null,
  );

  // Delivery logs filter & expandable inspector
  const [filterWebhookId, setFilterWebhookId] = useState<string>("all");
  const [expandedDeliveryId, setExpandedDeliveryId] = useState<string | null>(
    null,
  );
  const [refreshingLogs, setRefreshingLogs] = useState(false);

  useEffect(() => {
    unmountedRef.current = false;
    return () => {
      unmountedRef.current = true;
    };
  }, []);

  // Strict secret, modal, and inspector wipe whenever workspace changes
  useEffect(() => {
    activeWorkspaceIdRef.current = workspaceId;
    setFormError(null);
    setStatusMessage(null);
    setActionError(null);
    setRevealedSecrets({});
    setBusyWebhook(null);
    setConfirmRotateId(null);
    setCopiedId(null);
    setWebhookToDelete(null);
    setFilterWebhookId("all");
    setExpandedDeliveryId(null);
  }, [workspaceId]);

  function toggleEvent(eventName: SubscribableWebhookEvent) {
    setSelectedEvents((prev) => {
      if (prev.includes(eventName)) {
        return prev.filter((item) => item !== eventName);
      }
      return [...prev, eventName];
    });
  }

  async function copyText(id: string, value: string) {
    try {
      await navigator.clipboard.writeText(value);
      if (!unmountedRef.current) {
        setCopiedId(id);
        setTimeout(() => {
          if (!unmountedRef.current) {
            setCopiedId((prev) => (prev === id ? null : prev));
          }
        }, 2200);
      }
    } catch {
      if (!unmountedRef.current) {
        setActionError("Clipboard access failed. Select and copy manually.");
      }
    }
  }

  async function handleCreateWebhook(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!canManageWebhooks || creating || switchingWorkspace) {
      return;
    }

    const trimmedUrl = url.trim();
    if (!trimmedUrl) {
      setFormError("Enter a public HTTP or HTTPS webhook endpoint URL.");
      return;
    }
    if (selectedEvents.length === 0) {
      setFormError("Select at least one lifecycle event.");
      return;
    }

    const targetWorkspaceId = workspaceId;
    setCreating(true);
    setFormError(null);
    setActionError(null);
    setStatusMessage(null);

    try {
      const res = await fetch("/api/v1/webhooks", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          workspaceId: targetWorkspaceId,
          url: trimmedUrl,
          events: selectedEvents,
          active: true,
        }),
      });
      if (unmountedRef.current) {
        return;
      }

      if (!res.ok) {
        const err = await readApiError(res, "Unable to register webhook.");
        if (
          !unmountedRef.current &&
          targetWorkspaceId === activeWorkspaceIdRef.current
        ) {
          setFormError(err.message);
        }
        return;
      }

      const data = (await res.json()) as {
        webhook: WebhookDto;
        secret: string;
      };
      if (
        unmountedRef.current ||
        targetWorkspaceId !== activeWorkspaceIdRef.current
      ) {
        return;
      }

      setUrl("");
      setStatusMessage(
        `Registered webhook ${data.webhook.url}. Its signing secret is revealed below for immediate copy.`,
      );
      setRevealedSecrets((prev) => ({
        ...prev,
        [data.webhook.id]: data.secret,
      }));
      onWebhookCreated({ ...data.webhook, secret: null });
    } catch {
      if (
        !unmountedRef.current &&
        targetWorkspaceId === activeWorkspaceIdRef.current
      ) {
        setFormError("Network error while registering webhook endpoint.");
      }
    } finally {
      if (!unmountedRef.current) {
        setCreating(false);
      }
    }
  }

  async function handleToggleActive(webhook: WebhookDto) {
    if (!canManageWebhooks || busyWebhook || switchingWorkspace) {
      return;
    }
    const targetWorkspaceId = workspaceId;
    setBusyWebhook({ id: webhook.id, action: "toggle" });
    setActionError(null);
    setStatusMessage(null);

    try {
      const res = await fetch(
        `/api/v1/webhooks/${encodeURIComponent(webhook.id)}`,
        {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ active: !webhook.active }),
        },
      );
      if (unmountedRef.current) {
        return;
      }

      if (!res.ok) {
        const err = await readApiError(
          res,
          "Unable to update webhook status.",
        );
        if (
          !unmountedRef.current &&
          targetWorkspaceId === activeWorkspaceIdRef.current
        ) {
          setActionError(err.message);
        }
        return;
      }

      const data = (await res.json()) as { webhook: WebhookDto };
      if (
        !unmountedRef.current &&
        targetWorkspaceId === activeWorkspaceIdRef.current
      ) {
        setStatusMessage(
          data.webhook.active
            ? `Enabled deliveries for ${data.webhook.url}.`
            : `Paused deliveries for ${data.webhook.url}.`,
        );
        onWebhookUpdated(data.webhook);
      }
    } catch {
      if (
        !unmountedRef.current &&
        targetWorkspaceId === activeWorkspaceIdRef.current
      ) {
        setActionError("Network error while updating webhook status.");
      }
    } finally {
      if (!unmountedRef.current) {
        setBusyWebhook(null);
      }
    }
  }

  async function handleRevealOrHideSecret(webhook: WebhookDto) {
    if (!canManageWebhooks || busyWebhook || switchingWorkspace) {
      return;
    }

    if (revealedSecrets[webhook.id]) {
      setRevealedSecrets((prev) => {
        const next = { ...prev };
        delete next[webhook.id];
        return next;
      });
      return;
    }

    const targetWorkspaceId = workspaceId;
    setBusyWebhook({ id: webhook.id, action: "reveal" });
    setActionError(null);

    try {
      const res = await fetch(
        `/api/v1/webhooks/${encodeURIComponent(webhook.id)}/secret`,
        { cache: "no-store" },
      );
      if (unmountedRef.current) {
        return;
      }
      if (!res.ok) {
        const err = await readApiError(res, "Unable to reveal signing secret.");
        if (
          !unmountedRef.current &&
          targetWorkspaceId === activeWorkspaceIdRef.current
        ) {
          setActionError(err.message);
        }
        return;
      }

      const data = (await res.json()) as {
        webhookId: string;
        secret: string;
      };
      if (
        !unmountedRef.current &&
        targetWorkspaceId === activeWorkspaceIdRef.current
      ) {
        setRevealedSecrets((prev) => ({
          ...prev,
          [webhook.id]: data.secret,
        }));
      }
    } catch {
      if (
        !unmountedRef.current &&
        targetWorkspaceId === activeWorkspaceIdRef.current
      ) {
        setActionError("Network error while fetching signing secret.");
      }
    } finally {
      if (!unmountedRef.current) {
        setBusyWebhook(null);
      }
    }
  }

  async function handleRotateSecret(webhook: WebhookDto) {
    if (!canManageWebhooks || busyWebhook || switchingWorkspace) {
      return;
    }

    const targetWorkspaceId = workspaceId;
    setBusyWebhook({ id: webhook.id, action: "rotate" });
    setConfirmRotateId(null);
    setActionError(null);
    setStatusMessage(null);

    try {
      const res = await fetch(
        `/api/v1/webhooks/${encodeURIComponent(webhook.id)}/rotate-secret`,
        { method: "POST" },
      );
      if (unmountedRef.current) {
        return;
      }

      if (!res.ok) {
        const err = await readApiError(res, "Unable to rotate signing secret.");
        if (
          !unmountedRef.current &&
          targetWorkspaceId === activeWorkspaceIdRef.current
        ) {
          setActionError(err.message);
        }
        return;
      }

      const data = (await res.json()) as {
        webhook: WebhookDto;
        secret: string;
      };
      if (
        !unmountedRef.current &&
        targetWorkspaceId === activeWorkspaceIdRef.current
      ) {
        setRevealedSecrets((prev) => ({
          ...prev,
          [webhook.id]: data.secret,
        }));
        setStatusMessage(
          `Rotated HMAC signing secret for ${data.webhook.url}. Update your consumer with the new secret below.`,
        );
        onWebhookUpdated({ ...data.webhook, secret: null });
      }
    } catch {
      if (
        !unmountedRef.current &&
        targetWorkspaceId === activeWorkspaceIdRef.current
      ) {
        setActionError("Network error while rotating signing secret.");
      }
    } finally {
      if (!unmountedRef.current) {
        setBusyWebhook(null);
      }
    }
  }

  async function handleSendTestPing(webhook: WebhookDto) {
    if (!canManageWebhooks || busyWebhook || switchingWorkspace) {
      return;
    }

    const targetWorkspaceId = workspaceId;
    setBusyWebhook({ id: webhook.id, action: "test" });
    setActionError(null);
    setStatusMessage(null);

    try {
      const res = await fetch(
        `/api/v1/webhooks/${encodeURIComponent(webhook.id)}/test`,
        { method: "POST" },
      );
      if (unmountedRef.current) {
        return;
      }

      if (!res.ok) {
        const err = await readApiError(res, "Unable to send webhook test ping.");
        if (
          !unmountedRef.current &&
          targetWorkspaceId === activeWorkspaceIdRef.current
        ) {
          setActionError(err.message);
        }
        return;
      }

      const data = (await res.json()) as {
        delivery: WebhookDeliveryDto;
      };
      if (
        !unmountedRef.current &&
        targetWorkspaceId === activeWorkspaceIdRef.current
      ) {
        onDeliveryRecorded(data.delivery);
        setExpandedDeliveryId(data.delivery.id);
        setStatusMessage(
          data.delivery.success
            ? `Test ping delivered to ${webhook.url} (HTTP ${data.delivery.statusCode}).`
            : `Test ping signed and logged for ${webhook.url} (status ${data.delivery.statusCode || "unreachable"}). Inspect details below.`,
        );
      }
    } catch {
      if (
        !unmountedRef.current &&
        targetWorkspaceId === activeWorkspaceIdRef.current
      ) {
        setActionError("Network error while dispatching test ping.");
      }
    } finally {
      if (!unmountedRef.current) {
        setBusyWebhook(null);
      }
    }
  }

  async function handleManualRefreshLogs() {
    if (refreshingLogs || switchingWorkspace) {
      return;
    }
    setRefreshingLogs(true);
    try {
      await onRefreshDeliveries();
    } finally {
      if (!unmountedRef.current) {
        setRefreshingLogs(false);
      }
    }
  }

  const webhookUrlLookup = new Map(webhooks.map((hook) => [hook.id, hook.url]));
  const filteredDeliveries =
    filterWebhookId === "all"
      ? deliveries
      : deliveries.filter((entry) => entry.webhookId === filterWebhookId);

  return (
    <div className="space-y-6">
      {/* Sheet 1: Register Webhook Endpoint */}
      <section className="rounded-lg border border-line-hairline bg-paper-elevated p-5 sm:p-6">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="font-display text-lg font-bold text-ink-primary">
            Register webhook endpoint
          </h2>
          <Badge tone="neutral">
            {webhooks.length} configured in {workspaceName}
          </Badge>
        </div>
        <p className="mt-2 max-w-[65ch] text-sm text-ink-secondary">
          Receive signed JSON lifecycle notifications with{" "}
          <code className="bg-paper-subtle px-1.5 py-0.5 font-mono text-xs text-aizome">
            X-Lyra-Signature: t=&lt;ts&gt;,v1=&lt;hex&gt;
          </code>{" "}
          computed via HMAC-SHA256. Private, loopback, link-local, metadata, and
          non-HTTP(S) URLs are rejected for SSRF safety.
        </p>

        {formError ? (
          <div
            role="alert"
            className="mt-4 border-y border-status-danger/40 py-3 text-sm font-medium text-status-danger"
          >
            {formError}
          </div>
        ) : null}

        {statusMessage ? (
          <div
            role="status"
            className="mt-4 border-y border-status-success/40 py-3 text-sm font-medium text-status-success"
          >
            {statusMessage}
          </div>
        ) : null}

        <form onSubmit={handleCreateWebhook} className="mt-5 space-y-5">
          <div className="max-w-xl">
            <Input
              label="Endpoint URL"
              type="url"
              required
              disabled={!canManageWebhooks || creating || switchingWorkspace}
              value={url}
              onChange={(event) => setUrl(event.target.value)}
              placeholder="https://hooks.example.com/lyra"
              helperText="Must be a publicly routable HTTP or HTTPS endpoint without embedded credentials."
            />
          </div>

          <fieldset
            disabled={!canManageWebhooks || creating || switchingWorkspace}
            className="space-y-3"
          >
            <legend className="text-sm font-semibold text-ink-primary">
              Subscribed events
            </legend>
            <div className="grid grid-cols-1 gap-2 border-y border-line-hairline py-3 sm:grid-cols-2 lg:grid-cols-3">
              {WEBHOOK_EVENT_META.map((item) => {
                const checked = selectedEvents.includes(item.event);
                return (
                  <label
                    key={item.event}
                    className="flex min-h-11 cursor-pointer items-start gap-2.5 px-2 py-2 text-sm transition-colors duration-150 ease-editorial hover:bg-paper-subtle"
                  >
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={() => toggleEvent(item.event)}
                      className="mt-1 h-4 w-4 shrink-0 accent-vermilion focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-aizome"
                    />
                    <span className="min-w-0 space-y-0.5">
                      <span className="block font-mono text-xs font-semibold text-ink-primary">
                        {item.label}
                      </span>
                      <span className="block text-xs leading-snug text-ink-secondary">
                        {item.description}
                      </span>
                    </span>
                  </label>
                );
              })}
            </div>
          </fieldset>

          <div className="flex flex-wrap items-center gap-3">
            <Button
              type="submit"
              variant="primary"
              size="md"
              disabled={!canManageWebhooks || switchingWorkspace}
              loading={creating}
            >
              Add webhook endpoint
            </Button>
            {!canManageWebhooks ? (
              <span className="text-xs font-medium text-ink-secondary">
                Workspace admin or owner role is required to register, test, or
                rotate webhook endpoints.
              </span>
            ) : null}
          </div>
        </form>
      </section>

      {/* Sheet 2: Configured Endpoints Hairline List */}
      <section className="rounded-lg border border-line-hairline bg-paper-elevated p-5 sm:p-6">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="font-display text-lg font-bold text-ink-primary">
            Configured endpoints
          </h2>
          <span className="font-mono text-xs tabular-nums text-ink-secondary">
            {webhooks.filter((w) => w.active).length} active · {webhooks.length}{" "}
            total
          </span>
        </div>

        {actionError ? (
          <div
            role="alert"
            className="mt-4 border-y border-status-danger/40 py-3 text-sm font-medium text-status-danger"
          >
            {actionError}
          </div>
        ) : null}

        {loading ? (
          <p className="mt-4 py-6 text-sm text-ink-secondary">
            Loading webhooks for {workspaceName}...
          </p>
        ) : webhooks.length === 0 ? (
          <p className="mt-4 border-t border-line-hairline py-6 text-sm text-ink-secondary">
            No webhook endpoints registered in {workspaceName}. Add a public URL
            above to receive signed lifecycle events.
          </p>
        ) : (
          <ul className="mt-5 divide-y divide-line-hairline border-y border-line-hairline">
            {webhooks.map((hook) => {
              const revealed = revealedSecrets[hook.id] ?? null;
              const anyBusy = busyWebhook !== null;
              const isBusyAction = (action: WebhookBusyAction) =>
                busyWebhook?.id === hook.id && busyWebhook.action === action;
              const confirmingRotate = confirmRotateId === hook.id;

              return (
                <li key={hook.id} className="space-y-3 py-4">
                  <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                    <div className="min-w-0 space-y-1.5">
                      <div className="flex flex-wrap items-center gap-2">
                        <code className="min-w-0 break-all font-mono text-sm font-semibold text-ink-primary">
                          {hook.url}
                        </code>
                        {hook.active ? (
                          <Badge tone="success">Active</Badge>
                        ) : (
                          <Badge tone="neutral">Paused</Badge>
                        )}
                      </div>

                      <div className="flex flex-wrap gap-1.5">
                        {hook.events.map((ev) => (
                          <span
                            key={ev}
                            className="bg-paper-subtle px-2 py-0.5 font-mono text-xs text-ink-primary"
                          >
                            {ev}
                          </span>
                        ))}
                      </div>

                      <p className="font-mono text-xs tabular-nums text-ink-secondary">
                        Signing secret:{" "}
                        <span className="break-all text-ink-primary">
                          {revealed ?? hook.secretPreview}
                        </span>{" "}
                        · Updated {formatUtcTimestamp(hook.updatedAt)}
                      </p>
                    </div>

                    {canManageWebhooks ? (
                      <div className="flex shrink-0 flex-wrap items-center gap-2">
                        <Button
                          type="button"
                          variant="aizome"
                          size="sm"
                          disabled={anyBusy || switchingWorkspace}
                          loading={isBusyAction("test")}
                          onClick={() => void handleSendTestPing(hook)}
                        >
                          <Send
                            className="h-4 w-4 shrink-0"
                            aria-hidden="true"
                          />
                          <span>Send test ping</span>
                        </Button>

                        <Button
                          type="button"
                          variant="secondary"
                          size="sm"
                          disabled={anyBusy || switchingWorkspace}
                          loading={isBusyAction("toggle")}
                          onClick={() => void handleToggleActive(hook)}
                        >
                          {hook.active ? "Pause" : "Enable"}
                        </Button>

                        <Button
                          type="button"
                          variant="secondary"
                          size="sm"
                          disabled={anyBusy || switchingWorkspace}
                          loading={isBusyAction("reveal")}
                          onClick={() => void handleRevealOrHideSecret(hook)}
                        >
                          {revealed ? (
                            <EyeOff
                              className="h-4 w-4 shrink-0"
                              aria-hidden="true"
                            />
                          ) : (
                            <Eye
                              className="h-4 w-4 shrink-0"
                              aria-hidden="true"
                            />
                          )}
                          <span>{revealed ? "Hide secret" : "Reveal secret"}</span>
                        </Button>

                        {revealed ? (
                          <Button
                            type="button"
                            variant="secondary"
                            size="sm"
                            onClick={() =>
                              void copyText(`secret-${hook.id}`, revealed)
                            }
                          >
                            {copiedId === `secret-${hook.id}` ? (
                              <Check
                                className="h-4 w-4 shrink-0"
                                aria-hidden="true"
                              />
                            ) : (
                              <Copy
                                className="h-4 w-4 shrink-0"
                                aria-hidden="true"
                              />
                            )}
                            <span>
                              {copiedId === `secret-${hook.id}`
                                ? "Copied"
                                : "Copy secret"}
                            </span>
                          </Button>
                        ) : null}

                        {confirmingRotate ? (
                          <>
                            <Button
                              type="button"
                              variant="danger"
                              size="sm"
                              disabled={anyBusy || switchingWorkspace}
                              loading={isBusyAction("rotate")}
                              onClick={() => void handleRotateSecret(hook)}
                            >
                              Confirm rotate
                            </Button>
                            <Button
                              type="button"
                              variant="ghost"
                              size="sm"
                              onClick={() => setConfirmRotateId(null)}
                            >
                              Cancel
                            </Button>
                          </>
                        ) : (
                          <Button
                            type="button"
                            variant="secondary"
                            size="sm"
                            disabled={anyBusy || switchingWorkspace}
                            loading={isBusyAction("rotate")}
                            onClick={() => setConfirmRotateId(hook.id)}
                          >
                            <RotateCcw
                              className="h-4 w-4 shrink-0"
                              aria-hidden="true"
                            />
                            <span>Rotate secret</span>
                          </Button>
                        )}

                        <Button
                          type="button"
                          variant="danger"
                          size="sm"
                          disabled={anyBusy || switchingWorkspace}
                          onClick={(event) => {
                            deleteReturnFocusRef.current = event.currentTarget;
                            setWebhookToDelete(hook);
                          }}
                        >
                          <Trash2
                            className="h-4 w-4 shrink-0"
                            aria-hidden="true"
                          />
                          <span>Delete</span>
                        </Button>
                      </div>
                    ) : null}
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </section>

      {/* Sheet 3 (Sibling section on bg-paper-ground — ZERO nested cards): Delivery Logs */}
      <section className="rounded-lg border border-line-hairline bg-paper-elevated p-5 sm:p-6">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="min-w-0">
            <h2 className="font-display text-lg font-bold text-ink-primary">
              Persisted delivery logs
            </h2>
            <p className="mt-1 text-sm text-ink-secondary">
              Every outbound event and test ping is recorded with its exact{" "}
              <code className="bg-paper-subtle px-1 py-0.5 font-mono text-xs text-aizome">
                X-Lyra-Signature
              </code>{" "}
              header and HTTP outcome.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <label htmlFor="webhook-delivery-filter" className="sr-only">
              Filter deliveries by endpoint
            </label>
            <select
              id="webhook-delivery-filter"
              value={filterWebhookId}
              onChange={(event) => setFilterWebhookId(event.target.value)}
              className={`${DASHBOARD_CONTROL_CLASSES} max-w-[16rem]`}
            >
              <option value="all">All endpoints ({deliveries.length})</option>
              {webhooks.map((hook) => (
                <option key={hook.id} value={hook.id}>
                  {hook.url}
                </option>
              ))}
            </select>

            <Button
              type="button"
              variant="secondary"
              size="sm"
              loading={refreshingLogs}
              disabled={switchingWorkspace}
              onClick={() => void handleManualRefreshLogs()}
            >
              <RefreshCw className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>Refresh logs</span>
            </Button>
          </div>
        </div>

        {loading ? (
          <p className="mt-4 py-6 text-sm text-ink-secondary">
            Loading persisted delivery logs...
          </p>
        ) : filteredDeliveries.length === 0 ? (
          <p className="mt-4 border-t border-line-hairline py-6 text-sm text-ink-secondary">
            No deliveries recorded yet. Send a test ping or publish a showcase
            to inspect signed payloads here.
          </p>
        ) : (
          <div className="mt-4 max-w-full overflow-x-auto border-t border-line-hairline">
            <table className="w-full min-w-[680px] border-collapse text-left text-sm">
              <thead>
                <tr className="border-b border-line-hairline bg-paper-subtle">
                  <th
                    scope="col"
                    className="px-3 py-3 text-xs font-semibold text-ink-secondary"
                  >
                    Timestamp (UTC)
                  </th>
                  <th
                    scope="col"
                    className="px-3 py-3 text-xs font-semibold text-ink-secondary"
                  >
                    Event &amp; target
                  </th>
                  <th
                    scope="col"
                    className="px-3 py-3 text-xs font-semibold text-ink-secondary"
                  >
                    Outcome
                  </th>
                  <th
                    scope="col"
                    className="px-3 py-3 text-xs font-semibold text-ink-secondary"
                  >
                    X-Lyra-Signature
                  </th>
                  <th
                    scope="col"
                    className="px-3 py-3 text-xs font-semibold text-ink-secondary"
                  >
                    Response
                  </th>
                  <th
                    scope="col"
                    className="px-3 py-3 text-right text-xs font-semibold text-ink-secondary"
                  >
                    Inspect
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line-hairline">
                {filteredDeliveries.map((delivery) => {
                  const isExpanded = expandedDeliveryId === delivery.id;
                  const targetUrl =
                    delivery.webhookUrl ??
                    webhookUrlLookup.get(delivery.webhookId) ??
                    delivery.webhookId;

                  return (
                    <tr key={delivery.id} className="align-top">
                      <td className="px-3 py-3 font-mono text-xs tabular-nums text-ink-secondary">
                        {formatUtcTimestamp(delivery.createdAt)}
                      </td>
                      <td className="px-3 py-3">
                        <span className="block font-mono text-xs font-semibold text-ink-primary">
                          {delivery.eventType}
                        </span>
                        <span className="mt-0.5 block max-w-[14rem] break-all font-mono text-xs text-ink-secondary">
                          {targetUrl}
                        </span>
                      </td>
                      <td className="px-3 py-3">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <Badge
                            tone={delivery.success ? "success" : "danger"}
                          >
                            {delivery.statusCode > 0
                              ? `HTTP ${delivery.statusCode}`
                              : "Logged"}
                          </Badge>
                          <span className="font-mono text-xs tabular-nums text-ink-secondary">
                            #{delivery.attempt}
                          </span>
                        </div>
                      </td>
                      <td className="px-3 py-3">
                        <div className="flex items-start gap-2">
                          <code className="max-w-[12rem] break-all font-mono text-xs text-ink-primary">
                            {delivery.signature.slice(0, 34)}...
                          </code>
                          <button
                            type="button"
                            onClick={() =>
                              void copyText(
                                `sig-${delivery.id}`,
                                delivery.signature,
                              )
                            }
                            aria-label={`Copy signature for delivery ${delivery.id}`}
                            className="inline-flex min-h-10 min-w-10 shrink-0 items-center justify-center rounded-md border border-line-hairline bg-paper-elevated text-ink-primary transition-colors duration-150 ease-editorial hover:bg-paper-subtle focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-aizome"
                          >
                            {copiedId === `sig-${delivery.id}` ? (
                              <Check className="h-4 w-4" aria-hidden="true" />
                            ) : (
                              <Copy className="h-4 w-4" aria-hidden="true" />
                            )}
                          </button>
                        </div>
                      </td>
                      <td className="px-3 py-3">
                        <p className="max-w-[14rem] break-words [overflow-wrap:anywhere] text-xs text-ink-secondary">
                          {delivery.responseBody
                            ? truncateResponseBody(delivery.responseBody, 90)
                            : "Empty response body"}
                        </p>
                      </td>
                      <td className="px-3 py-3 text-right">
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          aria-expanded={isExpanded}
                          onClick={() =>
                            setExpandedDeliveryId((prev) =>
                              prev === delivery.id ? null : delivery.id,
                            )
                          }
                        >
                          {isExpanded ? (
                            <ChevronUp
                              className="h-4 w-4 shrink-0"
                              aria-hidden="true"
                            />
                          ) : (
                            <ChevronDown
                              className="h-4 w-4 shrink-0"
                              aria-hidden="true"
                            />
                          )}
                          <span>{isExpanded ? "Hide" : "Details"}</span>
                        </Button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}

        {/* Selected delivery full inspector (flat top-border drawer inside Delivery Logs sheet) */}
        {expandedDeliveryId ? (
          (() => {
            const activeDelivery = filteredDeliveries.find(
              (item) => item.id === expandedDeliveryId,
            );
            if (!activeDelivery) {
              return null;
            }
            let formattedPayload = activeDelivery.payloadJson;
            try {
              formattedPayload = JSON.stringify(
                JSON.parse(activeDelivery.payloadJson),
                null,
                2,
              );
            } catch {
              // Keep raw string if already non-JSON
            }
            return (
              <div className="mt-5 space-y-4 border-t border-line-hairline pt-5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3 className="font-display text-base font-semibold text-ink-primary">
                    Delivery inspector:{" "}
                    <code className="font-mono text-xs text-aizome">
                      {activeDelivery.id}
                    </code>
                  </h3>
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    onClick={() => setExpandedDeliveryId(null)}
                  >
                    Close inspector
                  </Button>
                </div>

                <div className="space-y-1.5">
                  <p className="text-xs font-semibold text-ink-secondary">
                    X-Lyra-Signature header
                  </p>
                  <pre className="max-w-full overflow-x-auto bg-stage-ground p-3 font-mono text-xs text-stage-ink">
                    <code className="break-all">
                      {activeDelivery.signature}
                    </code>
                  </pre>
                </div>

                <div className="space-y-1.5">
                  <p className="text-xs font-semibold text-ink-secondary">
                    Signed JSON payload (raw body used in HMAC-SHA256)
                  </p>
                  <pre className="max-w-full overflow-x-auto bg-stage-ground p-4 font-mono text-xs leading-relaxed text-stage-ink">
                    <code>{formattedPayload}</code>
                  </pre>
                </div>

                <div className="space-y-1.5">
                  <p className="text-xs font-semibold text-ink-secondary">
                    Response or diagnostic output
                  </p>
                  <pre className="max-w-full overflow-x-auto whitespace-pre-wrap break-words bg-paper-subtle p-3 font-mono text-xs text-ink-primary">
                    <code>
                      {activeDelivery.responseBody || "(No response body)"}
                    </code>
                  </pre>
                </div>
              </div>
            );
          })()
        ) : null}
      </section>

      <DeleteWebhookModal
        webhook={webhookToDelete}
        returnFocusRef={deleteReturnFocusRef}
        onClose={() => setWebhookToDelete(null)}
        onDeleted={(deletedId, targetWorkspaceId) => {
          if (targetWorkspaceId !== activeWorkspaceIdRef.current) {
            return;
          }
          setWebhookToDelete(null);
          setRevealedSecrets((prev) => {
            const next = { ...prev };
            delete next[deletedId];
            return next;
          });
          if (filterWebhookId === deletedId) {
            setFilterWebhookId("all");
          }
          setStatusMessage("Deleted webhook endpoint and its delivery logs.");
          onWebhookDeleted(deletedId, targetWorkspaceId);
        }}
      />
    </div>
  );
}
