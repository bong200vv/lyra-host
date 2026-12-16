"use client";

import { useEffect, useState } from "react";
import { Sparkles, Check, UserPlus } from "lucide-react";
import { CharacterAvatar } from "@/components/anime";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import {
  getAtmosphereLabel,
  getTimeOfDayLabel,
  getWorldPackLabel,
} from "@/lib/anime-art/palettes";
import type {
  ArtDirectionDraft,
  CharacterConceptDraft,
  DialogueBranchesDraft,
  GenerateDraft,
  GenerateResult,
  GenerationMode,
  ProviderId,
  ProviderStatus,
  SceneScriptDraft,
} from "@/lib/providers/types";
import {
  AI_MODE_OPTIONS,
  readApiErrorMessage,
  STUDIO_CONTROL_CLASSES,
  type StudioCharacterDTO,
  type StudioNotice,
  type StudioProjectDTO,
  type StudioSceneDTO,
  type StudioWorkspaceDTO,
} from "./types";

interface ProvidersResponse {
  providers: ProviderStatus[];
  defaultProvider: ProviderId;
  credits: {
    plan: string;
    used: number;
    limit: number;
    remaining: number;
  };
}

export interface AiAssistTabProps {
  project: StudioProjectDTO;
  workspace: StudioWorkspaceDTO;
  maxAiCredits: number;
  scenes: StudioSceneDTO[];
  activeScene: StudioSceneDTO | null;
  characters: StudioCharacterDTO[];
  canEdit: boolean;
  onCreditsUpdated: (used: number) => void;
  onApplySceneScript: (draft: SceneScriptDraft) => void;
  onApplyDialogueBranches: (draft: DialogueBranchesDraft) => void;
  onApplyArtDirection: (draft: ArtDirectionDraft) => void;
  onCharacterCreatedFromAi: (character: StudioCharacterDTO) => void;
  onNotice: (notice: StudioNotice) => void;
}

export function AiAssistTab({
  project,
  workspace,
  maxAiCredits,
  scenes,
  activeScene,
  characters,
  canEdit,
  onCreditsUpdated,
  onApplySceneScript,
  onApplyDialogueBranches,
  onApplyArtDirection,
  onCharacterCreatedFromAi,
  onNotice,
}: AiAssistTabProps) {
  const [providers, setProviders] = useState<ProviderStatus[]>([]);
  const [defaultProvider, setDefaultProvider] =
    useState<ProviderId>("lyra_cel");
  const [loadingProviders, setLoadingProviders] = useState(true);
  const [creditsUsed, setCreditsUsed] = useState(workspace.aiCreditsUsed);
  const [creditsLimit, setCreditsLimit] = useState(maxAiCredits);

  const [mode, setMode] = useState<GenerationMode>("scene_script");
  const [prompt, setPrompt] = useState("");
  const [generating, setGenerating] = useState(false);
  const [addingCharacter, setAddingCharacter] = useState(false);
  const [errorState, setErrorState] = useState<{
    tone: "warning" | "danger";
    message: string;
  } | null>(null);
  const [result, setResult] = useState<GenerateResult | null>(null);

  useEffect(() => {
    let active = true;
    const loadProviders = async () => {
      try {
        const res = await fetch(
          `/api/generate/providers?workspaceId=${encodeURIComponent(workspace.id)}`,
        );
        if (!res.ok) {
          return;
        }
        const data = (await res.json()) as ProvidersResponse;
        if (!active) return;
        setProviders(data.providers);
        setDefaultProvider(data.defaultProvider);
        setCreditsUsed(data.credits.used);
        setCreditsLimit(data.credits.limit);
        onCreditsUpdated(data.credits.used);
      } catch {
        // Fallback smoothly to initial workspace state
      } finally {
        if (active) {
          setLoadingProviders(false);
        }
      }
    };
    void loadProviders();
    return () => {
      active = false;
    };
  }, [workspace.id, onCreditsUpdated]);

  const activeProviderMeta = providers.find((p) => p.id === defaultProvider);
  const activeLabel = activeProviderMeta?.name ?? "Lyra Cel Engine";
  const remaining = Math.max(0, creditsLimit - creditsUsed);
  const pct =
    creditsLimit > 0
      ? Math.min(100, Math.round((creditsUsed / creditsLimit) * 100))
      : 100;

  const progressFillClass =
    pct >= 100
      ? "bg-status-danger"
      : pct >= 80
        ? "bg-status-warning"
        : "bg-aizome";

  const selectedModeMeta =
    AI_MODE_OPTIONS.find((item) => item.id === mode) ?? AI_MODE_OPTIONS[0];

  const handleGenerate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canEdit || remaining <= 0) return;

    const trimmedPrompt = prompt.trim();
    if (trimmedPrompt.length < 3) {
      setErrorState({
        tone: "danger",
        message: "Enter at least 3 characters describing what to generate.",
      });
      return;
    }

    setGenerating(true);
    setErrorState(null);

    try {
      const res = await fetch("/api/generate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          mode,
          prompt: trimmedPrompt,
          provider: "auto",
          projectId: project.id,
          context: {
            projectTitle: project.title,
            projectFormat: project.format,
            genre: project.genre,
            sceneTitle: activeScene?.title,
            worldPack: activeScene?.worldPack ?? project.coverWorldPack,
            timeOfDay: activeScene?.timeOfDay,
            atmosphere: activeScene?.atmosphere,
            existingCharacters: characters.map((c) => ({
              id: c.id,
              name: c.name,
              role: c.role,
            })),
            existingScenes: scenes.map((s) => ({
              id: s.id,
              title: s.title,
            })),
          },
        }),
      });

      if (!res.ok) {
        const msg = await readApiErrorMessage(res, "AI generation failed.");
        setErrorState({
          tone: res.status === 402 || res.status === 429 ? "warning" : "danger",
          message: msg,
        });
        return;
      }

      const data = (await res.json()) as GenerateResult & {
        credits?: { used: number; limit: number; remaining: number };
      };
      setResult(data);
      if (data.credits) {
        setCreditsUsed(data.credits.used);
        setCreditsLimit(data.credits.limit);
        onCreditsUpdated(data.credits.used);
      }
    } catch {
      setErrorState({
        tone: "danger",
        message: "Network error while contacting the studio generator.",
      });
    } finally {
      setGenerating(false);
    }
  };

  const handleAddCharacterConcept = async (draft: CharacterConceptDraft) => {
    if (!canEdit) return;
    setAddingCharacter(true);
    setErrorState(null);
    try {
      const res = await fetch(
        `/api/projects/${encodeURIComponent(project.id)}/characters`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            name: draft.name,
            epithet: draft.epithet,
            japaneseName: draft.japaneseName,
            role: draft.role,
            bio: draft.bio,
            hairStyle: draft.hairStyle,
            hairColor: draft.hairColor,
            eyeColor: draft.eyeColor,
            accentColor: draft.accentColor,
            outfitStyle: draft.outfitStyle,
            defaultEmotion: draft.defaultEmotion,
            stats: draft.stats,
          }),
        },
      );

      if (!res.ok) {
        const msg = await readApiErrorMessage(
          res,
          "Failed to add generated character to codex.",
        );
        setErrorState({ tone: "danger", message: msg });
        return;
      }

      const data = (await res.json()) as { character: StudioCharacterDTO };
      onCharacterCreatedFromAi(data.character);
      onNotice({
        tone: "success",
        message: `Added "${data.character.name}" to Character Codex.`,
      });
    } catch {
      setErrorState({
        tone: "danger",
        message: "Network error while adding character.",
      });
    } finally {
      setAddingCharacter(false);
    }
  };

  const renderDraftPreview = (draft: GenerateDraft) => {
    if (draft.mode === "scene_script") {
      return (
        <div className="min-w-0 space-y-3 break-words [overflow-wrap:anywhere]">
          <div className="min-w-0">
            <p className="min-w-0 break-words [overflow-wrap:anywhere] text-sm font-semibold text-ink-primary">
              {draft.title}
            </p>
            <p className="mt-0.5 min-w-0 break-words [overflow-wrap:anywhere] text-xs text-ink-secondary">
              {getWorldPackLabel(draft.worldPack)} ·{" "}
              {getTimeOfDayLabel(draft.timeOfDay)} ·{" "}
              {getAtmosphereLabel(draft.atmosphere)}
            </p>
          </div>
          <p className="min-w-0 break-words [overflow-wrap:anywhere] text-sm text-ink-secondary">
            {draft.narration}
          </p>
          <p className="min-w-0 break-words [overflow-wrap:anywhere] text-sm font-medium text-ink-primary">
            {draft.speakerName}: {draft.dialogue}
          </p>
          <p className="min-w-0 break-words [overflow-wrap:anywhere] font-mono text-xs text-ink-secondary">
            Camera: {draft.cameraNote}
          </p>
          <Button
            variant="primary"
            size="md"
            fullWidth
            disabled={!canEdit || !activeScene}
            onClick={() => onApplySceneScript(draft)}
          >
            <span className="inline-flex items-center gap-1.5">
              <Check className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>Apply to current scene</span>
            </span>
          </Button>
        </div>
      );
    }

    if (draft.mode === "character_concept") {
      return (
        <div className="min-w-0 space-y-3 break-words [overflow-wrap:anywhere]">
          <div className="flex min-w-0 items-center gap-3">
            <CharacterAvatar
              character={{
                name: draft.name,
                hairStyle: draft.hairStyle,
                hairColor: draft.hairColor,
                eyeColor: draft.eyeColor,
                accentColor: draft.accentColor,
                outfitStyle: draft.outfitStyle,
                defaultEmotion: draft.defaultEmotion,
              }}
              emotion={draft.defaultEmotion}
              size="lg"
            />
            <div className="min-w-0 flex-1">
              <p className="min-w-0 break-words [overflow-wrap:anywhere] text-sm font-semibold text-ink-primary">
                {draft.name}
              </p>
              {draft.japaneseName ? (
                <p className="min-w-0 break-words [overflow-wrap:anywhere] text-xs text-ink-secondary">
                  {draft.japaneseName}
                </p>
              ) : null}
              <p className="mt-1 min-w-0 break-words [overflow-wrap:anywhere] text-xs font-medium text-aizome">
                {draft.epithet} · {draft.role}
              </p>
            </div>
          </div>
          <p className="min-w-0 break-words [overflow-wrap:anywhere] text-sm text-ink-secondary">
            {draft.bio}
          </p>
          <Button
            variant="primary"
            size="md"
            fullWidth
            loading={addingCharacter}
            disabled={!canEdit}
            onClick={() => handleAddCharacterConcept(draft)}
          >
            <span className="inline-flex items-center gap-1.5">
              <UserPlus className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>Add to Character Codex</span>
            </span>
          </Button>
        </div>
      );
    }

    if (draft.mode === "dialogue_branches") {
      return (
        <div className="min-w-0 space-y-3 break-words [overflow-wrap:anywhere]">
          <p className="min-w-0 break-words [overflow-wrap:anywhere] text-sm text-ink-secondary">
            {draft.narrationSuggestion}
          </p>
          <p className="min-w-0 break-words [overflow-wrap:anywhere] text-sm font-medium text-ink-primary">
            {draft.dialogueSuggestion}
          </p>
          <ul className="min-w-0 divide-y divide-line-hairline border-y border-line-hairline">
            {draft.choices.map((c, idx) => (
              <li
                key={`ai-ch-${idx}`}
                className="flex min-w-0 items-center justify-between gap-2 py-2 text-xs"
              >
                <span className="min-w-0 flex-1 break-words [overflow-wrap:anywhere] font-medium text-ink-primary">
                  {c.label}
                </span>
                <span className="shrink-0 capitalize text-ink-secondary">
                  {c.tone}
                </span>
              </li>
            ))}
          </ul>
          <Button
            variant="primary"
            size="md"
            fullWidth
            disabled={!canEdit || !activeScene}
            onClick={() => onApplyDialogueBranches(draft)}
          >
            <span className="inline-flex items-center gap-1.5">
              <Check className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>Append choices to scene</span>
            </span>
          </Button>
        </div>
      );
    }

    return (
      <div className="min-w-0 space-y-3 break-words [overflow-wrap:anywhere]">
        <p className="min-w-0 break-words [overflow-wrap:anywhere] text-xs font-semibold text-ink-primary">
          {getWorldPackLabel(draft.worldPack)} ·{" "}
          {getTimeOfDayLabel(draft.timeOfDay)} ·{" "}
          {getAtmosphereLabel(draft.atmosphere)}
        </p>
        <p className="min-w-0 break-words [overflow-wrap:anywhere] text-sm text-ink-secondary">
          {draft.lightingSummary}
        </p>
        <p className="min-w-0 break-words [overflow-wrap:anywhere] font-mono text-xs text-ink-secondary">
          Camera: {draft.cameraNote}
        </p>
        <ul className="min-w-0 space-y-1 text-xs text-ink-secondary">
          {draft.paletteNotes.map((note, idx) => (
            <li
              key={`note-${idx}`}
              className="min-w-0 break-words [overflow-wrap:anywhere]"
            >
              • {note}
            </li>
          ))}
        </ul>
        <Button
          variant="primary"
          size="md"
          fullWidth
          disabled={!canEdit || !activeScene}
          onClick={() => onApplyArtDirection(draft)}
        >
          <span className="inline-flex items-center gap-1.5">
            <Check className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>Apply art direction</span>
          </span>
        </Button>
      </div>
    );
  };

  return (
    <div className="min-w-0 space-y-5">
      <h2 className="font-display text-lg font-semibold text-ink-primary">
        AI Studio Assist
      </h2>

      {/* Provider & Credits tonal well (borderless, zero nested card) */}
      <div className="min-w-0 space-y-3 rounded-md bg-paper-subtle p-3.5">
        <div className="flex min-w-0 flex-wrap items-center justify-between gap-2">
          <span className="text-xs font-semibold text-ink-secondary">
            Active provider
          </span>
          <Badge
            tone="aizome"
            className="min-w-0 max-w-full whitespace-normal break-words [overflow-wrap:anywhere] leading-snug"
          >
            {loadingProviders ? "Checking..." : activeLabel}
          </Badge>
        </div>

        {providers.length > 0 ? (
          <ul className="min-w-0 space-y-1.5 border-t border-line-hairline pt-2.5 text-xs">
            {providers.map((provider) => (
              <li
                key={provider.id}
                className="flex min-w-0 items-center justify-between gap-2"
              >
                <span className="min-w-0 flex-1 break-words [overflow-wrap:anywhere] font-medium text-ink-primary">
                  {provider.name}
                </span>
                <span
                  className={[
                    "shrink-0",
                    provider.configured
                      ? "font-semibold text-status-success"
                      : "text-ink-secondary",
                  ].join(" ")}
                >
                  {provider.configured ? "Ready" : "Not configured"}
                </span>
              </li>
            ))}
          </ul>
        ) : null}

        <div className="space-y-1.5 border-t border-line-hairline pt-2.5">
          <div className="flex items-center justify-between text-xs">
            <span className="font-medium text-ink-secondary">AI credits</span>
            <span className="font-semibold tabular-nums text-ink-primary">
              {creditsUsed} / {creditsLimit}
            </span>
          </div>
          <div
            role="progressbar"
            aria-label="Workspace AI credits used"
            aria-valuenow={creditsUsed}
            aria-valuemin={0}
            aria-valuemax={creditsLimit}
            className="h-2 w-full overflow-hidden rounded-full bg-line-hairline"
          >
            <div
              className={`h-full rounded-full ${progressFillClass}`}
              style={{ width: `${pct}%` }}
            />
          </div>
          <p className="text-xs tabular-nums text-ink-secondary">
            {remaining} credits remaining on this workspace plan.
          </p>
        </div>
      </div>

      {/* Prompt & Mode Form */}
      <form onSubmit={handleGenerate} className="space-y-4">
        <div>
          <label
            htmlFor="ai-generation-mode"
            className="mb-1.5 block text-sm font-semibold text-ink-primary"
          >
            Generation mode
          </label>
          <select
            id="ai-generation-mode"
            value={mode}
            disabled={!canEdit}
            className={STUDIO_CONTROL_CLASSES}
            onChange={(e) => {
              setMode(e.target.value as GenerationMode);
              setErrorState(null);
            }}
          >
            {AI_MODE_OPTIONS.map((option) => (
              <option key={option.id} value={option.id}>
                {option.label}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label
            htmlFor="ai-creative-brief"
            className="mb-1.5 block text-sm font-semibold text-ink-primary"
          >
            Creative prompt
          </label>
          <textarea
            id="ai-creative-brief"
            rows={3}
            value={prompt}
            disabled={!canEdit}
            maxLength={1500}
            placeholder={selectedModeMeta.placeholder}
            className={STUDIO_CONTROL_CLASSES}
            onChange={(e) => setPrompt(e.target.value)}
          />
        </div>

        {errorState ? (
          <p
            role="alert"
            className={[
              "min-w-0 break-words [overflow-wrap:anywhere] rounded-md px-3 py-2.5 text-sm font-medium",
              errorState.tone === "warning"
                ? "bg-status-warning-soft text-status-warning"
                : "bg-status-danger-soft text-status-danger",
            ].join(" ")}
          >
            {errorState.message}
          </p>
        ) : null}

        <Button
          type="submit"
          variant="aizome"
          size="md"
          fullWidth
          loading={generating}
          disabled={!canEdit || remaining <= 0}
        >
          <span className="inline-flex items-center gap-1.5">
            <Sparkles className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>Generate with {activeLabel}</span>
          </span>
        </Button>
      </form>

      {/* Structured result preview */}
      {result ? (
        <div className="mt-6 min-w-0 space-y-3 border-t border-line-hairline pt-5 break-words [overflow-wrap:anywhere]">
          <div className="flex min-w-0 flex-wrap items-center justify-between gap-2">
            <h3 className="font-display text-base font-semibold text-ink-primary">
              Generated draft
            </h3>
            <Badge
              tone="aizome"
              className="min-w-0 max-w-full whitespace-normal break-words [overflow-wrap:anywhere] leading-snug"
            >
              {result.providerLabel}
            </Badge>
          </div>
          {result.fallbackUsed && result.fallbackReason ? (
            <p className="min-w-0 break-words [overflow-wrap:anywhere] rounded-md bg-status-warning-soft px-3 py-2 text-xs font-medium text-status-warning">
              {result.fallbackReason}
            </p>
          ) : null}
          {renderDraftPreview(result.draft)}
        </div>
      ) : null}
    </div>
  );
}
