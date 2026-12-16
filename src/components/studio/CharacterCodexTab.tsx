"use client";

import { useEffect, useState } from "react";
import { Plus, Save, Trash2 } from "lucide-react";
import { CharacterAvatar } from "@/components/anime";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import type {
  CharacterStat,
  Emotion,
  HairStyle,
  OutfitStyle,
} from "@/lib/types";
import {
  EMOTION_CATALOG,
  HAIR_STYLE_CATALOG,
  OUTFIT_STYLE_CATALOG,
  readApiErrorMessage,
  STUDIO_CONTROL_CLASSES,
  type StudioCharacterDTO,
  type StudioNotice,
} from "./types";

export interface CharacterCodexTabProps {
  projectId: string;
  characters: StudioCharacterDTO[];
  selectedCharacterId: string | null;
  canEdit: boolean;
  onSelectCharacter: (characterId: string | null) => void;
  onCharacterCreated: (character: StudioCharacterDTO) => void;
  onCharacterUpdated: (character: StudioCharacterDTO) => void;
  onCharacterDeleted: (characterId: string) => void;
  onNotice: (notice: StudioNotice) => void;
}

interface CharacterDraft {
  name: string;
  japaneseName: string;
  epithet: string;
  role: string;
  bio: string;
  hairStyle: HairStyle;
  hairColor: string;
  eyeColor: string;
  accentColor: string;
  outfitStyle: OutfitStyle;
  defaultEmotion: Emotion;
  stats: CharacterStat[];
}

const HEX6_RE = /^#[0-9a-fA-F]{6}$/;

function buildEmptyDraft(): CharacterDraft {
  return {
    name: "",
    japaneseName: "",
    epithet: "",
    role: "Protagonist",
    bio: "",
    hairStyle: "short_spiky",
    hairColor: "#1f2430",
    eyeColor: "#c50516",
    accentColor: "#c50516",
    outfitStyle: "academy",
    defaultEmotion: "calm",
    stats: [
      { label: "Resolve", value: 80 },
      { label: "Insight", value: 75 },
    ],
  };
}

function toDraft(character: StudioCharacterDTO): CharacterDraft {
  return {
    name: character.name,
    japaneseName: character.japaneseName,
    epithet: character.epithet,
    role: character.role,
    bio: character.bio,
    hairStyle: character.hairStyle,
    hairColor: character.hairColor,
    eyeColor: character.eyeColor,
    accentColor: character.accentColor,
    outfitStyle: character.outfitStyle,
    defaultEmotion: character.defaultEmotion,
    stats: character.stats.map((s) => ({ ...s })),
  };
}

function safeColorInputValue(raw: string, fallback: string): string {
  return HEX6_RE.test(raw) ? raw : fallback;
}

export function CharacterCodexTab({
  projectId,
  characters,
  selectedCharacterId,
  canEdit,
  onSelectCharacter,
  onCharacterCreated,
  onCharacterUpdated,
  onCharacterDeleted,
  onNotice,
}: CharacterCodexTabProps) {
  const [isCreating, setIsCreating] = useState(characters.length === 0);
  const [draft, setDraft] = useState<CharacterDraft>(() => {
    const initial =
      characters.find((c) => c.id === selectedCharacterId) ?? characters[0];
    return initial ? toDraft(initial) : buildEmptyDraft();
  });
  const [saving, setSaving] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  useEffect(() => {
    if (isCreating) {
      return;
    }
    const found =
      characters.find((c) => c.id === selectedCharacterId) ?? characters[0];
    if (found) {
      setDraft(toDraft(found));
      setConfirmDelete(false);
      setFormError(null);
    } else {
      setIsCreating(true);
      setDraft(buildEmptyDraft());
    }
  }, [characters, selectedCharacterId, isCreating]);

  const activeCharacter = isCreating
    ? null
    : (characters.find((c) => c.id === selectedCharacterId) ??
      characters[0] ??
      null);

  const handleStartCreate = () => {
    setIsCreating(true);
    setConfirmDelete(false);
    setFormError(null);
    setDraft(buildEmptyDraft());
  };

  const handleSelectExisting = (character: StudioCharacterDTO) => {
    setIsCreating(false);
    setConfirmDelete(false);
    setFormError(null);
    onSelectCharacter(character.id);
    setDraft(toDraft(character));
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canEdit) return;

    const trimmedName = draft.name.trim();
    if (!trimmedName) {
      setFormError("Character name is required.");
      return;
    }

    setSaving(true);
    setFormError(null);

    const payload = {
      name: trimmedName,
      japaneseName: draft.japaneseName.trim(),
      epithet: draft.epithet.trim(),
      role: draft.role.trim() || "Protagonist",
      bio: draft.bio.trim(),
      hairStyle: draft.hairStyle,
      hairColor: draft.hairColor.trim(),
      eyeColor: draft.eyeColor.trim(),
      accentColor: draft.accentColor.trim(),
      outfitStyle: draft.outfitStyle,
      defaultEmotion: draft.defaultEmotion,
      stats: draft.stats
        .map((s) => ({
          label: s.label.trim(),
          value: Math.max(0, Math.min(100, Math.round(Number(s.value) || 0))),
        }))
        .filter((s) => s.label.length > 0),
    };

    try {
      const url =
        isCreating || !activeCharacter
          ? `/api/projects/${encodeURIComponent(projectId)}/characters`
          : `/api/projects/${encodeURIComponent(projectId)}/characters/${encodeURIComponent(activeCharacter.id)}`;
      const method = isCreating || !activeCharacter ? "POST" : "PATCH";

      const res = await fetch(url, {
        method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });

      if (!res.ok) {
        const msg = await readApiErrorMessage(res, "Failed to save character.");
        setFormError(msg);
        return;
      }

      const data = (await res.json()) as { character: StudioCharacterDTO };
      if (isCreating || !activeCharacter) {
        setIsCreating(false);
        onCharacterCreated(data.character);
        onNotice({
          tone: "success",
          message: `Created character "${data.character.name}".`,
        });
      } else {
        onCharacterUpdated(data.character);
        onNotice({
          tone: "success",
          message: `Saved character "${data.character.name}".`,
        });
      }
    } catch {
      setFormError("Network error while saving character.");
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async () => {
    if (!canEdit || !activeCharacter) return;
    setDeleting(true);
    setFormError(null);
    try {
      const res = await fetch(
        `/api/projects/${encodeURIComponent(projectId)}/characters/${encodeURIComponent(activeCharacter.id)}`,
        { method: "DELETE" },
      );
      if (!res.ok) {
        const msg = await readApiErrorMessage(
          res,
          "Failed to delete character.",
        );
        setFormError(msg);
        return;
      }
      setConfirmDelete(false);
      onCharacterDeleted(activeCharacter.id);
      onNotice({
        tone: "info",
        message: `Deleted character "${activeCharacter.name}".`,
      });
    } catch {
      setFormError("Network error while deleting character.");
    } finally {
      setDeleting(false);
    }
  };

  return (
    <div className="min-w-0 space-y-5">
      <div className="flex min-w-0 flex-wrap items-center justify-between gap-2">
        <h2 className="font-display text-lg font-semibold text-ink-primary">
          Character Codex
        </h2>
        <Button
          variant="secondary"
          size="sm"
          disabled={!canEdit}
          onClick={handleStartCreate}
        >
          <span className="inline-flex items-center gap-1.5">
            <Plus className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>New character</span>
          </span>
        </Button>
      </div>

      {/* Character Roster */}
      {characters.length > 0 ? (
        <ul
          aria-label="Character roster"
          className="divide-y divide-line-hairline border-y border-line-hairline"
        >
          {characters.map((ch) => {
            const isSelected = !isCreating && activeCharacter?.id === ch.id;
            return (
              <li key={ch.id}>
                <button
                  type="button"
                  onClick={() => handleSelectExisting(ch)}
                  aria-current={isSelected ? "true" : undefined}
                  className={[
                    "flex min-h-11 w-full items-center gap-3 px-3 py-2.5 text-left transition-colors duration-150 ease-editorial focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-aizome",
                    isSelected
                      ? "bg-aizome-soft text-aizome"
                      : "bg-paper-elevated text-ink-primary hover:bg-paper-subtle",
                  ].join(" ")}
                >
                  <CharacterAvatar
                    character={ch}
                    emotion={ch.defaultEmotion}
                    size="sm"
                    decorative
                  />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm font-semibold">
                      {ch.name}
                    </span>
                    <span
                      className={[
                        "block truncate text-xs",
                        isSelected ? "text-aizome-hover" : "text-ink-secondary",
                      ].join(" ")}
                    >
                      {ch.japaneseName || ch.role}
                    </span>
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
      ) : null}

      {/* Character Editor Form */}
      <form onSubmit={handleSubmit} className="min-w-0 space-y-4">
        {/* Darkroom live portrait preview strip */}
        <div className="flex min-w-0 items-center gap-4 rounded-lg bg-stage-ground p-3.5 text-stage-ink">
          <CharacterAvatar
            character={{
              name: draft.name || "Character preview",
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
            <p className="truncate font-display text-base font-semibold text-stage-ink">
              {draft.name || (isCreating ? "New character" : "Unnamed")}
            </p>
            {draft.japaneseName ? (
              <p className="truncate text-sm text-stage-muted">
                {draft.japaneseName}
              </p>
            ) : null}
            <p className="mt-1 truncate text-xs text-stage-muted">
              {draft.epithet || draft.role || "Protagonist"}
            </p>
          </div>
        </div>

        {formError ? (
          <p
            role="alert"
            className="min-w-0 break-words [overflow-wrap:anywhere] rounded-md bg-status-danger-soft px-3 py-2.5 text-sm font-medium text-status-danger"
          >
            {formError}
          </p>
        ) : null}

        <Input
          id="codex-char-name"
          label="Name"
          required
          value={draft.name}
          disabled={!canEdit}
          maxLength={80}
          placeholder="Renji Kurosawa"
          onChange={(e) =>
            setDraft((prev) => ({ ...prev, name: e.target.value }))
          }
        />

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <Input
            id="codex-char-jp-name"
            label="Japanese name"
            value={draft.japaneseName}
            disabled={!canEdit}
            maxLength={80}
            placeholder="黒澤 蓮司"
            onChange={(e) =>
              setDraft((prev) => ({ ...prev, japaneseName: e.target.value }))
            }
          />

          <Input
            id="codex-char-role"
            label="Role"
            value={draft.role}
            disabled={!canEdit}
            maxLength={60}
            placeholder="Protagonist"
            onChange={(e) =>
              setDraft((prev) => ({ ...prev, role: e.target.value }))
            }
          />
        </div>

        <Input
          id="codex-char-epithet"
          label="Epithet"
          value={draft.epithet}
          disabled={!canEdit}
          maxLength={80}
          placeholder="Lantern Archivist"
          onChange={(e) =>
            setDraft((prev) => ({ ...prev, epithet: e.target.value }))
          }
        />

        <div>
          <label
            htmlFor="codex-char-bio"
            className="mb-1.5 block text-sm font-semibold text-ink-primary"
          >
            Bio
          </label>
          <textarea
            id="codex-char-bio"
            rows={3}
            value={draft.bio}
            disabled={!canEdit}
            maxLength={2000}
            className={STUDIO_CONTROL_CLASSES}
            onChange={(e) =>
              setDraft((prev) => ({ ...prev, bio: e.target.value }))
            }
          />
        </div>

        {/* Appearance */}
        <div className="mt-6 border-t border-line-hairline pt-5">
          <h3 className="mb-3 font-display text-base font-semibold text-ink-primary">
            Appearance
          </h3>

          <div className="space-y-3.5">
            <div>
              <label
                htmlFor="codex-hair-style"
                className="mb-1.5 block text-sm font-semibold text-ink-primary"
              >
                Hair style
              </label>
              <select
                id="codex-hair-style"
                value={draft.hairStyle}
                disabled={!canEdit}
                className={STUDIO_CONTROL_CLASSES}
                onChange={(e) =>
                  setDraft((prev) => ({
                    ...prev,
                    hairStyle: e.target.value as HairStyle,
                  }))
                }
              >
                {HAIR_STYLE_CATALOG.map((item) => (
                  <option key={item.id} value={item.id}>
                    {item.label}
                  </option>
                ))}
              </select>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label
                  htmlFor="codex-outfit-style"
                  className="mb-1.5 block text-sm font-semibold text-ink-primary"
                >
                  Outfit style
                </label>
                <select
                  id="codex-outfit-style"
                  value={draft.outfitStyle}
                  disabled={!canEdit}
                  className={STUDIO_CONTROL_CLASSES}
                  onChange={(e) =>
                    setDraft((prev) => ({
                      ...prev,
                      outfitStyle: e.target.value as OutfitStyle,
                    }))
                  }
                >
                  {OUTFIT_STYLE_CATALOG.map((item) => (
                    <option key={item.id} value={item.id}>
                      {item.label}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label
                  htmlFor="codex-default-emotion"
                  className="mb-1.5 block text-sm font-semibold text-ink-primary"
                >
                  Default emotion
                </label>
                <select
                  id="codex-default-emotion"
                  value={draft.defaultEmotion}
                  disabled={!canEdit}
                  className={STUDIO_CONTROL_CLASSES}
                  onChange={(e) =>
                    setDraft((prev) => ({
                      ...prev,
                      defaultEmotion: e.target.value as Emotion,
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
            </div>

            {/* Color pickers + synced hex text inputs */}
            {(
              [
                {
                  key: "hairColor",
                  label: "Hair color",
                  fallback: "#1f2430",
                },
                {
                  key: "eyeColor",
                  label: "Eye color",
                  fallback: "#c50516",
                },
                {
                  key: "accentColor",
                  label: "Accent color",
                  fallback: "#c50516",
                },
              ] as const
            ).map(({ key, label, fallback }) => (
              <div key={key}>
                <label
                  htmlFor={`codex-${key}-hex`}
                  className="mb-1.5 block text-sm font-semibold text-ink-primary"
                >
                  {label}
                </label>
                <div className="flex items-center gap-2">
                  <input
                    type="color"
                    aria-label={`${label} picker`}
                    value={safeColorInputValue(draft[key], fallback)}
                    disabled={!canEdit}
                    onChange={(e) =>
                      setDraft((prev) => ({ ...prev, [key]: e.target.value }))
                    }
                    className="h-11 w-12 shrink-0 cursor-pointer rounded-md border border-line-strong bg-paper-elevated p-1 disabled:cursor-not-allowed disabled:opacity-60"
                  />
                  <input
                    id={`codex-${key}-hex`}
                    type="text"
                    value={draft[key]}
                    disabled={!canEdit}
                    maxLength={7}
                    placeholder={fallback}
                    onChange={(e) =>
                      setDraft((prev) => ({ ...prev, [key]: e.target.value }))
                    }
                    className={`${STUDIO_CONTROL_CLASSES} font-mono`}
                  />
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* Attributes & stats */}
        <div className="mt-6 border-t border-line-hairline pt-5">
          <div className="mb-3 flex items-center justify-between gap-2">
            <h3 className="font-display text-base font-semibold text-ink-primary">
              Attributes &amp; stats
            </h3>
            <Button
              variant="secondary"
              size="sm"
              disabled={!canEdit || draft.stats.length >= 12}
              onClick={() =>
                setDraft((prev) => ({
                  ...prev,
                  stats: [...prev.stats, { label: "Focus", value: 70 }],
                }))
              }
            >
              <span className="inline-flex items-center gap-1.5">
                <Plus className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span>Add stat</span>
              </span>
            </Button>
          </div>

          {draft.stats.length === 0 ? (
            <p className="text-xs text-ink-secondary">
              Add attributes to display stat bars in the Character Codex drawer.
            </p>
          ) : (
            <div className="divide-y divide-line-hairline border-y border-line-hairline">
              {draft.stats.map((stat, idx) => (
                <div
                  key={`stat-row-${idx}`}
                  className="flex min-w-0 flex-wrap items-end gap-2 py-3"
                >
                  <div className="min-w-0 flex-1">
                    <label
                      htmlFor={`stat-label-${idx}`}
                      className="mb-1 block text-xs font-semibold text-ink-secondary"
                    >
                      Label
                    </label>
                    <input
                      id={`stat-label-${idx}`}
                      type="text"
                      value={stat.label}
                      disabled={!canEdit}
                      maxLength={40}
                      className={STUDIO_CONTROL_CLASSES}
                      onChange={(e) =>
                        setDraft((prev) => ({
                          ...prev,
                          stats: prev.stats.map((item, i) =>
                            i === idx
                              ? { ...item, label: e.target.value }
                              : item,
                          ),
                        }))
                      }
                    />
                  </div>

                  <div className="w-24 shrink-0">
                    <label
                      htmlFor={`stat-val-${idx}`}
                      className="mb-1 block text-xs font-semibold text-ink-secondary"
                    >
                      Value
                    </label>
                    <input
                      id={`stat-val-${idx}`}
                      type="number"
                      min={0}
                      max={100}
                      value={stat.value}
                      disabled={!canEdit}
                      className={`${STUDIO_CONTROL_CLASSES} tabular-nums`}
                      onChange={(e) => {
                        const raw = Number(e.target.value);
                        const clamped = Number.isFinite(raw)
                          ? Math.max(0, Math.min(100, Math.round(raw)))
                          : 0;
                        setDraft((prev) => ({
                          ...prev,
                          stats: prev.stats.map((item, i) =>
                            i === idx ? { ...item, value: clamped } : item,
                          ),
                        }));
                      }}
                    />
                  </div>

                  {canEdit ? (
                    <button
                      type="button"
                      aria-label={`Remove stat ${stat.label || idx + 1}`}
                      onClick={() =>
                        setDraft((prev) => ({
                          ...prev,
                          stats: prev.stats.filter((_, i) => i !== idx),
                        }))
                      }
                      className="inline-flex min-h-11 min-w-11 shrink-0 items-center justify-center rounded-md border border-line-strong bg-paper-elevated text-ink-secondary transition-colors duration-150 ease-editorial hover:bg-status-danger-soft hover:text-status-danger focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-aizome"
                    >
                      <Trash2 className="h-4 w-4" aria-hidden="true" />
                    </button>
                  ) : null}
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Action bar */}
        <div className="mt-6 space-y-3 border-t border-line-hairline pt-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <Button
              type="submit"
              variant="primary"
              size="md"
              loading={saving}
              disabled={!canEdit}
            >
              <span className="inline-flex items-center gap-1.5">
                <Save className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span>
                  {isCreating || !activeCharacter
                    ? "Create character"
                    : "Save character"}
                </span>
              </span>
            </Button>

            {canEdit && !isCreating && activeCharacter && !confirmDelete ? (
              <Button
                variant="ghost"
                size="sm"
                onClick={() => setConfirmDelete(true)}
              >
                <span className="inline-flex items-center gap-1.5 text-status-danger">
                  <Trash2 className="h-4 w-4 shrink-0" aria-hidden="true" />
                  <span>Delete character</span>
                </span>
              </Button>
            ) : null}
          </div>

          {canEdit && !isCreating && activeCharacter && confirmDelete ? (
            <div className="min-w-0 space-y-2 rounded-md bg-status-danger-soft p-3.5">
              <p className="min-w-0 break-words [overflow-wrap:anywhere] text-xs font-semibold text-status-danger">
                Delete &ldquo;{activeCharacter.name}&rdquo;? Any scene using
                this portrait will clear its character link.
              </p>
              <div className="flex flex-wrap items-center gap-2">
                <Button
                  variant="danger"
                  size="sm"
                  loading={deleting}
                  onClick={handleDelete}
                >
                  Confirm delete
                </Button>
                <Button
                  variant="secondary"
                  size="sm"
                  disabled={deleting}
                  onClick={() => setConfirmDelete(false)}
                >
                  Cancel
                </Button>
              </div>
            </div>
          ) : null}
        </div>
      </form>
    </div>
  );
}
