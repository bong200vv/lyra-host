"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { Copy, Save } from "lucide-react";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import type {
  PlanConfig,
  ProjectFormat,
  Visibility,
  WorldPack,
} from "@/lib/types";
import {
  FORMAT_OPTIONS,
  readApiErrorMessage,
  STUDIO_CONTROL_CLASSES,
  VISIBILITY_OPTIONS,
  WORLD_PACK_CATALOG,
  type StudioNotice,
  type StudioProjectDTO,
} from "./types";

export interface ProjectSettingsTabProps {
  project: StudioProjectDTO;
  planConfig: PlanConfig;
  hostBaseDomain: string;
  canEdit: boolean;
  onProjectUpdated: (project: StudioProjectDTO) => void;
  onNotice: (notice: StudioNotice) => void;
}

export function ProjectSettingsTab({
  project,
  planConfig,
  hostBaseDomain,
  canEdit,
  onProjectUpdated,
  onNotice,
}: ProjectSettingsTabProps) {
  const router = useRouter();
  const [title, setTitle] = useState(project.title);
  const [slug, setSlug] = useState(project.slug);
  const [tagline, setTagline] = useState(project.tagline);
  const [description, setDescription] = useState(project.description);
  const [format, setFormat] = useState<ProjectFormat>(project.format);
  const [genre, setGenre] = useState(project.genre);
  const [coverWorldPack, setCoverWorldPack] = useState<WorldPack>(
    project.coverWorldPack,
  );
  const [visibility, setVisibility] = useState<Visibility>(project.visibility);
  const [accessPassword, setAccessPassword] = useState("");
  const [allowEmbed, setAllowEmbed] = useState(project.allowEmbed);
  const [allowFork, setAllowFork] = useState(project.allowFork);

  const [saving, setSaving] = useState(false);
  const [duplicating, setDuplicating] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  useEffect(() => {
    setTitle(project.title);
    setSlug(project.slug);
    setTagline(project.tagline);
    setDescription(project.description);
    setFormat(project.format);
    setGenre(project.genre);
    setCoverWorldPack(project.coverWorldPack);
    setVisibility(project.visibility);
    setAllowEmbed(project.allowEmbed);
    setAllowFork(project.allowFork);
    setAccessPassword("");
  }, [project]);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canEdit) return;

    setSaving(true);
    setErrorMessage(null);

    const payload: Record<string, unknown> = {
      title: title.trim(),
      slug: slug.trim().toLowerCase(),
      tagline: tagline.trim(),
      description: description.trim(),
      format,
      genre: genre.trim(),
      coverWorldPack,
      visibility,
      allowEmbed,
      allowFork,
    };

    if (visibility === "password" && accessPassword.length > 0) {
      payload.accessPassword = accessPassword;
    }

    try {
      const res = await fetch(
        `/api/projects/${encodeURIComponent(project.id)}`,
        {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(payload),
        },
      );

      if (!res.ok) {
        const msg = await readApiErrorMessage(
          res,
          "Failed to update project settings.",
        );
        setErrorMessage(msg);
        return;
      }

      const data = (await res.json()) as { project: StudioProjectDTO };
      onProjectUpdated(data.project);
      setAccessPassword("");
      onNotice({
        tone: "success",
        message: "Project settings saved.",
      });
    } catch {
      setErrorMessage("Network error while saving project settings.");
    } finally {
      setSaving(false);
    }
  };

  const handleDuplicate = async () => {
    if (!canEdit) return;
    setDuplicating(true);
    setErrorMessage(null);
    try {
      const res = await fetch(
        `/api/projects/${encodeURIComponent(project.id)}/duplicate`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({}),
        },
      );

      if (!res.ok) {
        const msg = await readApiErrorMessage(
          res,
          "Unable to duplicate project.",
        );
        setErrorMessage(msg);
        return;
      }

      const data = (await res.json()) as { project: StudioProjectDTO };
      onNotice({
        tone: "success",
        message: `Duplicated into "${data.project.title}". Opening copy...`,
      });
      router.push(`/studio/${data.project.id}`);
    } catch {
      setErrorMessage("Network error while duplicating project.");
    } finally {
      setDuplicating(false);
    }
  };

  const slugDisplay = slug.trim().toLowerCase() || "your-slug";

  return (
    <div className="min-w-0 space-y-5">
      <h2 className="font-display text-lg font-semibold text-ink-primary">
        Project Settings
      </h2>

      {errorMessage ? (
        <p
          role="alert"
          className="min-w-0 break-words [overflow-wrap:anywhere] rounded-md bg-status-danger-soft px-3 py-2.5 text-sm font-medium text-status-danger"
        >
          {errorMessage}
        </p>
      ) : null}

      <form onSubmit={handleSave} className="min-w-0 space-y-4">
        <Input
          id="settings-title"
          label="Title"
          required
          value={title}
          disabled={!canEdit}
          maxLength={120}
          onChange={(e) => setTitle(e.target.value)}
        />

        <div className="min-w-0">
          <Input
            id="settings-slug"
            label="Hosted slug"
            required
            prefix={`${hostBaseDomain}/s/`}
            value={slug}
            disabled={!canEdit}
            maxLength={48}
            className="font-mono"
            aria-describedby="settings-slug-preview"
            onChange={(e) => setSlug(e.target.value)}
          />
          <p
            id="settings-slug-preview"
            className="mt-1.5 min-w-0 break-all text-xs text-ink-secondary"
          >
            Subdomain preview:{" "}
            <span className="font-mono">
              {slugDisplay}.{hostBaseDomain}
            </span>
          </p>
        </div>

        <Input
          id="settings-tagline"
          label="Tagline"
          value={tagline}
          disabled={!canEdit}
          maxLength={240}
          onChange={(e) => setTagline(e.target.value)}
        />

        <div>
          <label
            htmlFor="settings-description"
            className="mb-1.5 block text-sm font-semibold text-ink-primary"
          >
            Description
          </label>
          <textarea
            id="settings-description"
            rows={3}
            value={description}
            disabled={!canEdit}
            maxLength={4000}
            className={STUDIO_CONTROL_CLASSES}
            onChange={(e) => setDescription(e.target.value)}
          />
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div>
            <label
              htmlFor="settings-format"
              className="mb-1.5 block text-sm font-semibold text-ink-primary"
            >
              Format
            </label>
            <select
              id="settings-format"
              value={format}
              disabled={!canEdit}
              className={STUDIO_CONTROL_CLASSES}
              onChange={(e) => setFormat(e.target.value as ProjectFormat)}
            >
              {FORMAT_OPTIONS.map((opt) => (
                <option key={opt.id} value={opt.id}>
                  {opt.label}
                </option>
              ))}
            </select>
          </div>

          <Input
            id="settings-genre"
            label="Genre"
            required
            value={genre}
            disabled={!canEdit}
            maxLength={60}
            onChange={(e) => setGenre(e.target.value)}
          />
        </div>

        <div>
          <label
            htmlFor="settings-cover-world"
            className="mb-1.5 block text-sm font-semibold text-ink-primary"
          >
            Cover world pack
          </label>
          <select
            id="settings-cover-world"
            value={coverWorldPack}
            disabled={!canEdit}
            className={STUDIO_CONTROL_CLASSES}
            onChange={(e) => setCoverWorldPack(e.target.value as WorldPack)}
          >
            {WORLD_PACK_CATALOG.map((pack) => (
              <option key={pack.id} value={pack.id}>
                {pack.label}
              </option>
            ))}
          </select>
        </div>

        {/* Visibility & access */}
        <div className="mt-6 border-t border-line-hairline pt-5">
          <h3 className="mb-3 font-display text-base font-semibold text-ink-primary">
            Visibility &amp; access
          </h3>

          <fieldset className="divide-y divide-line-hairline border-y border-line-hairline">
            <legend className="sr-only">Visibility mode</legend>
            {VISIBILITY_OPTIONS.map((opt) => {
              const gatedByPlan =
                opt.requiresPaid && !planConfig.privateVisibility;
              const disabled = !canEdit || gatedByPlan;
              const checked = visibility === opt.id;

              return (
                <label
                  key={opt.id}
                  htmlFor={`vis-${opt.id}`}
                  className={[
                    "flex min-h-11 items-start gap-3 py-3",
                    disabled ? "cursor-not-allowed opacity-70" : "cursor-pointer",
                  ].join(" ")}
                >
                  <input
                    id={`vis-${opt.id}`}
                    type="radio"
                    name="project-visibility"
                    value={opt.id}
                    checked={checked}
                    disabled={disabled}
                    onChange={() => setVisibility(opt.id)}
                    className="mt-1 h-4 w-4 shrink-0"
                  />
                  <span className="min-w-0 flex-1">
                    <span className="flex flex-wrap items-center gap-2">
                      <span className="text-sm font-semibold text-ink-primary">
                        {opt.label}
                      </span>
                      {gatedByPlan ? (
                        <Badge tone="warning">Creator plan+</Badge>
                      ) : null}
                    </span>
                    <span className="mt-0.5 block text-xs text-ink-secondary">
                      {opt.description}
                    </span>
                  </span>
                </label>
              );
            })}
          </fieldset>

          {visibility === "password" ? (
            <div className="mt-4">
              <Input
                id="settings-access-password"
                type="password"
                label="Access password"
                value={accessPassword}
                disabled={!canEdit}
                placeholder={
                  project.hasAccessPassword
                    ? "Enter new password to replace"
                    : "Set visitor password (min 4 chars)"
                }
                helperText={
                  project.hasAccessPassword
                    ? "A password is already saved. Leave blank to keep it."
                    : "Required when password protection is enabled."
                }
                onChange={(e) => setAccessPassword(e.target.value)}
              />
            </div>
          ) : null}

          <div className="mt-4 space-y-2">
            <label
              htmlFor="settings-allow-embed"
              className="flex min-h-11 cursor-pointer items-center gap-3 text-sm font-medium text-ink-primary"
            >
              <input
                id="settings-allow-embed"
                type="checkbox"
                checked={allowEmbed}
                disabled={!canEdit}
                onChange={(e) => setAllowEmbed(e.target.checked)}
                className="h-4 w-4 shrink-0"
              />
              <span className="min-w-0 break-words [overflow-wrap:anywhere]">
                Allow iframe embeds (<span className="font-mono text-xs">/embed/{slugDisplay}</span>)
              </span>
            </label>

            <label
              htmlFor="settings-allow-fork"
              className="flex min-h-11 cursor-pointer items-center gap-3 text-sm font-medium text-ink-primary"
            >
              <input
                id="settings-allow-fork"
                type="checkbox"
                checked={allowFork}
                disabled={!canEdit}
                onChange={(e) => setAllowFork(e.target.checked)}
                className="h-4 w-4 shrink-0"
              />
              <span className="min-w-0 break-words [overflow-wrap:anywhere]">
                Allow community fork and remix
              </span>
            </label>
          </div>
        </div>

        <div className="pt-2">
          <Button
            type="submit"
            variant="primary"
            size="md"
            loading={saving}
            disabled={!canEdit}
          >
            <span className="inline-flex items-center gap-1.5">
              <Save className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>Save settings</span>
            </span>
          </Button>
        </div>
      </form>

      {/* Project actions */}
      <div className="mt-6 border-t border-line-hairline pt-5">
        <h3 className="mb-3 font-display text-base font-semibold text-ink-primary">
          Project actions
        </h3>
        <p className="mb-3 text-xs text-ink-secondary">
          Clone all scenes, branching choices, and characters into a fresh draft
          in this workspace.
        </p>
        <Button
          variant="secondary"
          size="md"
          loading={duplicating}
          disabled={!canEdit}
          onClick={handleDuplicate}
        >
          <span className="inline-flex items-center gap-1.5">
            <Copy className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>Duplicate project</span>
          </span>
        </Button>
      </div>
    </div>
  );
}
