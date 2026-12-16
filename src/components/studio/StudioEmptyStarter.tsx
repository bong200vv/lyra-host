"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Plus } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import type { ProjectFormat, WorkspaceRole, WorldPack } from "@/lib/types";
import {
  FORMAT_OPTIONS,
  readApiErrorMessage,
  STUDIO_CONTROL_CLASSES,
  WORLD_PACK_CATALOG,
} from "./types";

export interface StudioEmptyStarterProps {
  workspaceId: string;
  workspaceName: string;
  role: WorkspaceRole;
  canEdit: boolean;
}

export function StudioEmptyStarter({
  workspaceId,
  workspaceName,
  role,
  canEdit,
}: StudioEmptyStarterProps) {
  const router = useRouter();
  const [title, setTitle] = useState("");
  const [format, setFormat] = useState<ProjectFormat>("visual_novel");
  const [worldPack, setWorldPack] = useState<WorldPack>("kyoto_shrine");
  const [creating, setCreating] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canEdit) return;
    const trimmed = title.trim();
    if (!trimmed) {
      setError("Enter a title for your first anime showcase.");
      return;
    }

    setCreating(true);
    setError(null);
    try {
      const res = await fetch("/api/projects", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          workspaceId,
          title: trimmed,
          format,
          coverWorldPack: worldPack,
          seedStarter: true,
        }),
      });
      if (!res.ok) {
        const msg = await readApiErrorMessage(res, "Failed to create project.");
        setError(msg);
        return;
      }
      const data = (await res.json()) as { project: { id: string } };
      router.push(`/studio/${data.project.id}`);
    } catch {
      setError("Network error while creating project.");
    } finally {
      setCreating(false);
    }
  };

  return (
    <section className="mx-auto max-w-xl px-4 py-14 sm:px-6">
      <div className="min-w-0 rounded-lg border border-line-hairline bg-paper-elevated p-6 shadow-sheet sm:p-8">
        <h1 className="font-display text-2xl font-bold tracking-[-0.02em] text-ink-primary sm:text-3xl">
          Start your first showcase
        </h1>
        <p className="mt-2 min-w-0 break-words [overflow-wrap:anywhere] text-base text-ink-secondary">
          Workspace <strong className="font-semibold text-ink-primary">{workspaceName}</strong>{" "}
          does not have any projects yet. Create an interactive visual novel,
          storyboard, or character codex to open the Studio.
        </p>

        {!canEdit ? (
          <p className="mt-6 min-w-0 break-words [overflow-wrap:anywhere] rounded-md bg-aizome-soft px-4 py-3 text-sm font-medium text-aizome">
            You have the <span className="capitalize">{role}</span> role in this
            workspace. Ask an editor or owner to create the first project.
          </p>
        ) : (
          <form onSubmit={handleSubmit} className="mt-6 min-w-0 space-y-4">
            {error ? (
              <p
                role="alert"
                className="min-w-0 break-words [overflow-wrap:anywhere] rounded-md bg-status-danger-soft px-3.5 py-2.5 text-sm font-medium text-status-danger"
              >
                {error}
              </p>
            ) : null}

            <Input
              id="starter-title"
              label="Showcase title"
              required
              value={title}
              maxLength={120}
              placeholder="Lanterns of the Fifth Crossing"
              onChange={(e) => setTitle(e.target.value)}
            />

            <div>
              <label
                htmlFor="starter-format"
                className="mb-1.5 block text-sm font-semibold text-ink-primary"
              >
                Format
              </label>
              <select
                id="starter-format"
                value={format}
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

            <div>
              <label
                htmlFor="starter-world-pack"
                className="mb-1.5 block text-sm font-semibold text-ink-primary"
              >
                Opening world backdrop
              </label>
              <select
                id="starter-world-pack"
                value={worldPack}
                className={STUDIO_CONTROL_CLASSES}
                onChange={(e) => setWorldPack(e.target.value as WorldPack)}
              >
                {WORLD_PACK_CATALOG.map((pack) => (
                  <option key={pack.id} value={pack.id}>
                    {pack.label}
                  </option>
                ))}
              </select>
            </div>

            <div className="pt-2">
              <Button type="submit" variant="primary" size="lg" fullWidth loading={creating}>
                <span className="inline-flex items-center gap-1.5">
                  <Plus className="h-4 w-4 shrink-0" aria-hidden="true" />
                  <span>Create showcase &amp; open Studio</span>
                </span>
              </Button>
            </div>
          </form>
        )}
      </div>
    </section>
  );
}
