"use client";

import { useState, type FormEvent } from "react";
import Link from "next/link";
import { FallbackArtworkImage } from "@/components/anime/FallbackArtworkImage";
import {
  BarChart3,
  CopyPlus,
  ExternalLink,
  Globe,
  Pencil,
  Rocket,
  SlidersHorizontal,
  Trash2,
} from "lucide-react";
import {
  STATUS_META,
  VISIBILITY_OPTIONS,
  getFormatMeta,
} from "@/components/studio/types";
import { Badge } from "@/components/ui/Badge";
import { Button, buttonClasses } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import {
  getWorldPackLabel,
  renderWorldBackdropSvg,
  resolveProjectCoverUrl,
  svgToDataUri,
  WORLD_PACK_HERO_TIME,
} from "@/lib/anime-art";
import type { PlanConfig, Visibility, WorkspaceRole } from "@/lib/types";
import {
  DASHBOARD_CONTROL_CLASSES,
  VISIBILITY_BADGE_META,
  buildProjectQuickEditPayload,
  canDeleteProject,
  canEditWorkspace,
  readApiError,
  type DashboardProjectItem,
} from "./types";

export interface ProjectCardProps {
  project: DashboardProjectItem;
  cardIndex: number;
  role: WorkspaceRole;
  currentUserId: string;
  planConfig: PlanConfig;
  duplicating: boolean;
  onUpdated: (updated: DashboardProjectItem) => void;
  onOpenReleases: (project: DashboardProjectItem) => void;
  onOpenAnalytics: (project: DashboardProjectItem) => void;
  onOpenDomains: (project: DashboardProjectItem) => void;
  onDuplicate: (project: DashboardProjectItem) => void;
  onRequestDelete: (
    project: DashboardProjectItem,
    triggerEl: HTMLButtonElement | null,
  ) => void;
}

export function ProjectCard({
  project,
  cardIndex,
  role,
  currentUserId,
  planConfig,
  duplicating,
  onUpdated,
  onOpenReleases,
  onOpenAnalytics,
  onOpenDomains,
  onDuplicate,
  onRequestDelete,
}: ProjectCardProps) {
  const [editing, setEditing] = useState(false);
  const [title, setTitle] = useState(project.title);
  const [tagline, setTagline] = useState(project.tagline);
  const [visibility, setVisibility] = useState<Visibility>(project.visibility);
  const [accessPassword, setAccessPassword] = useState("");
  const [saving, setSaving] = useState(false);
  const [editError, setEditError] = useState<string | null>(null);

  const canEdit = canEditWorkspace(role);
  const canDelete = canDeleteProject(role, project.authorId, currentUserId);
  const formatMeta = getFormatMeta(project.format);
  const statusMeta = STATUS_META[project.status] ?? STATUS_META.draft;
  const visMeta =
    VISIBILITY_BADGE_META[project.visibility] ?? VISIBILITY_BADGE_META.public;
  const worldLabel = getWorldPackLabel(project.coverWorldPack);

  const heroTime = WORLD_PACK_HERO_TIME[project.coverWorldPack] ?? "dusk";
  const fallbackCoverUri = svgToDataUri(
    renderWorldBackdropSvg(
      project.coverWorldPack,
      heroTime,
      project.coverAccent,
      {
        idPrefix: `dc${cardIndex}`,
      },
    ),
  );
  const primaryCoverUrl = resolveProjectCoverUrl(
    project.slug,
    project.coverWorldPack,
  );

  function openQuickEdit() {
    setTitle(project.title);
    setTagline(project.tagline);
    setVisibility(project.visibility);
    setAccessPassword("");
    setEditError(null);
    setEditing(true);
  }

  async function handleQuickSave(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!canEdit || saving) {
      return;
    }

    const trimmedTitle = title.trim();
    if (!trimmedTitle) {
      setEditError("Project title is required.");
      return;
    }

    if (
      visibility === "password" &&
      !project.hasAccessPassword &&
      accessPassword.trim().length < 4
    ) {
      setEditError(
        "Set an access password of at least 4 characters when switching to password protection.",
      );
      return;
    }

    setSaving(true);
    setEditError(null);

    try {
      const payload = buildProjectQuickEditPayload({
        title: trimmedTitle,
        tagline,
        visibility,
        currentVisibility: project.visibility,
        accessPassword,
      });

      const res = await fetch(
        `/api/projects/${encodeURIComponent(project.id)}`,
        {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(payload),
        },
      );

      if (!res.ok) {
        const err = await readApiError(
          res,
          "Unable to save project metadata.",
        );
        setEditError(err.message);
        return;
      }

      const body = (await res.json()) as { project: DashboardProjectItem };
      onUpdated({
        ...project,
        ...body.project,
      });
      setEditing(false);
    } catch {
      setEditError("Network error while saving changes.");
    } finally {
      setSaving(false);
    }
  }

  const secondaryOpBtn =
    "inline-flex min-h-10 items-center gap-1.5 rounded-md border border-line-hairline bg-paper-elevated px-2.5 py-1.5 text-xs font-semibold text-ink-primary transition-colors duration-150 ease-editorial hover:bg-paper-subtle focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-aizome disabled:cursor-not-allowed disabled:opacity-50";

  return (
    <article className="flex min-w-0 flex-col overflow-hidden rounded-lg border border-line-hairline bg-paper-elevated">
      <div className="aspect-[16/9] w-full overflow-hidden border-b border-line-hairline bg-stage-ground">
        <FallbackArtworkImage
          primarySrc={primaryCoverUrl}
          fallbackSrc={fallbackCoverUri}
          alt={`${project.title} cel backdrop in ${worldLabel}`}
          width={960}
          height={540}
          className="h-full w-full object-cover"
        />
      </div>

      <div className="flex min-w-0 flex-1 flex-col justify-between gap-4 p-5">
        <div className="min-w-0 space-y-3">
          <div className="min-w-0">
            <h3 className="min-w-0 break-words [overflow-wrap:anywhere] font-display text-base font-semibold leading-snug text-ink-primary">
              {project.title}
            </h3>
            <p className="mt-1 min-w-0 break-all font-mono text-xs text-ink-secondary">
              /s/{project.slug}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            <Badge tone={formatMeta.tone}>{formatMeta.label}</Badge>
            <Badge tone={statusMeta.tone}>{statusMeta.label}</Badge>
            <Badge tone={visMeta.tone}>{visMeta.label}</Badge>
          </div>

          {project.tagline ? (
            <p className="min-w-0 break-words [overflow-wrap:anywhere] text-sm leading-relaxed text-ink-secondary line-clamp-2">
              {project.tagline}
            </p>
          ) : null}

          <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs font-medium tabular-nums text-ink-secondary">
            <span>{project.viewCount.toLocaleString("en-US")} views</span>
            <span>
              {project.reactionCount.toLocaleString("en-US")} reactions
            </span>
            <span>
              {project.sceneCount}{" "}
              {project.sceneCount === 1 ? "scene" : "scenes"}
            </span>
            <span>
              {project.releaseCount}{" "}
              {project.releaseCount === 1 ? "release" : "releases"}
            </span>
          </div>

          {editing ? (
            <form
              onSubmit={handleQuickSave}
              className="space-y-3 border-t border-line-hairline pt-3"
            >
              {editError ? (
                <p
                  role="alert"
                  className="text-xs font-medium text-status-danger"
                >
                  {editError}
                </p>
              ) : null}

              <Input
                label="Title"
                required
                maxLength={120}
                value={title}
                onChange={(event) => setTitle(event.target.value)}
              />

              <Input
                label="Tagline"
                maxLength={240}
                value={tagline}
                onChange={(event) => setTagline(event.target.value)}
              />

              <div className="min-w-0">
                <label
                  htmlFor={`quick-vis-${project.id}`}
                  className="mb-1.5 block text-sm font-semibold text-ink-primary"
                >
                  Visibility
                </label>
                <select
                  id={`quick-vis-${project.id}`}
                  value={visibility}
                  onChange={(event) =>
                    setVisibility(event.target.value as Visibility)
                  }
                  className={DASHBOARD_CONTROL_CLASSES}
                >
                  {VISIBILITY_OPTIONS.map((opt) => {
                    const blocked =
                      opt.requiresPaid && !planConfig.privateVisibility;
                    return (
                      <option key={opt.id} value={opt.id} disabled={blocked}>
                        {opt.label}
                        {blocked ? " (Creator+)" : ""}
                      </option>
                    );
                  })}
                </select>
              </div>

              {visibility === "password" ? (
                <Input
                  label={
                    project.hasAccessPassword
                      ? "New access password (leave blank to keep current)"
                      : "Access password"
                  }
                  type="password"
                  minLength={4}
                  maxLength={128}
                  value={accessPassword}
                  onChange={(event) => setAccessPassword(event.target.value)}
                />
              ) : null}

              <div className="flex flex-wrap items-center justify-end gap-2">
                <Button
                  variant="secondary"
                  size="sm"
                  disabled={saving}
                  onClick={() => setEditing(false)}
                >
                  Cancel
                </Button>
                <Button
                  type="submit"
                  variant="primary"
                  size="sm"
                  loading={saving}
                >
                  Save changes
                </Button>
              </div>
            </form>
          ) : null}
        </div>

        <div className="space-y-2.5 border-t border-line-hairline pt-4">
          <div className="flex flex-wrap items-center gap-2">
            <Link
              href={`/studio/${project.id}`}
              className={buttonClasses({ variant: "primary", size: "sm" })}
            >
              Open Studio
            </Link>

            {project.status === "published" ? (
              <a
                href={`/s/${project.slug}`}
                target="_blank"
                rel="noopener noreferrer"
                className={buttonClasses({ variant: "secondary", size: "sm" })}
              >
                <span>View Live</span>
                <ExternalLink
                  className="h-3.5 w-3.5 shrink-0"
                  aria-hidden="true"
                />
              </a>
            ) : canEdit ? (
              <Button
                variant="secondary"
                size="sm"
                onClick={() => onOpenReleases(project)}
              >
                <Rocket className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                Publish
              </Button>
            ) : null}
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={() => onOpenReleases(project)}
              className={secondaryOpBtn}
            >
              <Rocket className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              <span>Releases</span>
            </button>

            <button
              type="button"
              onClick={() => onOpenAnalytics(project)}
              className={secondaryOpBtn}
            >
              <BarChart3 className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              <span>Analytics</span>
            </button>

            <button
              type="button"
              onClick={() => onOpenDomains(project)}
              className={secondaryOpBtn}
            >
              <Globe className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              <span>Domains</span>
            </button>

            <Link
              href={`/dashboard/projects/${project.id}`}
              className={secondaryOpBtn}
            >
              <SlidersHorizontal
                className="h-3.5 w-3.5 shrink-0"
                aria-hidden="true"
              />
              <span>Manage</span>
            </Link>

            {canEdit ? (
              <button
                type="button"
                onClick={openQuickEdit}
                className={secondaryOpBtn}
              >
                <Pencil className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                <span>Quick edit</span>
              </button>
            ) : null}

            {canEdit ? (
              <button
                type="button"
                disabled={duplicating}
                onClick={() => onDuplicate(project)}
                className={secondaryOpBtn}
              >
                <CopyPlus className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                <span>{duplicating ? "Cloning..." : "Duplicate"}</span>
              </button>
            ) : null}

            {canDelete ? (
              <button
                type="button"
                aria-label={`Delete ${project.title}`}
                onClick={(event) => onRequestDelete(project, event.currentTarget)}
                className="inline-flex min-h-10 items-center gap-1.5 rounded-md border border-line-hairline bg-paper-elevated px-2.5 py-1.5 text-xs font-semibold text-status-danger transition-colors duration-150 ease-editorial hover:bg-status-danger-soft focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-aizome"
              >
                <Trash2 className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                <span>Delete</span>
              </button>
            ) : null}
          </div>
        </div>
      </div>
    </article>
  );
}
