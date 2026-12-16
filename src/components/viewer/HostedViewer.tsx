"use client";

import { useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ArrowLeft,
  BookOpen,
  ChevronLeft,
  ChevronRight,
  GitFork,
  Pencil,
  RotateCcw,
  Share2,
} from "lucide-react";
import { AnimeStage } from "@/components/anime";
import type { SceneChoice } from "@/lib/types";
import { ReactionsSection } from "./ReactionsSection";
import { ShareModal } from "./ShareModal";
import {
  FORMAT_LABELS,
  VISIBILITY_LABELS,
  type HostedViewerData,
} from "./types";
import { useViewerAnalytics } from "./useViewerAnalytics";
import { ViewerCodexDrawer } from "./ViewerCodexDrawer";

export interface HostedViewerProps {
  data: HostedViewerData;
}

function formatPublishedDate(iso: string): string {
  try {
    return new Intl.DateTimeFormat("en-US", {
      year: "numeric",
      month: "short",
      day: "numeric",
    }).format(new Date(iso));
  } catch {
    return iso.slice(0, 10);
  }
}

export function HostedViewer({ data }: HostedViewerProps) {
  const router = useRouter();
  const { snapshot } = data;
  const scenes = snapshot.scenes;
  const characters = snapshot.characters;

  const [activeIndex, setActiveIndex] = useState(0);
  const [history, setHistory] = useState<number[]>([]);
  const [codexOpen, setCodexOpen] = useState(false);
  const [shareOpen, setShareOpen] = useState(false);
  const [forking, setForking] = useState(false);
  const [forkError, setForkError] = useState("");

  const codexTriggerRef = useRef<HTMLButtonElement | null>(null);
  const shareTriggerRef = useRef<HTMLButtonElement | null>(null);

  const safeIndex =
    scenes.length > 0 ? Math.min(activeIndex, scenes.length - 1) : 0;
  const activeScene = scenes[safeIndex] ?? null;

  const { trackSceneView, trackChoiceClick } = useViewerAnalytics({
    projectId: data.projectId,
    slug: data.slug,
    releaseId: data.releaseId,
    mode: "viewer",
    initialSceneId: scenes[0]?.id ?? null,
  });

  const characterMap = useMemo(() => {
    const map = new Map(characters.map((c) => [c.id, c]));
    return map;
  }, [characters]);

  const speakerCharacter = useMemo(() => {
    if (!activeScene) {
      return null;
    }
    if (activeScene.speakerCharacterId) {
      return characterMap.get(activeScene.speakerCharacterId) ?? null;
    }
    return null;
  }, [activeScene, characterMap]);

  function navigateToIndex(nextIndex: number, recordHistory: boolean) {
    if (scenes.length === 0) {
      return;
    }
    const clamped = Math.max(0, Math.min(scenes.length - 1, nextIndex));
    if (clamped === safeIndex) {
      return;
    }
    if (recordHistory) {
      setHistory((prev) => [...prev.slice(-24), safeIndex]);
    }
    setActiveIndex(clamped);
    const targetScene = scenes[clamped];
    if (targetScene) {
      trackSceneView(targetScene.id);
    }
  }

  function handleChoiceSelect(choice: SceneChoice) {
    if (activeScene) {
      trackChoiceClick(activeScene.id);
    }
    if (choice.targetSceneId) {
      const targetIdx = scenes.findIndex((s) => s.id === choice.targetSceneId);
      if (targetIdx !== -1) {
        navigateToIndex(targetIdx, true);
        return;
      }
    }
    if (safeIndex + 1 < scenes.length) {
      navigateToIndex(safeIndex + 1, true);
    } else {
      navigateToIndex(0, true);
    }
  }

  function handleAdvance() {
    if (safeIndex + 1 < scenes.length) {
      navigateToIndex(safeIndex + 1, true);
    } else {
      setHistory([]);
      setActiveIndex(0);
      if (scenes[0]) {
        trackSceneView(scenes[0].id);
      }
    }
  }

  function handleBackHistory() {
    if (history.length === 0) {
      return;
    }
    const prevIndex = history[history.length - 1];
    setHistory((prev) => prev.slice(0, -1));
    setActiveIndex(prevIndex);
    const prevScene = scenes[prevIndex];
    if (prevScene) {
      trackSceneView(prevScene.id);
    }
  }

  function handleRestart() {
    setHistory([]);
    setActiveIndex(0);
    if (scenes[0]) {
      trackSceneView(scenes[0].id);
    }
  }

  async function handleForkProject() {
    if (forking) {
      return;
    }
    setForking(true);
    setForkError("");
    try {
      const res = await fetch(
        `/api/projects/${encodeURIComponent(data.projectId)}/fork`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({}),
        },
      );

      const payload = (await res.json()) as {
        project?: { id?: string };
        error?: string;
      };

      if (!res.ok || !payload.project?.id) {
        setForkError(
          payload.error ?? "Unable to fork this showcase into your workspace.",
        );
        return;
      }

      router.push(`/studio/${payload.project.id}`);
    } catch {
      setForkError("Network error while forking this showcase.");
    } finally {
      setForking(false);
    }
  }

  const author = snapshot.project.author;
  const formatLabel = FORMAT_LABELS[snapshot.project.format] ?? "Showcase";
  const visibilityLabel = VISIBILITY_LABELS[data.visibility];
  const hasNextScene = safeIndex + 1 < scenes.length;
  const publishedDate = formatPublishedDate(data.publishedAt);
  const canFork = data.visibility === "public" && data.allowFork;

  return (
    <div className="flex min-h-screen flex-col bg-stage-ground text-stage-ink">
      <a
        href="#main-content"
        className="fixed left-4 top-4 z-50 -translate-y-24 rounded-md bg-vermilion px-4 py-2 text-sm font-semibold text-paper-elevated transition-transform duration-150 ease-editorial focus:translate-y-0 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-stage-ink"
      >
        Skip to main content
      </a>

      {/* Experience Header Bar */}
      <header className="border-b border-stage-border bg-stage-surface">
        <div className="mx-auto flex max-w-5xl flex-wrap items-center justify-between gap-4 px-4 py-4 sm:px-6">
          <div className="min-w-0 flex-1">
            <h1 className="min-w-0 break-words [overflow-wrap:anywhere] font-display text-2xl font-bold leading-tight tracking-[-0.02em] text-stage-ink sm:text-3xl">
              {snapshot.project.title}
            </h1>

            <div className="mt-2 flex min-w-0 flex-wrap items-center gap-2 text-xs text-stage-muted">
              {/* Plain anchor avoids M3 Next.js Link prefetch 404 before M4 builds /u/[handle] */}
              <a
                href={`/@${encodeURIComponent(author.handle)}`}
                className="min-w-0 break-words [overflow-wrap:anywhere] font-semibold text-stage-ink hover:underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-stage-ink"
              >
                by {author.displayName} (@{author.handle})
              </a>

              <span className="inline-flex shrink-0 items-center rounded-sm border border-stage-border bg-stage-ground px-2.5 py-1 text-xs font-medium text-stage-ink">
                {formatLabel}
              </span>

              <span className="inline-flex shrink-0 items-center rounded-sm border border-stage-border bg-stage-ground px-2.5 py-1 font-mono text-xs font-medium tabular-nums text-stage-muted">
                v{data.versionNumber}
              </span>

              {data.visibility !== "public" ? (
                <span className="inline-flex shrink-0 items-center rounded-sm border border-stage-border bg-stage-ground px-2.5 py-1 text-xs font-medium text-stage-muted">
                  {visibilityLabel}
                </span>
              ) : null}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              ref={codexTriggerRef}
              type="button"
              onClick={() => setCodexOpen(true)}
              className="inline-flex min-h-11 items-center gap-2 rounded-md border border-stage-border bg-stage-ground px-3.5 py-2 text-sm font-semibold text-stage-ink transition-colors duration-150 ease-editorial hover:border-stage-muted hover:bg-stage-surface focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-stage-ink"
            >
              <BookOpen className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>
                Character Codex{" "}
                <span className="font-mono text-xs tabular-nums text-stage-muted">
                  ({characters.length})
                </span>
              </span>
            </button>

            <button
              ref={shareTriggerRef}
              type="button"
              onClick={() => setShareOpen(true)}
              className="inline-flex min-h-11 items-center gap-2 rounded-md border border-stage-border bg-stage-ground px-3.5 py-2 text-sm font-semibold text-stage-ink transition-colors duration-150 ease-editorial hover:border-stage-muted hover:bg-stage-surface focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-stage-ink"
            >
              <Share2 className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>Share</span>
            </button>

            {canFork ? (
              data.isAuthenticated ? (
                <button
                  type="button"
                  disabled={forking}
                  onClick={() => void handleForkProject()}
                  className="inline-flex min-h-11 items-center gap-2 rounded-md border border-transparent bg-vermilion px-4 py-2 text-sm font-semibold text-paper-elevated transition-colors duration-150 ease-editorial hover:bg-vermilion-hover focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-stage-ink disabled:cursor-not-allowed disabled:opacity-60"
                >
                  <GitFork className="h-4 w-4 shrink-0" aria-hidden="true" />
                  <span>{forking ? "Forking..." : "Fork / Remix"}</span>
                </button>
              ) : (
                <Link
                  href={`/login?next=${encodeURIComponent(`/s/${data.slug}`)}`}
                  className="inline-flex min-h-11 items-center gap-2 rounded-md border border-transparent bg-vermilion px-4 py-2 text-sm font-semibold text-paper-elevated transition-colors duration-150 ease-editorial hover:bg-vermilion-hover focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-stage-ink"
                >
                  <GitFork className="h-4 w-4 shrink-0" aria-hidden="true" />
                  <span>Fork / Remix</span>
                </Link>
              )
            ) : null}

            {data.isWorkspaceMember ? (
              <Link
                href={`/studio/${data.projectId}`}
                className="inline-flex min-h-11 items-center gap-2 rounded-md border border-stage-border bg-stage-ground px-3.5 py-2 text-sm font-semibold text-stage-ink transition-colors duration-150 ease-editorial hover:border-stage-muted hover:bg-stage-surface focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-stage-ink"
              >
                <Pencil className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span>Edit in Studio</span>
              </Link>
            ) : null}
          </div>
        </div>
      </header>

      {/* Main Darkroom Stage */}
      <main
        id="main-content"
        className="mx-auto w-full max-w-5xl flex-1 px-4 py-6 sm:px-6 sm:py-8"
      >
        {forkError ? (
          <p
            role="alert"
            className="mb-4 rounded-md border border-status-danger bg-status-danger-soft px-4 py-3 text-sm font-medium text-status-danger break-words [overflow-wrap:anywhere]"
          >
            {forkError}
          </p>
        ) : null}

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
            advanceLabel={
              hasNextScene ? "Continue to next scene" : "Restart from Scene 1"
            }
          />
        ) : (
          <p className="py-12 text-center text-sm text-stage-muted">
            This release snapshot does not contain playable scenes.
          </p>
        )}

        {/* Playback Controls Strip */}
        {scenes.length > 0 ? (
          <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-stage-border pt-4">
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                disabled={history.length === 0}
                onClick={handleBackHistory}
                className="inline-flex min-h-11 items-center gap-1.5 rounded-md border border-stage-border bg-stage-surface px-3.5 py-2 text-xs font-semibold text-stage-ink transition-colors duration-150 ease-editorial hover:border-stage-muted hover:bg-stage-ground focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-stage-ink disabled:cursor-not-allowed disabled:opacity-45"
              >
                <ArrowLeft className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span>Back</span>
              </button>

              <button
                type="button"
                disabled={safeIndex === 0}
                onClick={() => navigateToIndex(safeIndex - 1, true)}
                className="inline-flex min-h-11 items-center gap-1.5 rounded-md border border-stage-border bg-stage-surface px-3.5 py-2 text-xs font-semibold text-stage-ink transition-colors duration-150 ease-editorial hover:border-stage-muted hover:bg-stage-ground focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-stage-ink disabled:cursor-not-allowed disabled:opacity-45"
              >
                <ChevronLeft className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span>Previous</span>
              </button>

              <button
                type="button"
                disabled={!hasNextScene}
                onClick={() => navigateToIndex(safeIndex + 1, true)}
                className="inline-flex min-h-11 items-center gap-1.5 rounded-md border border-stage-border bg-stage-surface px-3.5 py-2 text-xs font-semibold text-stage-ink transition-colors duration-150 ease-editorial hover:border-stage-muted hover:bg-stage-ground focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-stage-ink disabled:cursor-not-allowed disabled:opacity-45"
              >
                <span>Next</span>
                <ChevronRight className="h-4 w-4 shrink-0" aria-hidden="true" />
              </button>

              <button
                type="button"
                onClick={handleRestart}
                className="inline-flex min-h-11 items-center gap-1.5 rounded-md border border-stage-border bg-stage-surface px-3.5 py-2 text-xs font-semibold text-stage-ink transition-colors duration-150 ease-editorial hover:border-stage-muted hover:bg-stage-ground focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-stage-ink"
              >
                <RotateCcw className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span>Restart</span>
              </button>
            </div>

            <span className="font-mono text-xs tabular-nums text-stage-muted">
              Scene {safeIndex + 1} of {scenes.length}
            </span>
          </div>
        ) : null}

        {/* Scene Jump Map */}
        {scenes.length > 1 ? (
          <section
            className="mt-8 border-t border-stage-border pt-6"
            aria-labelledby="scene-map-heading"
          >
            <h2
              id="scene-map-heading"
              className="font-display text-lg font-semibold text-stage-ink"
            >
              Scenes
            </h2>
            <div className="mt-3 flex flex-wrap gap-2">
              {scenes.map((scene, index) => {
                const isActive = index === safeIndex;
                return (
                  <button
                    key={scene.id}
                    type="button"
                    aria-current={isActive ? "step" : undefined}
                    onClick={() => navigateToIndex(index, true)}
                    className={[
                      "inline-flex min-h-11 max-w-full items-center gap-2 rounded-md border px-3.5 py-2 text-left text-sm font-medium transition-colors duration-150 ease-editorial focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-stage-ink",
                      isActive
                        ? "border-vermilion bg-vermilion text-paper-elevated"
                        : "border-stage-border bg-stage-surface text-stage-ink hover:border-stage-muted hover:bg-stage-ground",
                    ].join(" ")}
                  >
                    <span className="shrink-0 font-mono text-xs tabular-nums opacity-85">
                      {index + 1}.
                    </span>
                    <span className="min-w-0 break-words [overflow-wrap:anywhere]">
                      {scene.title || `Scene ${index + 1}`}
                    </span>
                  </button>
                );
              })}
            </div>
          </section>
        ) : null}

        {/* Synopsis & Tags */}
        {snapshot.project.tagline ||
        snapshot.project.description ||
        snapshot.project.tags.length > 0 ? (
          <section
            className="mt-8 border-t border-stage-border pt-6"
            aria-labelledby="about-showcase-heading"
          >
            <h2
              id="about-showcase-heading"
              className="font-display text-lg font-semibold text-stage-ink"
            >
              About this showcase
            </h2>

            {snapshot.project.tagline ? (
              <p className="mt-3 max-w-[54ch] break-words [overflow-wrap:anywhere] text-base font-medium leading-relaxed text-stage-ink">
                {snapshot.project.tagline}
              </p>
            ) : null}

            {snapshot.project.description ? (
              <p className="mt-2 max-w-[54ch] break-words [overflow-wrap:anywhere] text-sm leading-relaxed text-stage-muted sm:text-base">
                {snapshot.project.description}
              </p>
            ) : null}

            {snapshot.project.tags.length > 0 ? (
              <ul
                aria-label="Showcase tags"
                className="mt-4 flex flex-wrap gap-2"
              >
                {snapshot.project.tags.map((tag) => (
                  <li
                    key={tag}
                    className="max-w-full break-words [overflow-wrap:anywhere] rounded-sm border border-stage-border bg-stage-surface px-2.5 py-1 text-xs font-medium text-stage-muted"
                  >
                    #{tag}
                  </li>
                ))}
              </ul>
            ) : null}
          </section>
        ) : null}

        {/* Visitor Reactions */}
        <ReactionsSection
          projectId={data.projectId}
          slug={data.slug}
          initialCounts={data.initialReactions.counts}
          initialRecent={data.initialReactions.recent}
        />
      </main>

      {/* Experience Footer */}
      <footer className="mt-10 border-t border-stage-border bg-stage-surface">
        <div className="mx-auto flex max-w-5xl flex-wrap items-center justify-between gap-4 px-4 py-5 text-xs text-stage-muted sm:px-6">
          <p className="tabular-nums">
            Published {publishedDate} · Release v{data.versionNumber}
          </p>

          {data.showPlatformBadge ? (
            <Link
              href="/"
              className="inline-flex min-h-10 items-center gap-2 rounded-md border border-stage-border bg-stage-ground px-3.5 py-2 text-xs font-semibold text-stage-ink transition-colors duration-150 ease-editorial hover:border-vermilion focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-stage-ink"
            >
              Hosted on lyra.host
            </Link>
          ) : null}
        </div>
      </footer>

      <ViewerCodexDrawer
        open={codexOpen}
        characters={characters}
        returnFocusRef={codexTriggerRef}
        onClose={() => setCodexOpen(false)}
      />

      <ShareModal
        open={shareOpen}
        title={snapshot.project.title}
        slug={data.slug}
        liveUrl={data.liveUrl}
        subdomainUrl={data.subdomainUrl}
        embedUrl={data.embedUrl}
        allowEmbed={data.allowEmbed}
        returnFocusRef={shareTriggerRef}
        onClose={() => setShareOpen(false)}
      />
    </div>
  );
}
