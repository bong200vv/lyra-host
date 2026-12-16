"use client";

import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import Link from "next/link";
import { ExternalLink, RotateCcw, UploadCloud } from "lucide-react";
import { Badge, type BadgeTone } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { formatBytes } from "@/lib/plans";
import type { DeployLogLevel, ReleaseStatus, WorkspaceRole } from "@/lib/types";
import {
  canEditWorkspace,
  formatUtcTimestamp,
  readApiError,
  type PublishPanelData,
} from "./types";

export interface ProjectPublishPanelProps {
  projectId: string;
  workspaceId: string;
  role: WorkspaceRole;
  onProjectMutated?: () => void;
}

const RELEASE_STATUS_TONE: Readonly<Record<ReleaseStatus, BadgeTone>> = {
  live: "success",
  superseded: "neutral",
  building: "aizome",
  failed: "danger",
};

const LOG_LEVEL_TONE: Readonly<Record<DeployLogLevel, BadgeTone>> = {
  info: "aizome",
  warn: "warning",
  error: "danger",
};

export function ProjectPublishPanel({
  projectId,
  workspaceId,
  role,
  onProjectMutated,
}: ProjectPublishPanelProps) {
  const abortRef = useRef<AbortController | null>(null);
  const unmountedRef = useRef(false);
  const projectIdRef = useRef(projectId);
  projectIdRef.current = projectId;

  const [data, setData] = useState<PublishPanelData | null>(null);
  const [loading, setLoading] = useState(true);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [storageQuotaError, setStorageQuotaError] = useState(false);

  const [commitMessage, setCommitMessage] = useState("");
  const [publishing, setPublishing] = useState(false);
  const [rollingBackId, setRollingBackId] = useState<string | null>(null);

  const canEdit = canEditWorkspace(role);
  const mutating = publishing || rollingBackId !== null;

  useEffect(() => {
    unmountedRef.current = false;
    return () => {
      unmountedRef.current = true;
      abortRef.current?.abort();
      abortRef.current = null;
    };
  }, []);

  const loadPublishState = useCallback(async () => {
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;

    setLoading(true);
    setErrorMessage(null);
    try {
      const res = await fetch(
        `/api/publish?projectId=${encodeURIComponent(projectId)}`,
        { signal: controller.signal, cache: "no-store" },
      );
      if (controller.signal.aborted) {
        return;
      }
      if (!res.ok) {
        const err = await readApiError(
          res,
          "Unable to load releases for this showcase.",
        );
        if (controller.signal.aborted) {
          return;
        }
        setErrorMessage(err.message);
        return;
      }
      const payload = (await res.json()) as PublishPanelData;
      if (controller.signal.aborted) {
        return;
      }
      setData(payload);
    } catch (err) {
      if (
        !controller.signal.aborted &&
        (err as { name?: string })?.name !== "AbortError"
      ) {
        setErrorMessage("Network error while loading release history.");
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
    void loadPublishState();
    return () => {
      abortRef.current?.abort();
      abortRef.current = null;
    };
  }, [loadPublishState]);

  async function handlePublish(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!canEdit || publishing || rollingBackId !== null) {
      return;
    }

    const targetProjectId = projectId;
    setPublishing(true);
    setErrorMessage(null);
    setStatusMessage(null);
    setStorageQuotaError(false);

    try {
      const res = await fetch("/api/publish", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          projectId: targetProjectId,
          commitMessage: commitMessage.trim() || undefined,
        }),
      });
      if (unmountedRef.current || targetProjectId !== projectIdRef.current) {
        return;
      }

      if (!res.ok) {
        const err = await readApiError(
          res,
          "Unable to publish release right now.",
        );
        if (unmountedRef.current || targetProjectId !== projectIdRef.current) {
          return;
        }
        if (err.status === 402 || err.code === "STORAGE_QUOTA_EXCEEDED") {
          setStorageQuotaError(true);
        }
        setErrorMessage(err.message);
        return;
      }

      const published = (await res.json()) as {
        release: { versionNumber: number };
      };
      if (unmountedRef.current || targetProjectId !== projectIdRef.current) {
        return;
      }
      setCommitMessage("");
      setStatusMessage(
        `Published release v${published.release.versionNumber} live.`,
      );
      await loadPublishState();
      if (!unmountedRef.current && targetProjectId === projectIdRef.current) {
        onProjectMutated?.();
      }
    } catch {
      if (!unmountedRef.current && targetProjectId === projectIdRef.current) {
        setErrorMessage("Network error while publishing showcase.");
      }
    } finally {
      if (!unmountedRef.current) {
        setPublishing(false);
      }
    }
  }

  async function handleRollback(releaseId: string, versionNumber: number) {
    if (!canEdit || publishing || rollingBackId !== null) {
      return;
    }

    const targetProjectId = projectId;
    setRollingBackId(releaseId);
    setErrorMessage(null);
    setStatusMessage(null);

    try {
      const res = await fetch("/api/publish/rollback", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          projectId: targetProjectId,
          targetReleaseId: releaseId,
        }),
      });
      if (unmountedRef.current || targetProjectId !== projectIdRef.current) {
        return;
      }

      if (!res.ok) {
        const err = await readApiError(
          res,
          "Unable to roll back to that release.",
        );
        if (unmountedRef.current || targetProjectId !== projectIdRef.current) {
          return;
        }
        setErrorMessage(err.message);
        return;
      }

      setStatusMessage(`Rolled back live showcase to v${versionNumber}.`);
      await loadPublishState();
      if (!unmountedRef.current && targetProjectId === projectIdRef.current) {
        onProjectMutated?.();
      }
    } catch {
      if (!unmountedRef.current && targetProjectId === projectIdRef.current) {
        setErrorMessage("Network error while rolling back release.");
      }
    } finally {
      if (!unmountedRef.current) {
        setRollingBackId(null);
      }
    }
  }

  if (loading && !data) {
    return (
      <p role="status" className="text-sm text-ink-secondary">
        Loading releases and deployment logs...
      </p>
    );
  }

  return (
    <div className="divide-y divide-line-hairline">
      {statusMessage ? (
        <div
          role="status"
          className="mb-4 rounded-md border border-status-success bg-status-success-soft px-4 py-3 text-sm font-medium text-status-success"
        >
          {statusMessage}
        </div>
      ) : null}

      {errorMessage ? (
        <div
          role="alert"
          className="mb-4 rounded-md border border-status-danger bg-status-danger-soft px-4 py-3 text-sm font-medium text-status-danger"
        >
          <p className="min-w-0 break-words [overflow-wrap:anywhere]">
            {errorMessage}
          </p>
          {storageQuotaError ? (
            <p className="mt-2">
              <Link
                href={`/settings?tab=billing&workspace=${encodeURIComponent(workspaceId)}`}
                className="font-semibold text-status-danger underline underline-offset-4"
              >
                Upgrade storage in Billing Settings
              </Link>
            </p>
          ) : null}
        </div>
      ) : null}

      {/* Publish New Release */}
      <section className="pb-6">
        <h3 className="font-display text-base font-semibold text-ink-primary">
          Publish immutable snapshot
        </h3>
        {data ? (
          <dl className="mt-3 grid grid-cols-1 gap-3 text-xs sm:grid-cols-2">
            <div className="min-w-0">
              <dt className="font-medium text-ink-secondary">Hosted URL</dt>
              <dd className="mt-1 break-all font-mono text-aizome">
                <a
                  href={`/s/${data.project.slug}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 underline underline-offset-4 hover:text-aizome-hover"
                >
                  <span>/s/{data.project.slug}</span>
                  <ExternalLink
                    className="h-3.5 w-3.5 shrink-0"
                    aria-hidden="true"
                  />
                </a>
              </dd>
            </div>
            <div className="min-w-0">
              <dt className="font-medium text-ink-secondary">
                Subdomain &amp; storage
              </dt>
              <dd className="mt-1 break-all font-mono text-ink-primary tabular-nums">
                {data.project.subdomainUrl} ·{" "}
                {formatBytes(data.storage.usedBytes)} /{" "}
                {formatBytes(data.storage.limitBytes)}
              </dd>
            </div>
          </dl>
        ) : null}

        {canEdit ? (
          <form onSubmit={handlePublish} className="mt-4 space-y-3">
            <Input
              label="Release note (optional)"
              maxLength={200}
              disabled={mutating}
              value={commitMessage}
              onChange={(event) => setCommitMessage(event.target.value)}
              placeholder="Example: Episode 2 dialogue choices and dusk lighting"
            />
            <div className="flex flex-wrap items-center gap-2.5">
              <Button
                type="submit"
                variant="primary"
                size="sm"
                disabled={rollingBackId !== null}
                loading={publishing}
              >
                <UploadCloud className="h-4 w-4 shrink-0" aria-hidden="true" />
                Publish new release
              </Button>
              <Link
                href={`/studio/${projectId}`}
                className="inline-flex min-h-10 items-center text-sm font-medium text-aizome underline-offset-4 hover:underline"
              >
                Edit scenes in Studio
              </Link>
            </div>
          </form>
        ) : (
          <p className="mt-3 text-sm text-ink-secondary">
            Viewer role has read-only access to release history.
          </p>
        )}
      </section>

      {/* Release History & Atomic Rollback */}
      <section className="py-6">
        <h3 className="font-display text-base font-semibold text-ink-primary">
          Release history ({data?.releases.length ?? 0})
        </h3>
        {!data || data.releases.length === 0 ? (
          <p className="mt-3 text-sm text-ink-secondary">
            No releases published yet. Publish your first snapshot above to go
            live.
          </p>
        ) : (
          <ul className="mt-4 divide-y divide-line-hairline">
            {data.releases.map((rel) => {
              const isLive = rel.id === data.project.activeReleaseId;
              return (
                <li
                  key={rel.id}
                  className="flex flex-col gap-3 py-3.5 sm:flex-row sm:items-center sm:justify-between"
                >
                  <div className="min-w-0 space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-mono text-sm font-semibold tabular-nums text-ink-primary">
                        v{rel.versionNumber}
                      </span>
                      <Badge tone={RELEASE_STATUS_TONE[rel.status]}>
                        {isLive ? "Live" : rel.status}
                      </Badge>
                      <span className="text-xs tabular-nums text-ink-secondary">
                        {formatBytes(rel.sizeBytes)}
                      </span>
                    </div>
                    <p className="min-w-0 break-words [overflow-wrap:anywhere] text-sm text-ink-primary">
                      {rel.commitMessage}
                    </p>
                    <p className="break-all font-mono text-xs text-ink-secondary tabular-nums">
                      sha256:{rel.assetHash.slice(0, 12)} ·{" "}
                      {formatUtcTimestamp(rel.createdAt)}
                    </p>
                  </div>

                  {canEdit && !isLive && rel.status === "superseded" ? (
                    <div className="shrink-0">
                      <Button
                        variant="secondary"
                        size="sm"
                        loading={rollingBackId === rel.id}
                        disabled={mutating}
                        onClick={() =>
                          handleRollback(rel.id, rel.versionNumber)
                        }
                      >
                        <RotateCcw
                          className="h-3.5 w-3.5 shrink-0"
                          aria-hidden="true"
                        />
                        Roll back to v{rel.versionNumber}
                      </Button>
                    </div>
                  ) : null}
                </li>
              );
            })}
          </ul>
        )}
      </section>

      {/* Deploy Audit Logs */}
      <section className="pt-6">
        <h3 className="font-display text-base font-semibold text-ink-primary">
          Deployment logs
        </h3>
        {!data || data.logs.length === 0 ? (
          <p className="mt-3 text-sm text-ink-secondary">
            No deployment audit entries recorded yet.
          </p>
        ) : (
          <ul className="mt-4 divide-y divide-line-hairline">
            {data.logs.slice(0, 20).map((entry) => (
              <li key={entry.id} className="space-y-1 py-2.5">
                <div className="flex flex-wrap items-center gap-2">
                  <Badge tone={LOG_LEVEL_TONE[entry.level]}>{entry.step}</Badge>
                  <span className="font-mono text-xs tabular-nums text-ink-secondary">
                    {formatUtcTimestamp(entry.createdAt)}
                  </span>
                </div>
                <p className="min-w-0 break-words [overflow-wrap:anywhere] text-xs text-ink-primary">
                  {entry.message}
                </p>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
