import {
  ATMOSPHERE_CATALOG,
  EMOTION_CATALOG,
  HAIR_STYLE_CATALOG,
  OUTFIT_STYLE_CATALOG,
  TIME_OF_DAY_CATALOG,
  WORLD_PACK_CATALOG,
} from "@/lib/anime-art/palettes";
import type {
  Atmosphere,
  CharacterStat,
  Emotion,
  HairStyle,
  OutfitStyle,
  PlanConfig,
  PlanId,
  ProjectFormat,
  ProjectStatus,
  SceneChoice,
  SpeakerPosition,
  TimeOfDay,
  Visibility,
  WorkspaceRole,
  WorldPack,
} from "@/lib/types";
import type { BadgeTone } from "@/components/ui/Badge";

export type InspectorTabId = "scene" | "codex" | "ai" | "settings";
export type StageMode = "edit" | "play";

export interface StudioNotice {
  tone: "success" | "info" | "warning" | "danger";
  message: string;
}

export interface StudioProjectDTO {
  id: string;
  workspaceId: string;
  title: string;
  slug: string;
  tagline: string;
  description: string;
  format: ProjectFormat;
  genre: string;
  tags: string[];
  coverWorldPack: WorldPack;
  coverAccent: string;
  visibility: Visibility;
  hasAccessPassword: boolean;
  status: ProjectStatus;
  activeReleaseId: string | null;
  allowEmbed: boolean;
  allowFork: boolean;
  updatedAt: string;
}

export interface StudioSceneDTO {
  id: string;
  projectId: string;
  orderIndex: number;
  title: string;
  worldPack: WorldPack;
  timeOfDay: TimeOfDay;
  atmosphere: Atmosphere;
  speakerName: string;
  speakerCharacterId: string | null;
  speakerEmotion: Emotion;
  speakerPosition: SpeakerPosition;
  narration: string;
  dialogue: string;
  choices: SceneChoice[];
  cameraNote: string;
}

export interface StudioCharacterDTO {
  id: string;
  projectId: string;
  name: string;
  epithet: string;
  japaneseName: string;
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

export interface StudioWorkspaceDTO {
  id: string;
  name: string;
  slug: string;
  plan: PlanId;
  aiCreditsUsed: number;
  storageBytesUsed: number;
  monthlyVisitsUsed: number;
}

export interface StudioInitialData {
  project: StudioProjectDTO;
  scenes: StudioSceneDTO[];
  characters: StudioCharacterDTO[];
  workspace: StudioWorkspaceDTO;
  planConfig: PlanConfig;
  role: WorkspaceRole;
  canEdit: boolean;
  hostBaseDomain: string;
  publishEndpointReady: boolean;
}

export const FORMAT_OPTIONS: readonly {
  id: ProjectFormat;
  label: string;
  tone: BadgeTone;
}[] = [
  { id: "visual_novel", label: "Visual Novel", tone: "aizome" },
  { id: "character_codex", label: "Character Codex", tone: "vermilion" },
  { id: "storyboard", label: "Storyboard", tone: "neutral" },
  { id: "world_atlas", label: "World Atlas", tone: "aizome" },
] as const;

export const STATUS_META: Readonly<
  Record<ProjectStatus, { label: string; tone: BadgeTone }>
> = {
  draft: { label: "Draft", tone: "warning" },
  published: { label: "Published", tone: "success" },
  paused: { label: "Paused", tone: "danger" },
};

export const SPEAKER_POSITION_OPTIONS: readonly {
  id: SpeakerPosition;
  label: string;
}[] = [
  { id: "left", label: "Left" },
  { id: "center", label: "Center" },
  { id: "right", label: "Right" },
] as const;

export const VISIBILITY_OPTIONS: readonly {
  id: Visibility;
  label: string;
  description: string;
  requiresPaid: boolean;
}[] = [
  {
    id: "public",
    label: "Public",
    description: "Listed in Explore and open to everyone on your .host URL.",
    requiresPaid: false,
  },
  {
    id: "unlisted",
    label: "Unlisted",
    description: "Accessible via direct link only, hidden from Explore and search.",
    requiresPaid: false,
  },
  {
    id: "private",
    label: "Private",
    description: "Restricted strictly to authenticated members of this workspace.",
    requiresPaid: true,
  },
  {
    id: "password",
    label: "Password protected",
    description: "Visitors must enter an access password before entering the stage.",
    requiresPaid: true,
  },
  {
    id: "email_gate",
    label: "Email gate",
    description: "Captures visitor email before unlocking the interactive showcase.",
    requiresPaid: true,
  },
] as const;

export const AI_MODE_OPTIONS = [
  {
    id: "scene_script",
    label: "Scene Draft",
    placeholder:
      "Describe a scene, e.g. a tense dusk confrontation beneath the fifth torii gate before rain starts.",
  },
  {
    id: "character_concept",
    label: "Character Concept",
    placeholder:
      "Example: A sharp-eyed commuter rail courier who collects lost transit passes.",
  },
  {
    id: "dialogue_branches",
    label: "Branching Choices",
    placeholder:
      "Example: Three distinct ways to answer the archivist's offer without revealing the key.",
  },
  {
    id: "art_direction",
    label: "Art Direction",
    placeholder:
      "Example: Dramatic harbor twilight with warm lighthouse highlights and cool shadows.",
  },
] as const;

export {
  ATMOSPHERE_CATALOG,
  EMOTION_CATALOG,
  HAIR_STYLE_CATALOG,
  OUTFIT_STYLE_CATALOG,
  TIME_OF_DAY_CATALOG,
  WORLD_PACK_CATALOG,
};

export const STUDIO_CONTROL_CLASSES = [
  "min-h-11 w-full min-w-0 rounded-md border border-line-strong bg-paper-elevated px-3 py-2.5 text-base text-ink-primary",
  "placeholder:text-ink-muted",
  "focus:border-aizome focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-aizome",
  "disabled:cursor-not-allowed disabled:bg-paper-subtle disabled:opacity-60",
].join(" ");

export function getFormatMeta(format: ProjectFormat): {
  label: string;
  tone: BadgeTone;
} {
  return (
    FORMAT_OPTIONS.find((f) => f.id === format) ?? {
      label: "Visual Novel",
      tone: "aizome",
    }
  );
}

export function parseTagsJson(raw: string): string[] {
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter((v): v is string => typeof v === "string")
      .map((s) => s.trim())
      .filter(Boolean);
  } catch {
    return [];
  }
}

export function parseChoicesJson(raw: string): SceneChoice[] {
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    const out: SceneChoice[] = [];
    for (let i = 0; i < parsed.length; i += 1) {
      const item = parsed[i];
      if (!item || typeof item !== "object") continue;
      const obj = item as Record<string, unknown>;
      const label = typeof obj.label === "string" ? obj.label.trim() : "";
      if (!label) continue;
      const id =
        typeof obj.id === "string" && obj.id.trim().length > 0
          ? obj.id.trim()
          : `ch_fallback_${i}`;
      const targetSceneId =
        typeof obj.targetSceneId === "string" &&
        obj.targetSceneId.trim().length > 0
          ? obj.targetSceneId.trim()
          : null;
      out.push({ id, label, targetSceneId });
    }
    return out;
  } catch {
    return [];
  }
}

export function parseStatsJson(raw: string): CharacterStat[] {
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    const out: CharacterStat[] = [];
    for (const item of parsed) {
      if (!item || typeof item !== "object") continue;
      const obj = item as Record<string, unknown>;
      const label = typeof obj.label === "string" ? obj.label.trim() : "";
      const value =
        typeof obj.value === "number" ? obj.value : Number(obj.value);
      if (!label || !Number.isFinite(value)) continue;
      out.push({
        label,
        value: Math.max(0, Math.min(100, Math.round(value))),
      });
    }
    return out;
  } catch {
    return [];
  }
}

export async function readApiErrorMessage(
  res: Response,
  fallback: string,
): Promise<string> {
  try {
    const data = (await res.json()) as { error?: unknown };
    if (typeof data?.error === "string" && data.error.trim().length > 0) {
      return data.error;
    }
  } catch {
    // Ignore non-JSON body
  }
  return fallback;
}
