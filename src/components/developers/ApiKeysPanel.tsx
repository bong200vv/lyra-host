"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import { Check, Copy, KeyRound, Trash2, X } from "lucide-react";
import {
  formatUtcTimestamp,
  readApiError,
} from "@/components/dashboard/types";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { RevokeApiKeyModal } from "./RevokeApiKeyModal";
import {
  API_KEY_SCOPE_META,
  type ApiKeyDto,
  type ExtendedApiKeyScope,
} from "./types";

export interface NewlyCreatedKeyBanner {
  id: string;
  name: string;
  rawKey: string;
  scopes: ExtendedApiKeyScope[];
}

export interface ApiKeysPanelProps {
  workspaceId: string;
  workspaceName: string;
  canManageKeys: boolean;
  keys: ApiKeyDto[];
  loading: boolean;
  switchingWorkspace: boolean;
  newlyCreatedKey: NewlyCreatedKeyBanner | null;
  onKeyCreated: (apiKey: ApiKeyDto, rawKey: string) => void;
  onDismissCreatedKey: () => void;
  onKeyRevoked: (updatedKey: ApiKeyDto) => void;
}

const DEFAULT_SELECTED_SCOPES: readonly ExtendedApiKeyScope[] = [
  "projects:read",
  "projects:write",
  "publish:write",
  "analytics:read",
];

export function ApiKeysPanel({
  workspaceId,
  workspaceName,
  canManageKeys,
  keys,
  loading,
  switchingWorkspace,
  newlyCreatedKey,
  onKeyCreated,
  onDismissCreatedKey,
  onKeyRevoked,
}: ApiKeysPanelProps) {
  const activeWorkspaceIdRef = useRef(workspaceId);
  const revokeReturnFocusRef = useRef<HTMLElement | null>(null);
  const unmountedRef = useRef(false);

  const [name, setName] = useState("");
  const [selectedScopes, setSelectedScopes] = useState<ExtendedApiKeyScope[]>([
    ...DEFAULT_SELECTED_SCOPES,
  ]);
  const [creating, setCreating] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [copiedNewKey, setCopiedNewKey] = useState(false);
  const [keyToRevoke, setKeyToRevoke] = useState<ApiKeyDto | null>(null);

  useEffect(() => {
    unmountedRef.current = false;
    return () => {
      unmountedRef.current = true;
    };
  }, []);

  useEffect(() => {
    activeWorkspaceIdRef.current = workspaceId;
    setFormError(null);
    setStatusMessage(null);
    setCopiedNewKey(false);
    setKeyToRevoke(null);
  }, [workspaceId]);

  function toggleScope(scope: ExtendedApiKeyScope) {
    setSelectedScopes((prev) => {
      if (prev.includes(scope)) {
        return prev.filter((item) => item !== scope);
      }
      return [...prev, scope];
    });
  }

  async function handleCopyPlaintextKey() {
    if (!newlyCreatedKey) {
      return;
    }
    try {
      await navigator.clipboard.writeText(newlyCreatedKey.rawKey);
      if (!unmountedRef.current) {
        setCopiedNewKey(true);
        setTimeout(() => {
          if (!unmountedRef.current) {
            setCopiedNewKey(false);
          }
        }, 2500);
      }
    } catch {
      if (!unmountedRef.current) {
        setFormError(
          "Clipboard access failed. Select and copy the key manually from the banner above.",
        );
      }
    }
  }

  async function handleCreateKey(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!canManageKeys || creating || switchingWorkspace) {
      return;
    }

    const trimmedName = name.trim();
    if (!trimmedName) {
      setFormError("Enter a descriptive name for this API key.");
      return;
    }
    if (selectedScopes.length === 0) {
      setFormError("Select at least one permission scope.");
      return;
    }

    const targetWorkspaceId = workspaceId;
    setCreating(true);
    setFormError(null);
    setStatusMessage(null);
    setCopiedNewKey(false);

    try {
      const res = await fetch("/api/v1/keys", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          workspaceId: targetWorkspaceId,
          name: trimmedName,
          scopes: selectedScopes,
        }),
      });
      if (unmountedRef.current) {
        return;
      }

      if (!res.ok) {
        const err = await readApiError(res, "Unable to create API key.");
        if (
          !unmountedRef.current &&
          targetWorkspaceId === activeWorkspaceIdRef.current
        ) {
          setFormError(err.message);
        }
        return;
      }

      const data = (await res.json()) as { apiKey: ApiKeyDto; key: string };
      if (
        unmountedRef.current ||
        targetWorkspaceId !== activeWorkspaceIdRef.current
      ) {
        return;
      }

      setName("");
      setStatusMessage(`Created API key "${data.apiKey.name}".`);
      onKeyCreated(data.apiKey, data.key);
    } catch {
      if (
        !unmountedRef.current &&
        targetWorkspaceId === activeWorkspaceIdRef.current
      ) {
        setFormError("Network error while creating API key.");
      }
    } finally {
      if (!unmountedRef.current) {
        setCreating(false);
      }
    }
  }

  const activeCount = keys.filter((item) => item.active).length;

  return (
    <div className="space-y-6">
      {/* Top-level one-time plaintext key reveal alert directly on bg-paper-ground */}
      {newlyCreatedKey ? (
        <div
          role="status"
          aria-live="polite"
          className="rounded-lg border border-status-warning bg-status-warning-soft p-5 text-status-warning"
        >
          <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
            <div className="min-w-0 space-y-1.5">
              <div className="flex flex-wrap items-center gap-2">
                <KeyRound className="h-4 w-4 shrink-0" aria-hidden="true" />
                <h2 className="font-display text-base font-bold text-status-warning">
                  Copy your new API key now
                </h2>
              </div>
              <p className="max-w-[65ch] text-sm text-status-warning">
                Key{" "}
                <strong className="font-semibold">
                  {newlyCreatedKey.name}
                </strong>{" "}
                is hashed with SHA-256 on the server and will not be shown again
                after you dismiss this banner or switch workspaces.
              </p>
            </div>

            <div className="flex shrink-0 flex-wrap items-center gap-2">
              <Button
                type="button"
                variant="secondary"
                size="sm"
                onClick={() => void handleCopyPlaintextKey()}
              >
                {copiedNewKey ? (
                  <Check className="h-4 w-4 shrink-0" aria-hidden="true" />
                ) : (
                  <Copy className="h-4 w-4 shrink-0" aria-hidden="true" />
                )}
                <span>{copiedNewKey ? "Copied" : "Copy key"}</span>
              </Button>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={onDismissCreatedKey}
              >
                <X className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span>Dismiss</span>
              </Button>
            </div>
          </div>

          <div className="mt-3 overflow-x-auto bg-stage-ground px-4 py-3 font-mono text-sm text-stage-ink">
            <code className="break-all select-all">
              {newlyCreatedKey.rawKey}
            </code>
          </div>
        </div>
      ) : null}

      {/* Sheet 1: Create Scoped API Key */}
      <section className="rounded-lg border border-line-hairline bg-paper-elevated p-5 sm:p-6">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="font-display text-lg font-bold text-ink-primary">
            Create scoped API key
          </h2>
          <Badge tone="neutral">
            {activeCount} active in {workspaceName}
          </Badge>
        </div>
        <p className="mt-2 max-w-[65ch] text-sm text-ink-secondary">
          Mint a Bearer token prefixed with{" "}
          <code className="bg-paper-subtle px-1.5 py-0.5 font-mono text-xs text-aizome">
            lyra_live_
          </code>{" "}
          for REST API v1 and HTTP MCP automation. Only the SHA-256 digest is
          persisted in SQLite.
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

        <form onSubmit={handleCreateKey} className="mt-5 space-y-5">
          <div className="max-w-md">
            <Input
              label="Key name"
              required
              minLength={1}
              maxLength={80}
              disabled={!canManageKeys || creating || switchingWorkspace}
              value={name}
              onChange={(event) => setName(event.target.value)}
              placeholder="Example: GitHub Release Pipeline"
              helperText="Identify the CI workflow, integration, or AI agent using this credential."
            />
          </div>

          <fieldset
            disabled={!canManageKeys || creating || switchingWorkspace}
            className="space-y-3"
          >
            <legend className="text-sm font-semibold text-ink-primary">
              Permission scopes
            </legend>
            <div className="grid grid-cols-1 gap-2 border-y border-line-hairline py-3 sm:grid-cols-2 lg:grid-cols-3">
              {API_KEY_SCOPE_META.map((item) => {
                const checked = selectedScopes.includes(item.scope);
                return (
                  <label
                    key={item.scope}
                    className="flex min-h-11 cursor-pointer items-start gap-2.5 px-2 py-2 text-sm transition-colors duration-150 ease-editorial hover:bg-paper-subtle"
                  >
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={() => toggleScope(item.scope)}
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
              disabled={!canManageKeys || switchingWorkspace}
              loading={creating}
            >
              Create API key
            </Button>
            {!canManageKeys ? (
              <span className="text-xs font-medium text-ink-secondary">
                Workspace admin or owner role is required to mint or revoke API
                keys.
              </span>
            ) : null}
          </div>
        </form>
      </section>

      {/* Sheet 2: Active & Revoked API Keys Table */}
      <section className="rounded-lg border border-line-hairline bg-paper-elevated p-5 sm:p-6">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="font-display text-lg font-bold text-ink-primary">
            Workspace API keys
          </h2>
          <span className="font-mono text-xs tabular-nums text-ink-secondary">
            {keys.length} {keys.length === 1 ? "key" : "keys"} total
          </span>
        </div>

        {loading ? (
          <p className="mt-4 py-6 text-sm text-ink-secondary">
            Loading API keys for {workspaceName}...
          </p>
        ) : keys.length === 0 ? (
          <p className="mt-4 border-t border-line-hairline py-6 text-sm text-ink-secondary">
            No API keys exist in {workspaceName} yet. Create a scoped key above
            to authenticate REST API v1 requests or connect an MCP agent.
          </p>
        ) : (
          <div className="mt-4 max-w-full overflow-x-auto border-t border-line-hairline">
            <table className="w-full min-w-[600px] border-collapse text-left text-sm">
              <thead>
                <tr className="border-b border-line-hairline bg-paper-subtle">
                  <th
                    scope="col"
                    className="px-3 py-3 text-xs font-semibold text-ink-secondary"
                  >
                    Name &amp; prefix
                  </th>
                  <th
                    scope="col"
                    className="px-3 py-3 text-xs font-semibold text-ink-secondary"
                  >
                    Scopes
                  </th>
                  <th
                    scope="col"
                    className="px-3 py-3 text-xs font-semibold text-ink-secondary"
                  >
                    Status
                  </th>
                  <th
                    scope="col"
                    className="px-3 py-3 text-xs font-semibold text-ink-secondary"
                  >
                    Last used (UTC)
                  </th>
                  <th
                    scope="col"
                    className="px-3 py-3 text-right text-xs font-semibold text-ink-secondary"
                  >
                    Action
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line-hairline">
                {keys.map((apiKey) => (
                  <tr key={apiKey.id}>
                    <td className="px-3 py-3.5 align-top">
                      <div className="min-w-0 space-y-1">
                        <p className="break-words [overflow-wrap:anywhere] font-semibold text-ink-primary">
                          {apiKey.name}
                        </p>
                        <code className="block break-all font-mono text-xs text-ink-secondary">
                          {apiKey.keyPrefix}...
                        </code>
                        <span className="block font-mono text-xs tabular-nums text-ink-secondary">
                          Created {formatUtcTimestamp(apiKey.createdAt)}
                        </span>
                      </div>
                    </td>
                    <td className="px-3 py-3.5 align-top">
                      <div className="flex flex-wrap gap-1.5">
                        {apiKey.scopes.map((scope) => (
                          <span
                            key={scope}
                            className="bg-paper-subtle px-2 py-0.5 font-mono text-xs text-ink-primary"
                          >
                            {scope}
                          </span>
                        ))}
                      </div>
                    </td>
                    <td className="px-3 py-3.5 align-top">
                      {apiKey.active ? (
                        <Badge tone="success">Active</Badge>
                      ) : (
                        <Badge tone="danger">Revoked</Badge>
                      )}
                    </td>
                    <td className="px-3 py-3.5 align-top font-mono text-xs tabular-nums text-ink-secondary">
                      {apiKey.lastUsedAt
                        ? formatUtcTimestamp(apiKey.lastUsedAt)
                        : "Never used"}
                    </td>
                    <td className="px-3 py-3.5 text-right align-top">
                      {apiKey.active && canManageKeys ? (
                        <Button
                          type="button"
                          variant="danger"
                          size="sm"
                          disabled={switchingWorkspace}
                          onClick={(event) => {
                            revokeReturnFocusRef.current = event.currentTarget;
                            setKeyToRevoke(apiKey);
                          }}
                        >
                          <Trash2
                            className="h-4 w-4 shrink-0"
                            aria-hidden="true"
                          />
                          <span>Revoke</span>
                        </Button>
                      ) : (
                        <span className="text-xs text-ink-secondary">
                          {apiKey.active ? "Read-only" : "Revoked"}
                        </span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <RevokeApiKeyModal
        apiKey={keyToRevoke}
        returnFocusRef={revokeReturnFocusRef}
        onClose={() => setKeyToRevoke(null)}
        onRevoked={(updatedKey) => {
          if (updatedKey.workspaceId !== activeWorkspaceIdRef.current) {
            return;
          }
          setKeyToRevoke(null);
          setStatusMessage(`Revoked API key "${updatedKey.name}".`);
          onKeyRevoked(updatedKey);
        }}
      />
    </div>
  );
}
