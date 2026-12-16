"use client";

import { useId } from "react";
import Image from "next/image";
import { ChevronRight } from "lucide-react";
import {
  getTimeOfDayLabel,
  getWorldPackLabel,
  renderCharacterPortraitSvg,
  renderWorldBackdropSvg,
  svgToDataUri,
} from "@/lib/anime-art";
import type {
  Atmosphere,
  CharacterAppearance,
  Emotion,
  SceneChoice,
  SpeakerPosition,
  TimeOfDay,
  WorldPack,
} from "@/lib/types";
import { AtmosphereOverlay } from "./AtmosphereOverlay";
import { StageBackdropMedia } from "./StageBackdropMedia";

export interface AnimeStageScene {
  id?: string;
  title: string;
  worldPack: WorldPack;
  timeOfDay: TimeOfDay;
  atmosphere: Atmosphere;
  speakerName: string;
  speakerEmotion: Emotion;
  speakerPosition: SpeakerPosition;
  narration: string;
  dialogue: string;
  choices: SceneChoice[];
  cameraNote?: string;
}

export interface AnimeStageProps {
  scene: AnimeStageScene;
  character?: CharacterAppearance | null;
  accentColor?: string;
  interactive?: boolean;
  compact?: boolean;
  showCameraNote?: boolean;
  sceneIndex?: number;
  totalScenes?: number;
  onChoiceSelect?: (choice: SceneChoice) => void;
  onAdvance?: () => void;
  advanceLabel?: string;
  className?: string;
}

const POSITION_CLASSES: Readonly<Record<SpeakerPosition, string>> = {
  left: "left-3 sm:left-8",
  center: "left-1/2 -translate-x-1/2",
  right: "right-3 sm:right-8",
};

/**
 * Reusable Darkroom Lightbox Stage framing cel-shaded backdrops, atmosphere overlays,
 * character sprites, and structured dialogue/choices for Studio, Hosted Viewer, and Landing.
 */
export function AnimeStage({
  scene,
  character = null,
  accentColor,
  interactive = false,
  compact = false,
  showCameraNote = false,
  sceneIndex,
  totalScenes,
  onChoiceSelect,
  onAdvance,
  advanceLabel = "Continue",
  className = "",
}: AnimeStageProps) {
  const instanceId = useId();
  const sanitizedInstanceId = instanceId.replace(/[^a-zA-Z0-9_-]/g, "");
  const backdropIdPrefix = `stg${sanitizedInstanceId}`.slice(0, 25);

  const backdropSvg = renderWorldBackdropSvg(
    scene.worldPack,
    scene.timeOfDay,
    accentColor,
    { idPrefix: backdropIdPrefix },
  );
  const backdropUri = svgToDataUri(backdropSvg);

  const portraitUri = character
    ? svgToDataUri(
        renderCharacterPortraitSvg(character, scene.speakerEmotion, {
          withBackdropPlate: false,
          idPrefix: "spr",
        }),
      )
    : null;

  const worldLabel = getWorldPackLabel(scene.worldPack);
  const timeLabel = getTimeOfDayLabel(scene.timeOfDay);

  const showSceneChip =
    !compact &&
    typeof sceneIndex === "number" &&
    typeof totalScenes === "number" &&
    totalScenes > 0;

  return (
    <div
      className={[
        "overflow-hidden rounded-lg border border-stage-border bg-stage-ground text-stage-ink shadow-stage",
        className,
      ]
        .filter(Boolean)
        .join(" ")}
    >
      {/* Part 1: Cel Viewport */}
      <div className="relative aspect-[16/9] w-full overflow-hidden bg-stage-ground">
        <StageBackdropMedia
          worldPack={scene.worldPack}
          timeOfDay={scene.timeOfDay}
          fallbackSvgUri={backdropUri}
          alt={`${scene.title || "Scene"}: ${worldLabel} (${timeLabel})`}
          enableVideo={!compact}
        />

        <AtmosphereOverlay atmosphere={scene.atmosphere} />

        {character && portraitUri ? (
          <div
            className={[
              "pointer-events-none absolute bottom-0 h-[82%] w-[40%] max-w-[260px]",
              POSITION_CLASSES[scene.speakerPosition] ?? POSITION_CLASSES.center,
            ].join(" ")}
          >
            <Image
              src={portraitUri}
              alt={`${character.name} (${scene.speakerEmotion})`}
              width={320}
              height={380}
              unoptimized
              className="h-full w-full object-contain object-bottom"
            />
          </div>
        ) : null}

        {showSceneChip ? (
          <div className="absolute left-3 top-3 rounded-sm border border-stage-border bg-stage-ground px-3 py-1.5 font-mono text-xs font-medium tabular-nums text-stage-ink">
            Scene {sceneIndex + 1} / {totalScenes} · {timeLabel}
          </div>
        ) : null}
      </div>

      {/* Part 2: Darkroom Dialogue & Choice Deck */}
      {!compact ? (
        <div className="min-w-0 border-t border-stage-border bg-stage-surface px-4 py-4 sm:px-6 sm:py-5">
          <div className="flex min-w-0 flex-wrap items-center justify-between gap-2">
            <div className="flex min-w-0 max-w-full flex-wrap items-center gap-2">
              {scene.speakerName ? (
                <span className="min-w-0 max-w-full break-words [overflow-wrap:anywhere] text-sm font-semibold text-stage-ink">
                  {scene.speakerName}
                </span>
              ) : null}
              <span className="inline-flex shrink-0 items-center rounded-sm border border-stage-border bg-stage-ground px-2.5 py-1 text-xs font-medium capitalize text-stage-muted">
                {scene.speakerEmotion}
              </span>
            </div>

            {scene.title ? (
              <span className="min-w-0 max-w-full truncate text-xs font-medium text-stage-muted">
                {scene.title}
              </span>
            ) : null}
          </div>

          {scene.narration ? (
            <p className="mt-3 min-w-0 max-w-[70ch] break-words [overflow-wrap:anywhere] text-sm leading-relaxed text-stage-muted">
              {scene.narration}
            </p>
          ) : null}

          {scene.dialogue ? (
            <p className="mt-2 min-w-0 max-w-[70ch] break-words [overflow-wrap:anywhere] text-base leading-relaxed text-stage-ink">
              {scene.dialogue}
            </p>
          ) : null}

          {showCameraNote && scene.cameraNote ? (
            <p className="mt-3 min-w-0 break-words [overflow-wrap:anywhere] border-t border-stage-border pt-2.5 font-mono text-xs text-stage-muted">
              Camera: {scene.cameraNote}
            </p>
          ) : null}

          {scene.choices.length > 0 ? (
            interactive ? (
              <div
                className="mt-4 space-y-2 border-t border-stage-border pt-4"
                role="group"
                aria-label="Scene choices"
              >
                {scene.choices.map((choice) => (
                  <button
                    key={choice.id}
                    type="button"
                    onClick={() => onChoiceSelect?.(choice)}
                    className="flex min-h-11 w-full items-center justify-between gap-3 rounded-md border border-stage-border bg-stage-ground px-4 py-2.5 text-left text-sm font-semibold text-stage-ink transition-colors duration-150 ease-editorial hover:border-vermilion hover:bg-vermilion hover:text-paper-elevated focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-stage-ink"
                  >
                    <span className="min-w-0 break-words [overflow-wrap:anywhere]">
                      {choice.label}
                    </span>
                    <ChevronRight
                      className="h-4 w-4 shrink-0"
                      aria-hidden="true"
                    />
                  </button>
                ))}
              </div>
            ) : (
              <ul
                aria-label="Branching choices preview"
                className="mt-4 flex min-w-0 flex-wrap gap-2 border-t border-stage-border pt-3"
              >
                {scene.choices.map((choice) => (
                  <li
                    key={choice.id}
                    className="max-w-full min-w-0 break-words [overflow-wrap:anywhere] rounded-sm border border-stage-border bg-stage-ground px-3 py-1.5 text-xs font-medium text-stage-muted"
                  >
                    {choice.label}
                  </li>
                ))}
              </ul>
            )
          ) : interactive && onAdvance ? (
            <div className="mt-4 flex justify-end border-t border-stage-border pt-4">
              <button
                type="button"
                onClick={onAdvance}
                className="inline-flex min-h-11 items-center justify-center gap-2 rounded-md border border-transparent bg-vermilion px-4 py-2.5 text-sm font-semibold text-paper-elevated transition-colors duration-150 ease-editorial hover:bg-vermilion-hover focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-stage-ink"
              >
                <span>{advanceLabel}</span>
                <ChevronRight className="h-4 w-4 shrink-0" aria-hidden="true" />
              </button>
            </div>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
