import { CEL_ACCENT_SWATCHES, fnv1aHash32 } from "@/lib/anime-art";
import {
  ATMOSPHERES,
  EMOTIONS,
  HAIR_STYLES,
  OUTFIT_STYLES,
  SPEAKER_POSITIONS,
  TIME_OF_DAYS,
  WORLD_PACKS,
  type Atmosphere,
  type Emotion,
  type HairStyle,
  type OutfitStyle,
  type SpeakerPosition,
  type TimeOfDay,
  type WorldPack,
} from "@/lib/types";
import type {
  ArtDirectionDraft,
  CharacterConceptDraft,
  CreativeProvider,
  DialogueBranchesDraft,
  GenerateContext,
  GenerateInput,
  GenerateResult,
  SceneScriptDraft,
} from "./types";

const WORLD_KEYWORDS: ReadonlyArray<{ pack: WorldPack; terms: readonly string[] }> = [
  {
    pack: "kyoto_shrine",
    terms: ["shrine", "torii", "kyoto", "fox", "temple", "lantern", "oath", "cedar"],
  },
  {
    pack: "shibuya_rain",
    terms: ["shibuya", "rain", "tokyo", "city", "neon", "alley", "crossing", "cyber", "metro"],
  },
  {
    pack: "skyship_observatory",
    terms: ["sky", "airship", "skyship", "cloud", "compass", "brass", "wind", "observatory", "aviator"],
  },
  {
    pack: "sakura_rail",
    terms: ["sakura", "train", "rail", "station", "school", "cherry", "spring", "commuter"],
  },
  {
    pack: "astral_library",
    terms: ["library", "star", "book", "archive", "codex", "astral", "manuscript", "celestial"],
  },
  {
    pack: "coastal_hilltown",
    terms: ["coast", "sea", "beach", "lighthouse", "summer", "harbor", "kamakura", "tide", "ocean"],
  },
];

const TIME_KEYWORDS: ReadonlyArray<{ time: TimeOfDay; terms: readonly string[] }> = [
  { time: "dawn", terms: ["dawn", "sunrise", "morning", "daybreak", "first light"] },
  { time: "day", terms: ["day", "noon", "afternoon", "sunlit", "bright", "midday"] },
  { time: "dusk", terms: ["dusk", "sunset", "twilight", "evening", "amber", "golden hour"] },
  { time: "night", terms: ["night", "midnight", "moon", "stars", "nocturne", "late"] },
];

const ATMOSPHERE_KEYWORDS: ReadonlyArray<{
  atmosphere: Atmosphere;
  terms: readonly string[];
}> = [
  { atmosphere: "sakura", terms: ["sakura", "petal", "cherry", "blossom", "spring"] },
  { atmosphere: "rain", terms: ["rain", "storm", "downpour", "umbrella", "wet", "drizzle"] },
  { atmosphere: "speedlines", terms: ["chase", "duel", "sprint", "rush", "clash", "battle", "action"] },
  { atmosphere: "embers", terms: ["ember", "fire", "lantern", "forge", "flame", "hearth"] },
  { atmosphere: "starlight", terms: ["star", "astral", "constellation", "cosmos", "moon", "galaxy"] },
];

const EMOTION_KEYWORDS: ReadonlyArray<{ emotion: Emotion; terms: readonly string[] }> = [
  { emotion: "determined", terms: ["oath", "fight", "duel", "resolve", "vow", "stand", "protect"] },
  { emotion: "surprised", terms: ["shock", "sudden", "reveal", "secret", "gasp", "unexpected"] },
  { emotion: "smiling", terms: ["smile", "warm", "festival", "reunion", "summer", "cheer", "laugh"] },
  { emotion: "pensive", terms: ["memory", "farewell", "quiet", "melancholy", "rain", "loss", "remember"] },
  { emotion: "calm", terms: ["calm", "still", "serene", "watch", "observe", "archive"] },
];

const CHARACTER_PRESETS: ReadonlyArray<{
  name: string;
  japaneseName: string;
  epithet: string;
  role: string;
  hairStyle: HairStyle;
  hairColor: string;
  eyeColor: string;
  accentColor: string;
  outfitStyle: OutfitStyle;
  defaultEmotion: Emotion;
}> = [
  {
    name: "Renji Kurosawa",
    japaneseName: "黒澤 蓮司",
    epithet: "Lantern Archivist",
    role: "Protagonist",
    hairStyle: "short_spiky",
    hairColor: "#1d2433",
    eyeColor: "#c50516",
    accentColor: "#c50516",
    outfitStyle: "shrine",
    defaultEmotion: "determined",
  },
  {
    name: "Aoi Mizushima",
    japaneseName: "水島 葵",
    epithet: "Rainline Courier",
    role: "Navigator",
    hairStyle: "bob_cut",
    hairColor: "#24344d",
    eyeColor: "#1d4e89",
    accentColor: "#1d4e89",
    outfitStyle: "cyber_coat",
    defaultEmotion: "calm",
  },
  {
    name: "Hinata Fujimoto",
    japaneseName: "藤本 陽向",
    epithet: "Cloud Chart Captain",
    role: "Skyship Pilot",
    hairStyle: "ponytail",
    hairColor: "#5c3324",
    eyeColor: "#b86b2a",
    accentColor: "#b86b2a",
    outfitStyle: "aviator",
    defaultEmotion: "smiling",
  },
  {
    name: "Mio Sakuragi",
    japaneseName: "桜木 澪",
    epithet: "Last-Platform Keeper",
    role: "Deuteragonist",
    hairStyle: "long_flowing",
    hairColor: "#2a2330",
    eyeColor: "#c44d6b",
    accentColor: "#c44d6b",
    outfitStyle: "academy",
    defaultEmotion: "pensive",
  },
  {
    name: "Natsuki Shirakawa",
    japaneseName: "白川 夏希",
    epithet: "Star-Compass Scribe",
    role: "Lore Scholar",
    hairStyle: "twin_tails",
    hairColor: "#2d3b4e",
    eyeColor: "#2a6f7b",
    accentColor: "#2a6f7b",
    outfitStyle: "streetwear",
    defaultEmotion: "surprised",
  },
];

const WORLD_CAMERA_NOTES: Readonly<Record<WorldPack, string>> = {
  kyoto_shrine: "28mm low-angle push along the vermilion torii steps toward the upper lantern.",
  shibuya_rain: "35mm handheld track across wet crosswalk reflections under elevated rail lights.",
  skyship_observatory: "24mm wide crane pull past brass astrolabe rings and cumulus cloud banks.",
  sakura_rail: "50mm telephoto compression across the crossing bar as the two-car local passes.",
  astral_library: "32mm steady dolly down the rotunda aisle toward the star-compass floor inlay.",
  coastal_hilltown: "40mm seaside pan from terraced hilltown roofs to the striped cape lighthouse.",
};

const WORLD_STAGE_DESCRIPTIONS: Readonly<Record<WorldPack, string>> = {
  kyoto_shrine: "vermilion torii pillars frame the damp cedar steps",
  shibuya_rain: "wet crossing stripes mirror the vertical tower signage",
  skyship_observatory: "brass astrolabe rings turn slowly above the cumulus deck",
  sakura_rail: "cherry petals drift across the striped railway crossing bar",
  astral_library: "brass chandeliers cast steady amber pools across the vaulted stacks",
  coastal_hilltown: "salt wind sweeps over the breakwater toward the distant cape lighthouse",
};

function detectKeyword<T>(
  haystack: string,
  rules: ReadonlyArray<{ terms: readonly string[]; value: T }>,
): T | null {
  for (const rule of rules) {
    for (const term of rule.terms) {
      if (haystack.includes(term)) {
        return rule.value;
      }
    }
  }
  return null;
}

function summarizePromptFocus(prompt: string): string {
  const cleaned = prompt
    .replace(/\s+/g, " ")
    .replace(/[\r\n\t]+/g, " ")
    .trim();
  if (cleaned.length <= 72) {
    return cleaned;
  }
  const sliced = cleaned.slice(0, 72);
  const lastSpace = sliced.lastIndexOf(" ");
  return `${(lastSpace > 24 ? sliced.slice(0, lastSpace) : sliced).trim()}`;
}

function buildSceneTitle(prompt: string, worldPack: WorldPack, hash: number): string {
  const words = prompt
    .replace(/[^a-zA-Z0-9\s'-]/g, " ")
    .trim()
    .split(/\s+/)
    .filter((w) => w.length > 2)
    .slice(0, 4);

  if (words.length >= 2) {
    const title = words
      .map((w) => w.charAt(0).toUpperCase() + w.slice(1).toLowerCase())
      .join(" ");
    return title.slice(0, 80);
  }

  const fallbackTitles: Readonly<Record<WorldPack, readonly string[]>> = {
    kyoto_shrine: ["Lanterns on the Upper Steps", "Vow Beneath the Fifth Torii"],
    shibuya_rain: ["Signal Change at Crossing Four", "Umbrellas Beneath the Viaduct"],
    skyship_observatory: ["Bearing North of the Cloud Sea", "Astrolabe at High Altitude"],
    sakura_rail: ["Final Bell at Platform Two", "Petals Over the Crossing Gate"],
    astral_library: ["Marginalia in the Star Rotunda", "Unsealed Folio of the Meridian"],
    coastal_hilltown: ["Tide Bell Below the Lighthouse", "Stairway to the Harbor Wall"],
  };

  const options = fallbackTitles[worldPack];
  return options[hash % options.length];
}

function resolveVisualDirection(
  prompt: string,
  context: GenerateContext | undefined,
  hash: number,
): {
  worldPack: WorldPack;
  timeOfDay: TimeOfDay;
  atmosphere: Atmosphere;
  speakerEmotion: Emotion;
  speakerPosition: SpeakerPosition;
  accentColor: string;
} {
  const combined = `${prompt} ${context?.genre ?? ""} ${context?.projectTitle ?? ""}`.toLowerCase();

  const worldPack =
    detectKeyword(
      combined,
      WORLD_KEYWORDS.map((r) => ({ value: r.pack, terms: r.terms })),
    ) ??
    context?.worldPack ??
    WORLD_PACKS[hash % WORLD_PACKS.length];

  const timeOfDay =
    detectKeyword(
      combined,
      TIME_KEYWORDS.map((r) => ({ value: r.time, terms: r.terms })),
    ) ??
    context?.timeOfDay ??
    TIME_OF_DAYS[(hash >>> 3) % TIME_OF_DAYS.length];

  const defaultAtmosphereByPack: Readonly<Record<WorldPack, Atmosphere>> = {
    kyoto_shrine: "embers",
    shibuya_rain: "rain",
    skyship_observatory: "starlight",
    sakura_rail: "sakura",
    astral_library: "starlight",
    coastal_hilltown: "none",
  };

  const atmosphere =
    detectKeyword(
      combined,
      ATMOSPHERE_KEYWORDS.map((r) => ({ value: r.atmosphere, terms: r.terms })),
    ) ??
    context?.atmosphere ??
    defaultAtmosphereByPack[worldPack] ??
    ATMOSPHERES[(hash >>> 5) % ATMOSPHERES.length];

  const speakerEmotion =
    detectKeyword(
      combined,
      EMOTION_KEYWORDS.map((r) => ({ value: r.emotion, terms: r.terms })),
    ) ?? EMOTIONS[(hash >>> 7) % EMOTIONS.length];

  const speakerPosition = SPEAKER_POSITIONS[(hash >>> 9) % SPEAKER_POSITIONS.length];
  const accentColor = CEL_ACCENT_SWATCHES[(hash >>> 11) % CEL_ACCENT_SWATCHES.length];

  return {
    worldPack,
    timeOfDay,
    atmosphere,
    speakerEmotion,
    speakerPosition,
    accentColor,
  };
}

function pickTargetSceneId(
  context: GenerateContext | undefined,
  index: number,
): string | null {
  const scenes = context?.existingScenes ?? [];
  if (scenes.length === 0) {
    return null;
  }
  return scenes[index % scenes.length]?.id ?? null;
}

/**
 * Deterministic, zero-key built-in studio assistant (`lyra_cel`).
 * Guarantees every studio generation mode works live out-of-the-box without external keys.
 */
export class LyraCelEngineProvider implements CreativeProvider {
  readonly id = "lyra_cel" as const;
  readonly name = "Lyra Cel Engine";
  readonly model = "lyra-cel-v1";

  isConfigured(): boolean {
    return true;
  }

  async generate(input: GenerateInput): Promise<GenerateResult> {
    const seed = JSON.stringify({
      mode: input.mode,
      prompt: input.prompt.trim().toLowerCase(),
      projectTitle: input.context?.projectTitle ?? "",
      sceneTitle: input.context?.sceneTitle ?? "",
      worldPack: input.context?.worldPack ?? "",
      genre: input.context?.genre ?? "",
    });
    const hash = fnv1aHash32(seed);
    const visual = resolveVisualDirection(input.prompt, input.context, hash);
    const focus = summarizePromptFocus(input.prompt);

    if (input.mode === "scene_script") {
      const speakerName =
        input.context?.existingCharacters?.[0]?.name ||
        CHARACTER_PRESETS[hash % CHARACTER_PRESETS.length].name;
      const stageDesc = WORLD_STAGE_DESCRIPTIONS[visual.worldPack];

      const draft: SceneScriptDraft = {
        mode: "scene_script",
        title: buildSceneTitle(input.prompt, visual.worldPack, hash),
        worldPack: visual.worldPack,
        timeOfDay: visual.timeOfDay,
        atmosphere: visual.atmosphere,
        speakerName,
        speakerEmotion: visual.speakerEmotion,
        speakerPosition: visual.speakerPosition,
        narration: `At ${visual.timeOfDay}, ${stageDesc} as the scene turns toward ${focus}.`,
        dialogue: `"Hold your mark right here. If we follow ${focus}, the next beat changes everything for us."`,
        cameraNote: WORLD_CAMERA_NOTES[visual.worldPack],
        choices: [
          {
            label: "Step forward and press the question",
            targetSceneId: pickTargetSceneId(input.context, 0),
          },
          {
            label: "Pause to inspect the clue before moving",
            targetSceneId: pickTargetSceneId(input.context, 1),
          },
        ],
      };

      return {
        providerUsed: this.id,
        providerLabel: this.name,
        model: this.model,
        fallbackUsed: false,
        draft,
      };
    }

    if (input.mode === "character_concept") {
      const preset = CHARACTER_PRESETS[hash % CHARACTER_PRESETS.length];
      const outfitByPack: Readonly<Record<WorldPack, OutfitStyle>> = {
        kyoto_shrine: "shrine",
        shibuya_rain: "cyber_coat",
        skyship_observatory: "aviator",
        sakura_rail: "academy",
        astral_library: "academy",
        coastal_hilltown: "streetwear",
      };
      const outfitStyle = outfitByPack[visual.worldPack] ?? OUTFIT_STYLES[hash % OUTFIT_STYLES.length];
      const hairStyle = HAIR_STYLES[(hash >>> 4) % HAIR_STYLES.length];

      const draft: CharacterConceptDraft = {
        mode: "character_concept",
        name: preset.name,
        epithet: preset.epithet,
        japaneseName: preset.japaneseName,
        role: preset.role,
        bio: `Shaped by ${focus}, ${preset.name} keeps an annotated sketchbook of every encounter and rarely hesitates once a decision is set. Calm under pressure, they anchor the cast when loyalties fracture.`,
        hairStyle,
        hairColor: preset.hairColor,
        eyeColor: preset.eyeColor,
        accentColor: visual.accentColor,
        outfitStyle,
        defaultEmotion: visual.speakerEmotion,
        stats: [
          { label: "Resolve", value: 74 + (hash % 21) },
          { label: "Perception", value: 68 + ((hash >>> 3) % 26) },
          { label: "Composure", value: 64 + ((hash >>> 6) % 29) },
          { label: "Timing", value: 70 + ((hash >>> 9) % 24) },
        ],
      };

      return {
        providerUsed: this.id,
        providerLabel: this.name,
        model: this.model,
        fallbackUsed: false,
        draft,
      };
    }

    if (input.mode === "dialogue_branches") {
      const sceneLabel = input.context?.sceneTitle || "this turning point";
      const draft: DialogueBranchesDraft = {
        mode: "dialogue_branches",
        narrationSuggestion: `Silence settles across ${sceneLabel} as both sides weigh what ${focus} really costs.`,
        dialogueSuggestion: `"Say it plainly before the bell fades. Which path are we committing to tonight?"`,
        choices: [
          {
            label: "Commit immediately and take the lead",
            targetSceneId: pickTargetSceneId(input.context, 0),
            tone: "bold",
          },
          {
            label: "Ask what they left unsaid about the signal",
            targetSceneId: pickTargetSceneId(input.context, 1),
            tone: "inquisitive",
          },
          {
            label: "Hold position and verify the exit route first",
            targetSceneId: pickTargetSceneId(input.context, 2),
            tone: "guarded",
          },
        ],
      };

      return {
        providerUsed: this.id,
        providerLabel: this.name,
        model: this.model,
        fallbackUsed: false,
        draft,
      };
    }

    const artDraft: ArtDirectionDraft = {
      mode: "art_direction",
      worldPack: visual.worldPack,
      timeOfDay: visual.timeOfDay,
      atmosphere: visual.atmosphere,
      speakerEmotion: visual.speakerEmotion,
      speakerPosition: visual.speakerPosition,
      coverAccent: visual.accentColor,
      cameraNote: WORLD_CAMERA_NOTES[visual.worldPack],
      lightingSummary: `Frame ${focus} at ${visual.timeOfDay} with hard cel key shadows, clean sumi linework, and ${visual.atmosphere === "none" ? "clear horizon air" : `${visual.atmosphere} depth cues`}.`,
      paletteNotes: [
        `Key light: directional ${visual.timeOfDay} sky gradient balanced against crisp architectural ink contours.`,
        `Accent focal tone: ${visual.accentColor} anchored on wardrobe trim and landmark architecture.`,
        "Shadow tone: cool slate-sumi cel shadows preserving readability behind character silhouettes.",
      ],
    };

    return {
      providerUsed: this.id,
      providerLabel: this.name,
      model: this.model,
      fallbackUsed: false,
      draft: artDraft,
    };
  }
}
