"use client";

import { useState, type FormEvent } from "react";
import { Bookmark, Heart, Sparkles } from "lucide-react";
import type { ReactionKind } from "@/lib/types";
import type { ViewerReactionCounts, ViewerReactionItem } from "./types";

export interface ReactionsSectionProps {
  projectId: string;
  slug: string;
  initialCounts: ViewerReactionCounts;
  initialRecent: ViewerReactionItem[];
}

const REACTION_OPTIONS: ReadonlyArray<{
  kind: ReactionKind;
  label: string;
  Icon: typeof Heart;
}> = [
  { kind: "applause", label: "Applause", Icon: Heart },
  { kind: "spark", label: "Spark", Icon: Sparkles },
  { kind: "bookmark", label: "Bookmark", Icon: Bookmark },
];

function formatShortDate(iso: string): string {
  try {
    return new Intl.DateTimeFormat("en-US", {
      month: "short",
      day: "numeric",
    }).format(new Date(iso));
  } catch {
    return "";
  }
}

export function ReactionsSection({
  projectId,
  slug,
  initialCounts,
  initialRecent,
}: ReactionsSectionProps) {
  const [counts, setCounts] = useState<ViewerReactionCounts>(initialCounts);
  const [recent, setRecent] = useState<ViewerReactionItem[]>(initialRecent);
  const [selectedKind, setSelectedKind] = useState<ReactionKind>("applause");
  const [comment, setComment] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [statusMessage, setStatusMessage] = useState("");
  const [errorMessage, setErrorMessage] = useState("");

  async function submitReaction(kind: ReactionKind, noteText: string) {
    if (submitting) {
      return;
    }
    setSubmitting(true);
    setErrorMessage("");

    try {
      const res = await fetch("/api/publish/reactions", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          projectId,
          slug,
          kind,
          comment: noteText.trim(),
        }),
      });

      const payload = (await res.json()) as {
        error?: string;
        counts?: ViewerReactionCounts;
        recent?: ViewerReactionItem[];
      };

      if (!res.ok) {
        setErrorMessage(payload.error ?? "Unable to save your reaction.");
        return;
      }

      if (payload.counts) {
        setCounts(payload.counts);
      }
      if (Array.isArray(payload.recent)) {
        setRecent(payload.recent.filter((item) => item.comment.trim().length > 0).slice(0, 6));
      }
      setComment("");
      setStatusMessage("Reaction recorded. Thank you for supporting the creator.");
    } catch {
      setErrorMessage("Network error while saving your reaction.");
    } finally {
      setSubmitting(false);
    }
  }

  function handleQuickReaction(kind: ReactionKind) {
    setSelectedKind(kind);
    void submitReaction(kind, comment);
  }

  function handleFormSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    void submitReaction(selectedKind, comment);
  }

  return (
    <section
      className="mt-8 border-t border-stage-border pt-6"
      aria-labelledby="reactions-heading"
    >
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2
          id="reactions-heading"
          className="font-display text-lg font-semibold text-stage-ink"
        >
          Visitor reactions
        </h2>
        <span className="font-mono text-xs tabular-nums text-stage-muted">
          {counts.total.toLocaleString("en-US")} total
        </span>
      </div>

      <div className="mt-4 flex flex-wrap items-center gap-2.5">
        {REACTION_OPTIONS.map(({ kind, label, Icon }) => {
          const isSelected = selectedKind === kind;
          const value = counts[kind];
          return (
            <button
              key={kind}
              type="button"
              disabled={submitting}
              onClick={() => handleQuickReaction(kind)}
              aria-pressed={isSelected}
              className={[
                "inline-flex min-h-11 items-center gap-2 rounded-md border px-4 py-2 text-sm font-semibold transition-colors duration-150 ease-editorial focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-stage-ink disabled:cursor-not-allowed disabled:opacity-60",
                isSelected
                  ? "border-vermilion bg-vermilion text-paper-elevated hover:bg-vermilion-hover"
                  : "border-stage-border bg-stage-surface text-stage-ink hover:border-stage-muted hover:bg-stage-ground",
              ].join(" ")}
            >
              <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>{label}</span>
              <span className="font-mono text-xs tabular-nums opacity-90">
                {value}
              </span>
            </button>
          );
        })}
      </div>

      <form
        onSubmit={handleFormSubmit}
        className="mt-4 flex flex-col gap-3 sm:flex-row sm:items-end"
      >
        <div className="min-w-0 flex-1">
          <label
            htmlFor="viewer-reaction-comment"
            className="mb-1.5 block text-xs font-semibold text-stage-muted"
          >
            Creator note (optional)
          </label>
          <input
            id="viewer-reaction-comment"
            type="text"
            maxLength={280}
            value={comment}
            onChange={(event) => setComment(event.target.value)}
            placeholder="Leave a short note for the creator"
            className="min-h-11 w-full min-w-0 rounded-md border border-stage-border bg-stage-surface px-3.5 py-2 text-sm text-stage-ink placeholder:text-stage-muted focus:border-vermilion focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-stage-ink"
          />
        </div>

        <button
          type="submit"
          disabled={submitting}
          className="inline-flex min-h-11 shrink-0 items-center justify-center rounded-md border border-stage-border bg-stage-surface px-4 py-2 text-sm font-semibold text-stage-ink transition-colors duration-150 ease-editorial hover:border-vermilion hover:bg-vermilion hover:text-paper-elevated focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-stage-ink disabled:cursor-not-allowed disabled:opacity-60"
        >
          Send reaction
        </button>
      </form>

      {errorMessage ? (
        <p
          role="alert"
          className="mt-3 rounded-md border border-status-danger bg-status-danger-soft px-3.5 py-2.5 text-sm font-medium text-status-danger break-words [overflow-wrap:anywhere]"
        >
          {errorMessage}
        </p>
      ) : null}

      {statusMessage ? (
        <p
          aria-live="polite"
          className="mt-3 text-xs font-medium text-stage-muted"
        >
          {statusMessage}
        </p>
      ) : null}

      {recent.length > 0 ? (
        <ul
          aria-label="Recent visitor notes"
          className="mt-5 divide-y divide-stage-border border-t border-stage-border"
        >
          {recent.map((item) => (
            <li
              key={item.id}
              className="flex flex-col gap-1 py-3 sm:flex-row sm:items-baseline sm:justify-between sm:gap-4"
            >
              <p className="min-w-0 max-w-[54ch] break-words [overflow-wrap:anywhere] text-sm leading-relaxed text-stage-ink">
                {item.comment}
              </p>
              <span className="shrink-0 font-mono text-xs capitalize tabular-nums text-stage-muted">
                {item.kind}
                {item.createdAt ? ` · ${formatShortDate(item.createdAt)}` : ""}
              </span>
            </li>
          ))}
        </ul>
      ) : null}
    </section>
  );
}
