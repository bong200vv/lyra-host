"use client";

import { useMemo, useState } from "react";
import { AnimeStage } from "@/components/anime";
import type { SceneChoice } from "@/lib/types";
import type { EmbedViewerData } from "./types";
import { useViewerAnalytics } from "./useViewerAnalytics";

export interface EmbedViewerProps {
  data: EmbedViewerData;
}

export function EmbedViewer({ data }: EmbedViewerProps) {
  const { snapshot } = data;
  const scenes = snapshot.scenes;
  const characters = snapshot.characters;
  const [activeIndex, setActiveIndex] = useState(0);

  const safeIndex =
    scenes.length > 0 ? Math.min(activeIndex, scenes.length - 1) : 0;
  const activeScene = scenes[safeIndex] ?? null;

  const { trackSceneView, trackChoiceClick } = useViewerAnalytics({
    projectId: data.projectId,
    slug: data.slug,
    releaseId: data.releaseId,
    mode: "embed",
    initialSceneId: scenes[0]?.id ?? null,
  });

  const characterMap = useMemo(
    () => new Map(characters.map((c) => [c.id, c])),
    [characters],
  );

  const speakerCharacter = useMemo(() => {
    if (!activeScene?.speakerCharacterId) {
      return null;
    }
    return characterMap.get(activeScene.speakerCharacterId) ?? null;
  }, [activeScene, characterMap]);

  function navigateToIndex(nextIndex: number) {
    if (scenes.length === 0) {
      return;
    }
    const clamped = Math.max(0, Math.min(scenes.length - 1, nextIndex));
    setActiveIndex(clamped);
    const target = scenes[clamped];
    if (target) {
      trackSceneView(target.id);
    }
  }

  function handleChoiceSelect(choice: SceneChoice) {
    if (activeScene) {
      trackChoiceClick(activeScene.id);
    }
    if (choice.targetSceneId) {
      const idx = scenes.findIndex((s) => s.id === choice.targetSceneId);
      if (idx !== -1) {
        navigateToIndex(idx);
        return;
      }
    }
    navigateToIndex(safeIndex + 1 < scenes.length ? safeIndex + 1 : 0);
  }

  function handleAdvance() {
    navigateToIndex(safeIndex + 1 < scenes.length ? safeIndex + 1 : 0);
  }

  const hasNextScene = safeIndex + 1 < scenes.length;

  return (
    <main
      id="main-content"
      className="min-h-screen w-full overflow-x-hidden bg-stage-ground p-3 text-stage-ink sm:p-4"
    >
      <h1 className="sr-only">{snapshot.project.title}</h1>

      <div className="mx-auto max-w-5xl">
        {activeScene ? (
          <AnimeStage
            scene={activeScene}
            character={speakerCharacter}
            accentColor={snapshot.project.coverAccent}
            interactive={true}
            showCameraNote={snapshot.project.format === "storyboard"}
            sceneIndex={safeIndex}
            totalScenes={scenes.length}
            onChoiceSelect={handleChoiceSelect}
            onAdvance={handleAdvance}
            advanceLabel={hasNextScene ? "Continue" : "Restart"}
          />
        ) : (
          <p className="py-10 text-center text-sm text-stage-muted">
            No playable scenes in this embedded release.
          </p>
        )}

        <footer className="mt-3 flex min-w-0 flex-wrap items-center justify-between gap-2 px-1 text-xs text-stage-muted">
          <a
            href={data.liveUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="min-w-0 truncate font-semibold text-stage-ink hover:underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-stage-ink"
          >
            {snapshot.project.title}
          </a>

          {data.showPlatformBadge ? (
            <a
              href="/"
              target="_blank"
              rel="noopener noreferrer"
              className="shrink-0 font-semibold text-stage-muted hover:text-stage-ink focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-stage-ink"
            >
              Hosted on lyra.host
            </a>
          ) : null}
        </footer>
      </div>
    </main>
  );
}
