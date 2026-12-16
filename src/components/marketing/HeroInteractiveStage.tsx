"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { RotateCcw } from "lucide-react";
import { AnimeStage } from "@/components/anime/AnimeStage";
import type { SceneChoice } from "@/lib/types";
import type { HeroDemoPayload } from "./showcase-types";

export interface HeroInteractiveStageProps {
  demo: HeroDemoPayload;
  hostDomain: string;
}

export function HeroInteractiveStage({
  demo,
  hostDomain,
}: HeroInteractiveStageProps) {
  const [activeIndex, setActiveIndex] = useState(0);
  const [history, setHistory] = useState<number[]>([]);

  const { characters } = demo;
  const characterMap = useMemo(() => {
    const map = new Map<string, (typeof characters)[number]>();
    for (const ch of characters) {
      map.set(ch.id, ch);
    }
    return map;
  }, [characters]);

  const safeIndex =
    demo.scenes.length > 0
      ? Math.min(Math.max(activeIndex, 0), demo.scenes.length - 1)
      : 0;
  const activeScene = demo.scenes[safeIndex];

  if (!activeScene) {
    return null;
  }

  const speakerCharacter = activeScene.speakerCharacterId
    ? (characterMap.get(activeScene.speakerCharacterId) ?? null)
    : null;
  const hasNextScene = safeIndex < demo.scenes.length - 1;

  function handleChoiceSelect(choice: SceneChoice) {
    setHistory((prev) => [...prev, safeIndex]);
    if (choice.targetSceneId) {
      const targetIdx = demo.scenes.findIndex(
        (scene) => scene.id === choice.targetSceneId,
      );
      if (targetIdx >= 0) {
        setActiveIndex(targetIdx);
        return;
      }
    }
    setActiveIndex(hasNextScene ? safeIndex + 1 : 0);
  }

  function handleAdvance() {
    setHistory((prev) => [...prev, safeIndex]);
    setActiveIndex(hasNextScene ? safeIndex + 1 : 0);
  }

  function handleRestart() {
    setHistory([]);
    setActiveIndex(0);
  }

  return (
    <div className="min-w-0">
      <AnimeStage
        scene={activeScene}
        character={speakerCharacter}
        accentColor={demo.coverAccent}
        interactive={true}
        sceneIndex={safeIndex}
        totalScenes={demo.scenes.length}
        onChoiceSelect={handleChoiceSelect}
        onAdvance={handleAdvance}
        advanceLabel={
          hasNextScene ? "Continue to next scene" : "Replay from Scene 1"
        }
      />

      <div className="mt-3 flex min-w-0 flex-wrap items-center justify-between gap-3 text-xs text-ink-secondary">
        <div className="flex min-w-0 flex-wrap items-center gap-2">
          <span className="min-w-0 break-words [overflow-wrap:anywhere] font-semibold text-ink-primary">
            {demo.title}
          </span>
          <span aria-hidden="true">·</span>
          {demo.isFallback ? (
            <span className="font-mono text-ink-secondary">
              @{demo.authorHandle}
            </span>
          ) : (
            <Link
              href={`/@${encodeURIComponent(demo.authorHandle)}`}
              className="font-mono text-ink-secondary underline-offset-4 hover:text-ink-primary hover:underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-aizome"
            >
              @{demo.authorHandle}
            </Link>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {history.length > 0 || safeIndex > 0 ? (
            <button
              type="button"
              onClick={handleRestart}
              className="inline-flex min-h-10 items-center gap-1.5 rounded-md border border-line-strong bg-paper-elevated px-3 py-1.5 text-xs font-semibold text-ink-primary transition-colors duration-150 ease-editorial hover:bg-paper-subtle focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-aizome"
            >
              <RotateCcw className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              <span>Restart demo</span>
            </button>
          ) : null}

          {demo.slug ? (
            <Link
              href={`/s/${demo.slug}`}
              className="inline-flex min-h-10 items-center rounded-md border border-line-hairline bg-paper-subtle px-3 py-1.5 font-mono text-xs font-medium text-aizome transition-colors duration-150 ease-editorial hover:border-aizome focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-aizome"
            >
              {demo.slug}.{hostDomain}
            </Link>
          ) : null}
        </div>
      </div>
    </div>
  );
}
