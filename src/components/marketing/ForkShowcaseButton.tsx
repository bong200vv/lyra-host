"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { GitFork, Loader2 } from "lucide-react";

export interface ForkShowcaseButtonProps {
  projectId: string;
  projectTitle: string;
  isAuthenticated: boolean;
  returnPath: string;
  theme: "paper" | "stage";
}

export function ForkShowcaseButton({
  projectId,
  projectTitle,
  isAuthenticated,
  returnPath,
  theme,
}: ForkShowcaseButtonProps) {
  const router = useRouter();
  const unmountedRef = useRef(false);
  const [forking, setForking] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [quotaExceeded, setQuotaExceeded] = useState(false);

  useEffect(() => {
    unmountedRef.current = false;
    return () => {
      unmountedRef.current = true;
    };
  }, []);

  const isStage = theme === "stage";

  const buttonClass = isStage
    ? "inline-flex min-h-10 items-center justify-center gap-1.5 rounded-md border border-stage-border bg-stage-ground px-3 py-2 text-xs font-semibold text-stage-ink transition-colors duration-150 ease-editorial hover:border-stage-ink hover:bg-stage-surface focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-stage-ink disabled:cursor-not-allowed disabled:opacity-50"
    : "inline-flex min-h-10 items-center justify-center gap-1.5 rounded-md border border-line-strong bg-paper-elevated px-3 py-2 text-xs font-semibold text-ink-primary transition-colors duration-150 ease-editorial hover:bg-paper-subtle focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-aizome disabled:cursor-not-allowed disabled:opacity-50";

  if (!isAuthenticated) {
    return (
      <Link
        href={`/login?next=${encodeURIComponent(returnPath)}`}
        aria-label={`Fork ${projectTitle}`}
        className={buttonClass}
      >
        <GitFork className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
        <span>Fork</span>
      </Link>
    );
  }

  async function handleFork() {
    if (forking) {
      return;
    }
    setForking(true);
    setErrorMessage(null);
    setQuotaExceeded(false);

    try {
      const res = await fetch(
        `/api/projects/${encodeURIComponent(projectId)}/fork`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({}),
        },
      );
      if (unmountedRef.current) {
        return;
      }

      if (res.status === 401) {
        router.push(`/login?next=${encodeURIComponent(returnPath)}`);
        return;
      }

      const data = (await res.json().catch(() => null)) as {
        project?: { id?: string };
        error?: string;
        code?: string;
      } | null;
      if (unmountedRef.current) {
        return;
      }

      if (res.status === 402 || data?.code === "PROJECT_QUOTA_EXCEEDED") {
        setQuotaExceeded(true);
        setErrorMessage(
          data?.error ??
            "Workspace project limit reached. Upgrade your plan to fork more showcases.",
        );
        return;
      }

      if (!res.ok || !data?.project?.id) {
        setErrorMessage(
          data?.error ?? "Unable to fork this showcase right now.",
        );
        return;
      }

      router.push(`/studio/${data.project.id}`);
    } catch {
      if (!unmountedRef.current) {
        setErrorMessage("Network error while forking showcase. Please retry.");
      }
    } finally {
      if (!unmountedRef.current) {
        setForking(false);
      }
    }
  }

  return (
    <div className="flex min-w-0 flex-col items-end gap-1.5">
      <button
        type="button"
        disabled={forking}
        aria-busy={forking || undefined}
        aria-label={`Fork ${projectTitle}`}
        onClick={handleFork}
        className={buttonClass}
      >
        {forking ? (
          <Loader2
            className="h-3.5 w-3.5 shrink-0 animate-spin motion-reduce:animate-none"
            aria-hidden="true"
          />
        ) : (
          <GitFork className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
        )}
        <span>{forking ? "Forking..." : "Fork"}</span>
      </button>

      {errorMessage ? (
        <p
          role="alert"
          className={[
            "min-w-0 max-w-full break-words [overflow-wrap:anywhere] text-right text-xs font-medium",
            isStage ? "text-stage-ink" : "text-status-danger",
          ].join(" ")}
        >
          {errorMessage}{" "}
          {quotaExceeded ? (
            <Link
              href="/pricing"
              className="underline underline-offset-4 hover:opacity-90"
            >
              View plans
            </Link>
          ) : null}
        </p>
      ) : null}
    </div>
  );
}
