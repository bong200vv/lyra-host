"use client";

import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import Link from "next/link";
import { Check, Copy, Globe, RefreshCw, Trash2 } from "lucide-react";
import { Badge, type BadgeTone } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import type { CustomDomainDto } from "@/lib/domains/verifier";
import type { CustomDomainStatus, WorkspaceRole } from "@/lib/types";
import {
  canAdminWorkspace,
  canEditWorkspace,
  formatUtcTimestamp,
  readApiError,
  type DomainsResponseDto,
} from "./types";

export interface ProjectDomainsPanelProps {
  projectId: string;
  workspaceId: string;
  role: WorkspaceRole;
}

const DOMAIN_STATUS_TONE: Readonly<Record<CustomDomainStatus, BadgeTone>> = {
  verified: "success",
  pending: "warning",
  error: "danger",
};

export function ProjectDomainsPanel({
  projectId,
  workspaceId,
  role,
}: ProjectDomainsPanelProps) {
  const abortRef = useRef<AbortController | null>(null);
  const unmountedRef = useRef(false);
  const projectIdRef = useRef(projectId);
  projectIdRef.current = projectId;
  const copyTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const [data, setData] = useState<DomainsResponseDto | null>(null);
  const [loading, setLoading] = useState(true);
  const [hostname, setHostname] = useState("");
  const [adding, setAdding] = useState(false);
  const [verifyingId, setVerifyingId] = useState<string | null>(null);
  const [confirmRemoveId, setConfirmRemoveId] = useState<string | null>(null);
  const [removingId, setRemovingId] = useState<string | null>(null);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const canEdit = canEditWorkspace(role);
  const canAdmin = canAdminWorkspace(role);
  const mutating = adding || verifyingId !== null || removingId !== null;

  useEffect(() => {
    unmountedRef.current = false;
    return () => {
      unmountedRef.current = true;
      abortRef.current?.abort();
      abortRef.current = null;
      if (copyTimerRef.current !== null) {
        clearTimeout(copyTimerRef.current);
        copyTimerRef.current = null;
      }
    };
  }, []);

  const loadDomains = useCallback(async () => {
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;

    setLoading(true);
    setErrorMessage(null);
    try {
      const res = await fetch(
        `/api/domains?projectId=${encodeURIComponent(projectId)}`,
        { signal: controller.signal, cache: "no-store" },
      );
      if (controller.signal.aborted) {
        return;
      }
      if (!res.ok) {
        const err = await readApiError(res, "Unable to load custom domains.");
        if (controller.signal.aborted) {
          return;
        }
        setErrorMessage(err.message);
        return;
      }
      const payload = (await res.json()) as DomainsResponseDto;
      if (controller.signal.aborted) {
        return;
      }
      setData(payload);
    } catch (err) {
      if (
        !controller.signal.aborted &&
        (err as { name?: string })?.name !== "AbortError"
      ) {
        setErrorMessage("Network error while loading custom domains.");
      }
    } finally {
      if (abortRef.current === controller) {
        abortRef.current = null;
      }
      if (!controller.signal.aborted) {
        setLoading(false);
      }
    }
  }, [projectId]);

  useEffect(() => {
    void loadDomains();
    return () => {
      abortRef.current?.abort();
      abortRef.current = null;
    };
  }, [loadDomains]);

  async function handleAddDomain(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!canEdit || mutating || !hostname.trim()) {
      return;
    }

    const targetProjectId = projectId;
    setAdding(true);
    setErrorMessage(null);
    setStatusMessage(null);

    try {
      const res = await fetch("/api/domains", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          projectId: targetProjectId,
          hostname: hostname.trim().toLowerCase(),
        }),
      });
      if (unmountedRef.current || targetProjectId !== projectIdRef.current) {
        return;
      }

      if (!res.ok) {
        const err = await readApiError(res, "Unable to attach custom domain.");
        if (unmountedRef.current || targetProjectId !== projectIdRef.current) {
          return;
        }
        setErrorMessage(err.message);
        return;
      }

      setHostname("");
      setStatusMessage(
        "Custom domain attached. Configure the CNAME and TXT records below, then click Verify DNS.",
      );
      await loadDomains();
    } catch {
      if (!unmountedRef.current && targetProjectId === projectIdRef.current) {
        setErrorMessage("Network error while attaching custom domain.");
      }
    } finally {
      if (!unmountedRef.current) {
        setAdding(false);
      }
    }
  }

  async function handleVerify(domain: CustomDomainDto) {
    if (!canEdit || mutating) {
      return;
    }

    const targetProjectId = projectId;
    setVerifyingId(domain.id);
    setErrorMessage(null);
    setStatusMessage(null);

    try {
      const res = await fetch(
        `/api/domains/${encodeURIComponent(domain.id)}/verify`,
        {
          method: "POST",
        },
      );
      if (unmountedRef.current || targetProjectId !== projectIdRef.current) {
        return;
      }

      if (!res.ok) {
        const err = await readApiError(
          res,
          "Unable to verify DNS records right now.",
        );
        if (unmountedRef.current || targetProjectId !== projectIdRef.current) {
          return;
        }
        setErrorMessage(err.message);
        return;
      }

      const payload = (await res.json()) as {
        domain: CustomDomainDto;
      };
      if (unmountedRef.current || targetProjectId !== projectIdRef.current) {
        return;
      }
      setStatusMessage(
        payload.domain.status === "verified"
          ? `${domain.hostname} verified and TLS marked active.`
          : `DNS checked for ${domain.hostname}. Review diagnostics below.`,
      );
      await loadDomains();
    } catch {
      if (!unmountedRef.current && targetProjectId === projectIdRef.current) {
        setErrorMessage("Network error while running DNS verification.");
      }
    } finally {
      if (!unmountedRef.current) {
        setVerifyingId(null);
      }
    }
  }

  async function handleRemove(domain: CustomDomainDto) {
    if (!canAdmin || mutating) {
      return;
    }

    const targetProjectId = projectId;
    setRemovingId(domain.id);
    setErrorMessage(null);
    setStatusMessage(null);

    try {
      const res = await fetch(`/api/domains/${encodeURIComponent(domain.id)}`, {
        method: "DELETE",
      });
      if (unmountedRef.current || targetProjectId !== projectIdRef.current) {
        return;
      }

      if (!res.ok) {
        const err = await readApiError(res, "Unable to remove custom domain.");
        if (unmountedRef.current || targetProjectId !== projectIdRef.current) {
          return;
        }
        setErrorMessage(err.message);
        return;
      }

      setConfirmRemoveId(null);
      setStatusMessage(`Removed custom domain ${domain.hostname}.`);
      await loadDomains();
    } catch {
      if (!unmountedRef.current && targetProjectId === projectIdRef.current) {
        setErrorMessage("Network error while removing custom domain.");
      }
    } finally {
      if (!unmountedRef.current) {
        setRemovingId(null);
      }
    }
  }

  async function handleCopyValue(key: string, value: string) {
    try {
      await navigator.clipboard.writeText(value);
      if (unmountedRef.current) {
        return;
      }
      setCopiedKey(key);
      if (copyTimerRef.current !== null) {
        clearTimeout(copyTimerRef.current);
      }
      copyTimerRef.current = setTimeout(() => {
        copyTimerRef.current = null;
        if (!unmountedRef.current) {
          setCopiedKey((current) => (current === key ? null : current));
        }
      }, 2000);
    } catch {
      // Ignore clipboard failures in headless environments
    }
  }

  if (loading && !data) {
    return (
      <p role="status" className="text-sm text-ink-secondary">
        Loading custom domain records...
      </p>
    );
  }

  const enabled = data?.customDomainsEnabled ?? false;

  return (
    <div className="divide-y divide-line-hairline">
      {statusMessage ? (
        <div
          role="status"
          className="mb-4 border-y border-status-success/40 py-3 text-sm font-medium text-status-success"
        >
          {statusMessage}
        </div>
      ) : null}

      {errorMessage ? (
        <div
          role="alert"
          className="mb-4 border-y border-status-danger/40 py-3 text-sm font-medium text-status-danger"
        >
          {errorMessage}
        </div>
      ) : null}

      {/* Plan Gate & Connect Form */}
      <section className="pb-6">
        <h3 className="font-display text-base font-semibold text-ink-primary">
          Connect a custom domain
        </h3>

        {!enabled ? (
          <div className="mt-3 border-y border-status-warning/40 py-3 text-sm font-medium text-status-warning">
            <p>
              Custom domains require the Creator plan ($12/mo) or higher. Your
              workspace is currently on Free.
            </p>
            <p className="mt-2">
              <Link
                href={`/settings?tab=billing&workspace=${encodeURIComponent(workspaceId)}`}
                className="font-semibold text-status-warning underline underline-offset-4"
              >
                Upgrade to Creator
              </Link>
            </p>
          </div>
        ) : null}

        <form onSubmit={handleAddDomain} className="mt-4 space-y-3">
          <Input
            label="Domain hostname"
            placeholder="showcase.studio.example"
            disabled={!canEdit || !enabled || mutating}
            value={hostname}
            onChange={(event) => setHostname(event.target.value)}
            className="font-mono"
            helperText="Enter a subdomain or apex host without https://."
          />
          <Button
            type="submit"
            variant="primary"
            size="sm"
            loading={adding}
            disabled={!canEdit || !enabled || mutating || !hostname.trim()}
          >
            <Globe className="h-4 w-4 shrink-0" aria-hidden="true" />
            Attach domain
          </Button>
        </form>
      </section>

      {/* Connected Domains & DNS Records */}
      <section className="pt-6">
        <h3 className="font-display text-base font-semibold text-ink-primary">
          Attached domains ({data?.domains.length ?? 0})
        </h3>

        {!data || data.domains.length === 0 ? (
          <p className="mt-3 text-sm text-ink-secondary">
            No custom domains attached to this showcase yet.
          </p>
        ) : (
          <div className="mt-4 divide-y divide-line-hairline">
            {data.domains.map((domain) => {
              const richDiag =
                domain.diagnostics && "summary" in domain.diagnostics
                  ? domain.diagnostics
                  : null;
              return (
                <div key={domain.id} className="space-y-4 py-5 first:pt-0">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="min-w-0 space-y-1">
                      <p className="min-w-0 break-all font-mono text-sm font-semibold text-ink-primary">
                        {domain.hostname}
                      </p>
                      <div className="flex flex-wrap items-center gap-2">
                        <Badge tone={DOMAIN_STATUS_TONE[domain.status]}>
                          {domain.status}
                        </Badge>
                        <Badge
                          tone={
                            domain.sslStatus === "active"
                              ? "success"
                              : "neutral"
                          }
                        >
                          TLS {domain.sslStatus}
                        </Badge>
                        <span className="font-mono text-xs tabular-nums text-ink-secondary">
                          Checked: {formatUtcTimestamp(domain.lastCheckedAt)}
                        </span>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      {canEdit ? (
                        <Button
                          variant="secondary"
                          size="sm"
                          disabled={!enabled || mutating}
                          loading={verifyingId === domain.id}
                          onClick={() => handleVerify(domain)}
                        >
                          <RefreshCw
                            className="h-3.5 w-3.5 shrink-0"
                            aria-hidden="true"
                          />
                          Verify DNS
                        </Button>
                      ) : null}

                      {canAdmin ? (
                        confirmRemoveId === domain.id ? (
                          <div className="flex items-center gap-1.5">
                            <Button
                              variant="danger"
                              size="sm"
                              disabled={mutating}
                              loading={removingId === domain.id}
                              onClick={() => handleRemove(domain)}
                            >
                              Confirm remove
                            </Button>
                            <Button
                              variant="secondary"
                              size="sm"
                              disabled={mutating}
                              onClick={() => setConfirmRemoveId(null)}
                            >
                              Cancel
                            </Button>
                          </div>
                        ) : (
                          <Button
                            variant="ghost"
                            size="sm"
                            disabled={mutating}
                            onClick={() => setConfirmRemoveId(domain.id)}
                          >
                            <Trash2
                              className="h-3.5 w-3.5 shrink-0"
                              aria-hidden="true"
                            />
                            Remove
                          </Button>
                        )
                      ) : null}
                    </div>
                  </div>

                  {/* DNS Record Table */}
                  <div className="max-w-full overflow-x-auto">
                    <table className="w-full min-w-[460px] border-collapse text-left text-xs">
                      <thead>
                        <tr className="border-b border-line-hairline bg-paper-subtle">
                          <th
                            scope="col"
                            className="px-3 py-2 font-semibold text-ink-primary"
                          >
                            Type
                          </th>
                          <th
                            scope="col"
                            className="px-3 py-2 font-semibold text-ink-primary"
                          >
                            Host
                          </th>
                          <th
                            scope="col"
                            className="px-3 py-2 font-semibold text-ink-primary"
                          >
                            Value
                          </th>
                          <th
                            scope="col"
                            className="px-3 py-2 font-semibold text-ink-primary"
                          >
                            Copy
                          </th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-line-hairline">
                        {domain.dnsInstructions.records.map((rec) => {
                          const key = `${domain.id}-${rec.type}`;
                          const copied = copiedKey === key;
                          return (
                            <tr key={key}>
                              <td className="px-3 py-2 font-mono font-semibold text-ink-primary">
                                {rec.type}
                                {rec.required ? "" : " (opt)"}
                              </td>
                              <td className="break-all px-3 py-2 font-mono text-ink-secondary">
                                {rec.host}
                              </td>
                              <td className="break-all px-3 py-2 font-mono text-aizome">
                                {rec.value}
                              </td>
                              <td className="px-3 py-2">
                                <button
                                  type="button"
                                  onClick={() =>
                                    handleCopyValue(key, rec.value)
                                  }
                                  className="inline-flex min-h-10 items-center gap-1 rounded-md border border-line-hairline bg-paper-elevated px-2.5 py-1 text-xs font-semibold text-ink-primary hover:bg-paper-subtle focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-aizome"
                                >
                                  {copied ? (
                                    <Check
                                      className="h-3.5 w-3.5 text-status-success"
                                      aria-hidden="true"
                                    />
                                  ) : (
                                    <Copy
                                      className="h-3.5 w-3.5"
                                      aria-hidden="true"
                                    />
                                  )}
                                  <span>{copied ? "Copied" : "Copy"}</span>
                                </button>
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>

                  {domain.diagnostics ? (
                    <div className="space-y-1.5 bg-paper-subtle p-3 text-xs text-ink-primary">
                      {richDiag ? (
                        <p className="font-semibold">{richDiag.summary}</p>
                      ) : null}
                      {domain.diagnostics.issues.length > 0 ? (
                        <ul className="list-disc space-y-1 pl-4 text-ink-secondary">
                          {domain.diagnostics.issues.map((issue) => (
                            <li
                              key={issue}
                              className="min-w-0 break-words [overflow-wrap:anywhere]"
                            >
                              {issue}
                            </li>
                          ))}
                        </ul>
                      ) : (
                        <p className="text-status-success">
                          All required DNS records match expected targets.
                        </p>
                      )}
                    </div>
                  ) : null}
                </div>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}
