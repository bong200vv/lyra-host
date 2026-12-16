"use client";

import type { RefObject } from "react";
import { ArrowLeft, BookOpen, RotateCcw } from "lucide-react";
import { AnimeStage } from "@/components/anime";
import { Button } from "@/components/ui/Button";
import {
  getAtmosphereLabel,
  getTimeOfDayLabel,
  getWorldPackLabel,
} from "@/lib/anime-art/palettes";
import type { SceneChoice } from "@/lib/types";
import type {
  StageMode,
  StudioCharacterDTO,
  StudioSceneDTO,
} from "./types";

export interface StudioStagePaneProps {
  displayScene: StudioSceneDTO | null;
  displaySceneIndex: number;
  totalScenes: number;
  speakerCharacter: StudioCharacterDTO | null;
  coverAccent: string;
  stageMode: StageMode;
  characterCount: number;
  canStepBack: boolean;
  hasNextScene: boolean;
  codexTriggerRef: RefObject<HTMLButtonElement | null>;
  onOpenCodex: () => void;
  onChoiceSelect: (choice: SceneChoice) => void;
  onAdvancePlay: () => void;
  onPlayBack: () => void;
  onPlayRestart: () => void;
}

export function StudioStagePane({
  displayScene,
  displaySceneIndex,
  totalScenes,
  speakerCharacter,
  coverAccent,
  stageMode,
  characterCount,
  canStepBack,
  hasNextScene,
  codexTriggerRef,
  onOpenCodex,
  onChoiceSelect,
  onAdvancePlay,
  onPlayBack,
  onPlayRestart,
}: StudioStagePaneProps) {
  return (
    <section
      aria-label="Live anime stage"
      className="min-w-0 bg-paper-ground px-4 py-4 lg:overflow-y-auto lg:px-6 lg:py-5"
    >
      {/* Top utility strip */}
      <div className="mb-3 flex min-w-0 flex-wrap items-center justify-between gap-2">
        <div className="min-w-0 max-w-full">
          <h2 className="truncate font-display text-lg font-semibold text-ink-primary">
            {displayScene ? displayScene.title : "No scene selected"}
          </h2>
          <p className="text-xs font-medium tabular-nums text-ink-secondary">
            {displayScene && totalScenes > 0
              ? `Cut ${displaySceneIndex + 1} of ${totalScenes} · ${
                  stageMode === "play" ? "Play mode" : "Edit mode"
                }`
              : "Add a scene in the timeline to begin directing"}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {stageMode === "play" && canStepBack ? (
            <Button variant="secondary" size="sm" onClick={onPlayBack}>
              <span className="inline-flex items-center gap-1.5">
                <ArrowLeft className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span>Back</span>
              </span>
            </Button>
          ) : null}

          {stageMode === "play" && totalScenes > 0 ? (
            <Button variant="secondary" size="sm" onClick={onPlayRestart}>
              <span className="inline-flex items-center gap-1.5">
                <RotateCcw className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span>Restart</span>
              </span>
            </Button>
          ) : null}

          <Button
            ref={codexTriggerRef}
            variant="secondary"
            size="sm"
            onClick={onOpenCodex}
          >
            <span className="inline-flex items-center gap-1.5">
              <BookOpen className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span className="tabular-nums">
                Character Codex ({characterCount})
              </span>
            </span>
          </Button>
        </div>
      </div>

      {/* Single Darkroom Lightbox mounted directly on bg-paper-ground (ZERO nested card wrapper!) */}
      {displayScene ? (
        <AnimeStage
          scene={displayScene}
          character={speakerCharacter}
          accentColor={coverAccent}
          interactive={stageMode === "play"}
          showCameraNote={stageMode === "edit"}
          sceneIndex={displaySceneIndex >= 0 ? displaySceneIndex : undefined}
          totalScenes={totalScenes}
          onChoiceSelect={onChoiceSelect}
          onAdvance={stageMode === "play" ? onAdvancePlay : undefined}
          advanceLabel={
            hasNextScene ? "Continue to next scene" : "Restart from Scene 1"
          }
        />
      ) : (
        <div className="rounded-lg border border-stage-border bg-stage-ground px-6 py-16 text-center text-stage-ink shadow-stage">
          <p className="font-display text-lg font-semibold">
            Stage ready for Cut 1
          </p>
          <p className="mt-2 text-sm text-stage-muted">
            Create a scene from the left rail to preview cel backdrops,
            character portraits, and dialogue choices.
          </p>
        </div>
      )}

      {/* Compact director summary below stage in Edit Mode (hairline separated, zero card box) */}
      {displayScene && stageMode === "edit" ? (
        <dl className="mt-4 flex min-w-0 flex-wrap gap-x-5 gap-y-1.5 border-t border-line-hairline pt-3 text-xs text-ink-secondary tabular-nums">
          <div className="flex min-w-0 items-center gap-1.5">
            <dt className="shrink-0 font-semibold text-ink-primary">World:</dt>
            <dd className="min-w-0 break-words [overflow-wrap:anywhere]">
              {getWorldPackLabel(displayScene.worldPack)}
            </dd>
          </div>
          <div className="flex min-w-0 items-center gap-1.5">
            <dt className="shrink-0 font-semibold text-ink-primary">
              Lighting:
            </dt>
            <dd className="min-w-0 break-words [overflow-wrap:anywhere]">
              {getTimeOfDayLabel(displayScene.timeOfDay)}
            </dd>
          </div>
          <div className="flex min-w-0 items-center gap-1.5">
            <dt className="shrink-0 font-semibold text-ink-primary">
              Atmosphere:
            </dt>
            <dd className="min-w-0 break-words [overflow-wrap:anywhere]">
              {getAtmosphereLabel(displayScene.atmosphere)}
            </dd>
          </div>
          <div className="flex min-w-0 items-center gap-1.5">
            <dt className="shrink-0 font-semibold text-ink-primary">
              Branches:
            </dt>
            <dd>{displayScene.choices.length}</dd>
          </div>
        </dl>
      ) : null}
    </section>
  );
}
