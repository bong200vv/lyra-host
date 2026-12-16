"use client";

import { Plus, Save, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import type {
  Atmosphere,
  Emotion,
  SceneChoice,
  SpeakerPosition,
  TimeOfDay,
  WorldPack,
} from "@/lib/types";
import {
  ATMOSPHERE_CATALOG,
  EMOTION_CATALOG,
  SPEAKER_POSITION_OPTIONS,
  STUDIO_CONTROL_CLASSES,
  TIME_OF_DAY_CATALOG,
  WORLD_PACK_CATALOG,
  type StudioCharacterDTO,
  type StudioSceneDTO,
} from "./types";

export interface SceneInspectorTabProps {
  sceneDraft: StudioSceneDTO | null;
  scenes: StudioSceneDTO[];
  characters: StudioCharacterDTO[];
  canEdit: boolean;
  sceneDirty: boolean;
  savingScene: boolean;
  addingScene: boolean;
  onUpdateDraft: (updater: (prev: StudioSceneDTO) => StudioSceneDTO) => void;
  onSaveScene: () => void;
  onAddScene: () => void;
}

export function SceneInspectorTab({
  sceneDraft,
  scenes,
  characters,
  canEdit,
  sceneDirty,
  savingScene,
  addingScene,
  onUpdateDraft,
  onSaveScene,
  onAddScene,
}: SceneInspectorTabProps) {
  if (!sceneDraft) {
    return (
      <div className="min-w-0 space-y-4">
        <h2 className="font-display text-lg font-semibold text-ink-primary">
          Scene &amp; Script
        </h2>
        <p className="text-sm text-ink-secondary">
          Select a scene from the timeline or create a new scene to edit
          backdrops, characters, dialogue, and branching choices.
        </p>
        {canEdit ? (
          <Button
            variant="primary"
            size="md"
            loading={addingScene}
            onClick={onAddScene}
          >
            <span className="inline-flex items-center gap-1.5">
              <Plus className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>Add your first scene</span>
            </span>
          </Button>
        ) : null}
      </div>
    );
  }

  const handleCharacterSelect = (characterId: string) => {
    const selected = characters.find((c) => c.id === characterId) ?? null;
    onUpdateDraft((prev) => ({
      ...prev,
      speakerCharacterId: selected ? selected.id : null,
      speakerName: selected ? selected.name : prev.speakerName,
      speakerEmotion: selected ? selected.defaultEmotion : prev.speakerEmotion,
    }));
  };

  const handleAddChoice = () => {
    if (sceneDraft.choices.length >= 8) {
      return;
    }
    const newChoice: SceneChoice = {
      id: `ch_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
      label: `Choice ${sceneDraft.choices.length + 1}`,
      targetSceneId: null,
    };
    onUpdateDraft((prev) => ({
      ...prev,
      choices: [...prev.choices, newChoice],
    }));
  };

  const handleUpdateChoice = (
    choiceId: string,
    patch: Partial<Pick<SceneChoice, "label" | "targetSceneId">>,
  ) => {
    onUpdateDraft((prev) => ({
      ...prev,
      choices: prev.choices.map((c) =>
        c.id === choiceId ? { ...c, ...patch } : c,
      ),
    }));
  };

  const handleRemoveChoice = (choiceId: string) => {
    onUpdateDraft((prev) => ({
      ...prev,
      choices: prev.choices.filter((c) => c.id !== choiceId),
    }));
  };

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        if (canEdit && sceneDirty) {
          onSaveScene();
        }
      }}
      className="min-w-0 space-y-4"
    >
      <h2 className="font-display text-lg font-semibold text-ink-primary">
        Scene &amp; Script
      </h2>

      <Input
        id="scene-title-input"
        label="Scene title"
        value={sceneDraft.title}
        disabled={!canEdit}
        maxLength={120}
        onChange={(e) =>
          onUpdateDraft((prev) => ({ ...prev, title: e.target.value }))
        }
      />

      {/* Stage & mood */}
      <div className="mt-6 border-t border-line-hairline pt-5">
        <h3 className="mb-3 font-display text-base font-semibold text-ink-primary">
          Stage &amp; mood
        </h3>

        <div className="space-y-3.5">
          <div>
            <label
              htmlFor="scene-world-pack"
              className="mb-1.5 block text-sm font-semibold text-ink-primary"
            >
              World pack
            </label>
            <select
              id="scene-world-pack"
              value={sceneDraft.worldPack}
              disabled={!canEdit}
              className={STUDIO_CONTROL_CLASSES}
              onChange={(e) =>
                onUpdateDraft((prev) => ({
                  ...prev,
                  worldPack: e.target.value as WorldPack,
                }))
              }
            >
              {WORLD_PACK_CATALOG.map((pack) => (
                <option key={pack.id} value={pack.id}>
                  {pack.label}
                </option>
              ))}
            </select>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label
                htmlFor="scene-time-of-day"
                className="mb-1.5 block text-sm font-semibold text-ink-primary"
              >
                Time of day
              </label>
              <select
                id="scene-time-of-day"
                value={sceneDraft.timeOfDay}
                disabled={!canEdit}
                className={STUDIO_CONTROL_CLASSES}
                onChange={(e) =>
                  onUpdateDraft((prev) => ({
                    ...prev,
                    timeOfDay: e.target.value as TimeOfDay,
                  }))
                }
              >
                {TIME_OF_DAY_CATALOG.map((item) => (
                  <option key={item.id} value={item.id}>
                    {item.label}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label
                htmlFor="scene-atmosphere"
                className="mb-1.5 block text-sm font-semibold text-ink-primary"
              >
                Atmosphere
              </label>
              <select
                id="scene-atmosphere"
                value={sceneDraft.atmosphere}
                disabled={!canEdit}
                className={STUDIO_CONTROL_CLASSES}
                onChange={(e) =>
                  onUpdateDraft((prev) => ({
                    ...prev,
                    atmosphere: e.target.value as Atmosphere,
                  }))
                }
              >
                {ATMOSPHERE_CATALOG.map((item) => (
                  <option key={item.id} value={item.id}>
                    {item.label}
                  </option>
                ))}
              </select>
            </div>
          </div>
        </div>
      </div>

      {/* Speaker */}
      <div className="mt-6 border-t border-line-hairline pt-5">
        <h3 className="mb-3 font-display text-base font-semibold text-ink-primary">
          Speaker
        </h3>

        <div className="space-y-3.5">
          <div>
            <label
              htmlFor="scene-speaker-character"
              className="mb-1.5 block text-sm font-semibold text-ink-primary"
            >
              Character portrait
            </label>
            <select
              id="scene-speaker-character"
              value={sceneDraft.speakerCharacterId ?? ""}
              disabled={!canEdit}
              className={STUDIO_CONTROL_CLASSES}
              onChange={(e) => handleCharacterSelect(e.target.value)}
            >
              <option value="">None / Custom speaker</option>
              {characters.map((ch) => (
                <option key={ch.id} value={ch.id}>
                  {ch.name} ({ch.role})
                </option>
              ))}
            </select>
          </div>

          <Input
            id="scene-speaker-name"
            label="Speaker display name"
            value={sceneDraft.speakerName}
            disabled={!canEdit}
            maxLength={80}
            onChange={(e) =>
              onUpdateDraft((prev) => ({
                ...prev,
                speakerName: e.target.value,
              }))
            }
          />

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label
                htmlFor="scene-speaker-emotion"
                className="mb-1.5 block text-sm font-semibold text-ink-primary"
              >
                Emotion
              </label>
              <select
                id="scene-speaker-emotion"
                value={sceneDraft.speakerEmotion}
                disabled={!canEdit}
                className={STUDIO_CONTROL_CLASSES}
                onChange={(e) =>
                  onUpdateDraft((prev) => ({
                    ...prev,
                    speakerEmotion: e.target.value as Emotion,
                  }))
                }
              >
                {EMOTION_CATALOG.map((item) => (
                  <option key={item.id} value={item.id}>
                    {item.label}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label
                htmlFor="scene-speaker-position"
                className="mb-1.5 block text-sm font-semibold text-ink-primary"
              >
                Stage position
              </label>
              <select
                id="scene-speaker-position"
                value={sceneDraft.speakerPosition}
                disabled={!canEdit}
                className={STUDIO_CONTROL_CLASSES}
                onChange={(e) =>
                  onUpdateDraft((prev) => ({
                    ...prev,
                    speakerPosition: e.target.value as SpeakerPosition,
                  }))
                }
              >
                {SPEAKER_POSITION_OPTIONS.map((item) => (
                  <option key={item.id} value={item.id}>
                    {item.label}
                  </option>
                ))}
              </select>
            </div>
          </div>
        </div>
      </div>

      {/* Script & camera */}
      <div className="mt-6 border-t border-line-hairline pt-5">
        <h3 className="mb-3 font-display text-base font-semibold text-ink-primary">
          Script &amp; camera
        </h3>

        <div className="space-y-3.5">
          <div>
            <label
              htmlFor="scene-narration"
              className="mb-1.5 block text-sm font-semibold text-ink-primary"
            >
              Narration
            </label>
            <textarea
              id="scene-narration"
              rows={3}
              value={sceneDraft.narration}
              disabled={!canEdit}
              maxLength={4000}
              className={STUDIO_CONTROL_CLASSES}
              onChange={(e) =>
                onUpdateDraft((prev) => ({
                  ...prev,
                  narration: e.target.value,
                }))
              }
            />
          </div>

          <div>
            <label
              htmlFor="scene-dialogue"
              className="mb-1.5 block text-sm font-semibold text-ink-primary"
            >
              Dialogue
            </label>
            <textarea
              id="scene-dialogue"
              rows={3}
              value={sceneDraft.dialogue}
              disabled={!canEdit}
              maxLength={4000}
              className={STUDIO_CONTROL_CLASSES}
              onChange={(e) =>
                onUpdateDraft((prev) => ({
                  ...prev,
                  dialogue: e.target.value,
                }))
              }
            />
          </div>

          <div>
            <label
              htmlFor="scene-camera-note"
              className="mb-1.5 block text-sm font-semibold text-ink-primary"
            >
              Camera note
            </label>
            <textarea
              id="scene-camera-note"
              rows={2}
              value={sceneDraft.cameraNote}
              disabled={!canEdit}
              maxLength={500}
              className={STUDIO_CONTROL_CLASSES}
              onChange={(e) =>
                onUpdateDraft((prev) => ({
                  ...prev,
                  cameraNote: e.target.value,
                }))
              }
            />
          </div>
        </div>
      </div>

      {/* Branching choices */}
      <div className="mt-6 border-t border-line-hairline pt-5">
        <div className="mb-3 flex items-center justify-between gap-2">
          <h3 className="font-display text-base font-semibold text-ink-primary">
            Branching choices{" "}
            <span className="font-sans text-xs font-semibold tabular-nums text-ink-secondary">
              ({sceneDraft.choices.length}/8)
            </span>
          </h3>

          <Button
            variant="secondary"
            size="sm"
            disabled={!canEdit || sceneDraft.choices.length >= 8}
            onClick={handleAddChoice}
          >
            <span className="inline-flex items-center gap-1.5">
              <Plus className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>Add choice</span>
            </span>
          </Button>
        </div>

        {sceneDraft.choices.length === 0 ? (
          <p className="text-xs text-ink-secondary">
            Linear cut. Add choices to branch Play Mode toward another scene.
          </p>
        ) : (
          <div className="min-w-0 divide-y divide-line-hairline border-y border-line-hairline">
            {sceneDraft.choices.map((choice, idx) => (
              <div key={choice.id} className="min-w-0 space-y-2.5 py-3.5">
                <div className="flex min-w-0 items-end gap-2">
                  <div className="min-w-0 flex-1">
                    <Input
                      id={`choice-label-${choice.id}`}
                      label={`Choice ${idx + 1} label`}
                      value={choice.label}
                      disabled={!canEdit}
                      maxLength={160}
                      onChange={(e) =>
                        handleUpdateChoice(choice.id, { label: e.target.value })
                      }
                    />
                  </div>
                  {canEdit ? (
                    <button
                      type="button"
                      onClick={() => handleRemoveChoice(choice.id)}
                      aria-label={`Remove choice ${idx + 1}`}
                      className="inline-flex min-h-11 min-w-11 shrink-0 items-center justify-center rounded-md border border-line-strong bg-paper-elevated text-ink-secondary transition-colors duration-150 ease-editorial hover:bg-status-danger-soft hover:text-status-danger focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-aizome"
                    >
                      <Trash2 className="h-4 w-4" aria-hidden="true" />
                    </button>
                  ) : null}
                </div>

                <div className="min-w-0">
                  <label
                    htmlFor={`choice-target-${choice.id}`}
                    className="mb-1 block text-xs font-semibold text-ink-secondary"
                  >
                    Target scene
                  </label>
                  <select
                    id={`choice-target-${choice.id}`}
                    value={choice.targetSceneId ?? ""}
                    disabled={!canEdit}
                    className={STUDIO_CONTROL_CLASSES}
                    onChange={(e) =>
                      handleUpdateChoice(choice.id, {
                        targetSceneId: e.target.value || null,
                      })
                    }
                  >
                    <option value="">Next scene / End</option>
                    {scenes.map((target, sIdx) => (
                      <option key={target.id} value={target.id}>
                        Scene {sIdx + 1}: {target.title}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Save footer */}
      <div className="mt-6 flex flex-wrap items-center justify-between gap-3 border-t border-line-hairline pt-4">
        <span
          className={[
            "text-xs font-semibold",
            !canEdit
              ? "text-ink-secondary"
              : sceneDirty
                ? "text-status-warning"
                : "text-status-success",
          ].join(" ")}
        >
          {!canEdit
            ? "Read-only viewer role"
            : sceneDirty
              ? "Unsaved changes"
              : "All scene changes saved"}
        </span>

        <Button
          type="submit"
          variant="primary"
          size="md"
          loading={savingScene}
          disabled={!canEdit || !sceneDirty}
        >
          <span className="inline-flex items-center gap-1.5">
            <Save className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>Save scene</span>
          </span>
        </Button>
      </div>
    </form>
  );
}
