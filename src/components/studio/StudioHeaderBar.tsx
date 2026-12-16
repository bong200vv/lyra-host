"use client";

import Link from "next/link";
import { ArrowLeft, ExternalLink, Play, Pencil, Rocket } from "lucide-react";
import { Badge } from "@/components/ui/Badge";
import { Button, buttonClasses } from "@/components/ui/Button";
import {
  getFormatMeta,
  STATUS_META,
  type StageMode,
  type StudioProjectDTO,
} from "./types";

export interface StudioHeaderBarProps {
  project: StudioProjectDTO;
  canEdit: boolean;
  sceneDirty: boolean;
  stageMode: StageMode;
  publishing: boolean;
  onStageModeChange: (mode: StageMode) => void;
  onPublish: () => void;
}

export function StudioHeaderBar({
  project,
  canEdit,
  sceneDirty,
  stageMode,
  publishing,
  onStageModeChange,
  onPublish,
}: StudioHeaderBarProps) {
  const formatMeta = getFormatMeta(project.format);
  const statusMeta = STATUS_META[project.status];

  return (
    <header className="sticky top-0 z-30 border-b border-line-hairline bg-paper-elevated px-4 py-2.5 lg:px-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        {/* Left group: Back link, H1 project title, inline metadata badges (BESIDE heading, never above) */}
        <div className="flex min-w-0 flex-1 flex-wrap items-center gap-2.5">
          <Link
            href="/"
            className={buttonClasses({ variant: "ghost", size: "sm" })}
          >
            <span className="inline-flex items-center gap-1.5">
              <ArrowLeft className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>Lyra</span>
            </span>
          </Link>

          <h1
            className="min-w-0 max-w-full truncate font-display text-xl font-bold tracking-[-0.02em] text-ink-primary sm:text-2xl"
            title={project.title}
          >
            {project.title}
          </h1>

          <div className="flex flex-wrap items-center gap-2">
            <Badge tone={formatMeta.tone}>{formatMeta.label}</Badge>
            <Badge tone={statusMeta.tone}>{statusMeta.label}</Badge>
            {!canEdit ? <Badge tone="aizome">Viewer</Badge> : null}
            {sceneDirty && canEdit ? (
              <Badge tone="warning">Unsaved edits</Badge>
            ) : null}
          </div>
        </div>

        {/* Right group: Edit/Play toggle, Live plain anchor (no prefetch 404), Publish CTA */}
        <div className="flex flex-wrap items-center gap-2">
          <div
            role="group"
            aria-label="Stage mode"
            className="inline-flex items-center rounded-md bg-paper-subtle p-1"
          >
            <button
              type="button"
              aria-pressed={stageMode === "edit"}
              onClick={() => onStageModeChange("edit")}
              className={[
                "inline-flex min-h-10 items-center gap-1.5 rounded-sm px-3 py-2 text-sm font-semibold transition-colors duration-150 ease-editorial focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-aizome",
                stageMode === "edit"
                  ? "bg-paper-elevated text-ink-primary shadow-sheet"
                  : "bg-transparent text-ink-secondary hover:text-ink-primary",
              ].join(" ")}
            >
              <Pencil className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>Edit</span>
            </button>

            <button
              type="button"
              aria-pressed={stageMode === "play"}
              onClick={() => onStageModeChange("play")}
              className={[
                "inline-flex min-h-10 items-center gap-1.5 rounded-sm px-3 py-2 text-sm font-semibold transition-colors duration-150 ease-editorial focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-aizome",
                stageMode === "play"
                  ? "bg-paper-elevated text-ink-primary shadow-sheet"
                  : "bg-transparent text-ink-secondary hover:text-ink-primary",
              ].join(" ")}
            >
              <Play className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>Play</span>
            </button>
          </div>

          {project.status === "published" ? (
            <a
              href={`/s/${project.slug}`}
              target="_blank"
              rel="noopener noreferrer"
              className={buttonClasses({ variant: "secondary", size: "sm" })}
            >
              <span className="inline-flex items-center gap-1.5">
                <span>Live</span>
                <ExternalLink className="h-4 w-4 shrink-0" aria-hidden="true" />
              </span>
            </a>
          ) : null}

          <Button
            variant="primary"
            size="sm"
            loading={publishing}
            disabled={!canEdit}
            onClick={onPublish}
          >
            <span className="inline-flex items-center gap-1.5">
              <Rocket className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>Publish</span>
            </span>
          </Button>
        </div>
      </div>
    </header>
  );
}
