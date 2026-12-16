"use client";

import { useState } from "react";
import { ArrowDown, ArrowUp, Plus, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { getTimeOfDayLabel, getWorldPackLabel } from "@/lib/anime-art/palettes";
import type { StudioSceneDTO } from "./types";

export interface SceneTimelineRailProps {
  scenes: StudioSceneDTO[];
  activeSceneId: string | null;
  canEdit: boolean;
  addingScene: boolean;
  reordering: boolean;
  deletingSceneId: string | null;
  onSelectScene: (sceneId: string) => void;
  onAddScene: () => void;
  onMoveScene: (sceneId: string, direction: "up" | "down") => void;
  onDeleteScene: (sceneId: string) => void;
}

export function SceneTimelineRail({
  scenes,
  activeSceneId,
  canEdit,
  addingScene,
  reordering,
  deletingSceneId,
  onSelectScene,
  onAddScene,
  onMoveScene,
  onDeleteScene,
}: SceneTimelineRailProps) {
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  return (
    <aside
      aria-label="Scene timeline"
      className="flex min-w-0 flex-col border-b border-line-hairline bg-paper-elevated lg:overflow-hidden lg:border-b-0 lg:border-r"
    >
      <div className="flex items-center justify-between gap-2 border-b border-line-hairline px-4 py-3">
        <h2 className="font-display text-lg font-semibold text-ink-primary">
          Scenes{" "}
          <span className="font-sans text-xs font-semibold tabular-nums text-ink-secondary">
            ({scenes.length})
          </span>
        </h2>

        <Button
          variant="secondary"
          size="sm"
          disabled={!canEdit}
          loading={addingScene}
          onClick={onAddScene}
        >
          <span className="inline-flex items-center gap-1.5">
            <Plus className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>Add scene</span>
          </span>
        </Button>
      </div>

      {scenes.length === 0 ? (
        <div className="px-4 py-6 text-sm text-ink-secondary">
          No scenes yet. Add your first scene to start directing this showcase.
        </div>
      ) : (
        <ol className="max-h-56 divide-y divide-line-hairline overflow-y-auto lg:max-h-none lg:flex-1">
          {scenes.map((scene, index) => {
            const isActive = scene.id === activeSceneId;
            const isConfirming = confirmDeleteId === scene.id;
            const isDeleting = deletingSceneId === scene.id;

            return (
              <li
                key={scene.id}
                className={[
                  "min-w-0 transition-colors duration-150 ease-editorial",
                  isActive
                    ? "bg-aizome-soft"
                    : "bg-paper-elevated hover:bg-paper-subtle",
                ].join(" ")}
              >
                <button
                  type="button"
                  onClick={() => onSelectScene(scene.id)}
                  aria-current={isActive ? "step" : undefined}
                  className="block w-full min-w-0 px-4 py-3 text-left focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-aizome"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span
                      className={[
                        "text-xs font-semibold tabular-nums",
                        isActive ? "text-aizome-hover" : "text-ink-secondary",
                      ].join(" ")}
                    >
                      Scene {index + 1}
                    </span>
                    <span
                      className={[
                        "text-xs tabular-nums",
                        isActive ? "text-aizome-hover" : "text-ink-secondary",
                      ].join(" ")}
                    >
                      {scene.choices.length}{" "}
                      {scene.choices.length === 1 ? "choice" : "choices"}
                    </span>
                  </div>

                  <p
                    className={[
                      "mt-1 truncate text-sm font-semibold",
                      isActive ? "text-aizome" : "text-ink-primary",
                    ].join(" ")}
                  >
                    {scene.title}
                  </p>

                  <p
                    className={[
                      "mt-0.5 truncate text-xs",
                      isActive ? "text-aizome-hover" : "text-ink-secondary",
                    ].join(" ")}
                  >
                    {getWorldPackLabel(scene.worldPack)} ·{" "}
                    {getTimeOfDayLabel(scene.timeOfDay)}
                  </p>
                </button>

                {canEdit && !isConfirming ? (
                  <div className="flex items-center justify-end gap-1 px-3 pb-2.5">
                    <button
                      type="button"
                      disabled={index === 0 || reordering}
                      onClick={() => onMoveScene(scene.id, "up")}
                      aria-label={`Move ${scene.title} up`}
                      className={[
                        "inline-flex min-h-10 min-w-10 items-center justify-center rounded-md transition-colors duration-150 ease-editorial disabled:cursor-not-allowed disabled:opacity-40 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-aizome",
                        isActive
                          ? "text-aizome hover:bg-paper-elevated"
                          : "text-ink-secondary hover:bg-paper-subtle hover:text-ink-primary",
                      ].join(" ")}
                    >
                      <ArrowUp className="h-4 w-4" aria-hidden="true" />
                    </button>

                    <button
                      type="button"
                      disabled={index === scenes.length - 1 || reordering}
                      onClick={() => onMoveScene(scene.id, "down")}
                      aria-label={`Move ${scene.title} down`}
                      className={[
                        "inline-flex min-h-10 min-w-10 items-center justify-center rounded-md transition-colors duration-150 ease-editorial disabled:cursor-not-allowed disabled:opacity-40 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-aizome",
                        isActive
                          ? "text-aizome hover:bg-paper-elevated"
                          : "text-ink-secondary hover:bg-paper-subtle hover:text-ink-primary",
                      ].join(" ")}
                    >
                      <ArrowDown className="h-4 w-4" aria-hidden="true" />
                    </button>

                    <button
                      type="button"
                      disabled={reordering}
                      onClick={() => setConfirmDeleteId(scene.id)}
                      aria-label={`Delete ${scene.title}`}
                      className={[
                        "inline-flex min-h-10 min-w-10 items-center justify-center rounded-md transition-colors duration-150 ease-editorial disabled:cursor-not-allowed disabled:opacity-40 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-aizome",
                        isActive
                          ? "text-aizome hover:bg-status-danger-soft hover:text-status-danger"
                          : "text-ink-secondary hover:bg-status-danger-soft hover:text-status-danger",
                      ].join(" ")}
                    >
                      <Trash2 className="h-4 w-4" aria-hidden="true" />
                    </button>
                  </div>
                ) : null}

                {canEdit && isConfirming ? (
                  <div className="min-w-0 space-y-2 bg-status-danger-soft px-4 py-3">
                    <p className="min-w-0 break-words [overflow-wrap:anywhere] text-xs font-semibold text-status-danger">
                      Delete &ldquo;{scene.title}&rdquo;? Linked choices will reset.
                    </p>
                    <div className="flex flex-wrap items-center gap-2">
                      <Button
                        variant="danger"
                        size="sm"
                        loading={isDeleting}
                        onClick={() => {
                          setConfirmDeleteId(null);
                          onDeleteScene(scene.id);
                        }}
                      >
                        Confirm delete
                      </Button>
                      <Button
                        variant="secondary"
                        size="sm"
                        disabled={isDeleting}
                        onClick={() => setConfirmDeleteId(null)}
                      >
                        Cancel
                      </Button>
                    </div>
                  </div>
                ) : null}
              </li>
            );
          })}
        </ol>
      )}
    </aside>
  );
}
