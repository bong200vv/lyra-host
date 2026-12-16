import { z } from "zod";
import { sanitizeColor } from "@/lib/anime-art/sanitize";
import {
  ATMOSPHERES,
  EMOTIONS,
  HAIR_STYLES,
  OUTFIT_STYLES,
  SPEAKER_POSITIONS,
  TIME_OF_DAYS,
  WORLD_PACKS,
} from "@/lib/types";
import {
  ProviderError,
  type GenerateContext,
  type GenerateDraft,
  type GenerationMode,
  type GenerateInput,
  type ProviderId,
} from "./types";

const STRICT_HEX_COLOR_RE = /^(?:#[0-9a-fA-F]{3}|#[0-9a-fA-F]{6})$/;

function expandShortHex(hex: string): string {
  const lower = hex.toLowerCase();
  if (lower.length === 4) {
    return `#${lower[1]}${lower[1]}${lower[2]}${lower[2]}${lower[3]}${lower[3]}`;
  }
  return lower;
}

function normalizeStrictHexColor(value: string, fallback: string): string {
  const safeFallback = STRICT_HEX_COLOR_RE.test(fallback)
    ? expandShortHex(fallback)
    : "#c50516";
  const sanitized = sanitizeColor(value, safeFallback);
  if (!STRICT_HEX_COLOR_RE.test(sanitized)) {
    return safeFallback;
  }
  return expandShortHex(sanitized);
}

const safeHexColor = (fallback: string) => {
  const normalizedFallback = STRICT_HEX_COLOR_RE.test(fallback)
    ? expandShortHex(fallback)
    : "#c50516";
  return z
    .string()
    .trim()
    .transform((val) => normalizeStrictHexColor(val, normalizedFallback))
    .catch(normalizedFallback);
};

const sceneScriptDraftSchema = z.object({
  mode: z.literal("scene_script").default("scene_script"),
  title: z.string().trim().min(1).max(120),
  worldPack: z.enum(WORLD_PACKS).catch("kyoto_shrine"),
  timeOfDay: z.enum(TIME_OF_DAYS).catch("dusk"),
  atmosphere: z.enum(ATMOSPHERES).catch("none"),
  speakerName: z.string().trim().max(80).default("Narrator"),
  speakerEmotion: z.enum(EMOTIONS).catch("calm"),
  speakerPosition: z.enum(SPEAKER_POSITIONS).catch("center"),
  narration: z.string().trim().min(1).max(2000),
  dialogue: z.string().trim().min(1).max(2000),
  cameraNote: z.string().trim().max(400).default("Medium tracking shot."),
  choices: z
    .array(
      z.object({
        label: z.string().trim().min(1).max(160),
        targetSceneId: z.string().trim().max(80).nullable().optional().default(null),
      }),
    )
    .max(6)
    .default([]),
});

const characterConceptDraftSchema = z.object({
  mode: z.literal("character_concept").default("character_concept"),
  name: z.string().trim().min(1).max(80),
  epithet: z.string().trim().max(80).default("Wanderer of Ink"),
  japaneseName: z.string().trim().max(80).default(""),
  role: z.string().trim().max(60).default("Protagonist"),
  bio: z.string().trim().min(1).max(1600),
  hairStyle: z.enum(HAIR_STYLES).catch("short_spiky"),
  hairColor: safeHexColor("#1f2430"),
  eyeColor: safeHexColor("#c50516"),
  accentColor: safeHexColor("#c50516"),
  outfitStyle: z.enum(OUTFIT_STYLES).catch("academy"),
  defaultEmotion: z.enum(EMOTIONS).catch("calm"),
  stats: z
    .array(
      z.object({
        label: z.string().trim().min(1).max(40),
        value: z.coerce.number().finite().min(0).max(100).transform((n) => Math.round(n)),
      }),
    )
    .max(8)
    .default([
      { label: "Resolve", value: 78 },
      { label: "Insight", value: 84 },
      { label: "Presence", value: 72 },
    ]),
});

const dialogueBranchesDraftSchema = z.object({
  mode: z.literal("dialogue_branches").default("dialogue_branches"),
  narrationSuggestion: z.string().trim().min(1).max(2000),
  dialogueSuggestion: z.string().trim().min(1).max(2000),
  choices: z
    .array(
      z.object({
        label: z.string().trim().min(1).max(160),
        targetSceneId: z.string().trim().max(80).nullable().optional().default(null),
        tone: z.string().trim().min(1).max(40).default("bold"),
      }),
    )
    .min(1)
    .max(6),
});

const artDirectionDraftSchema = z.object({
  mode: z.literal("art_direction").default("art_direction"),
  worldPack: z.enum(WORLD_PACKS).catch("kyoto_shrine"),
  timeOfDay: z.enum(TIME_OF_DAYS).catch("dusk"),
  atmosphere: z.enum(ATMOSPHERES).catch("none"),
  speakerEmotion: z.enum(EMOTIONS).catch("calm"),
  speakerPosition: z.enum(SPEAKER_POSITIONS).catch("center"),
  coverAccent: safeHexColor("#c50516"),
  cameraNote: z.string().trim().min(1).max(400),
  lightingSummary: z.string().trim().min(1).max(600),
  paletteNotes: z.array(z.string().trim().min(1).max(200)).min(1).max(6),
});

export function buildSystemPrompt(mode: GenerationMode): string {
  const enumReference = [
    `worldPack: ${WORLD_PACKS.join(" | ")}`,
    `timeOfDay: ${TIME_OF_DAYS.join(" | ")}`,
    `atmosphere: ${ATMOSPHERES.join(" | ")}`,
    `speakerEmotion / defaultEmotion: ${EMOTIONS.join(" | ")}`,
    `speakerPosition: ${SPEAKER_POSITIONS.join(" | ")}`,
    `hairStyle: ${HAIR_STYLES.join(" | ")}`,
    `outfitStyle: ${OUTFIT_STYLES.join(" | ")}`,
  ].join("\n");

  const shapeByMode: Record<GenerationMode, string> = {
    scene_script:
      '{"mode":"scene_script","title":"...","worldPack":"...","timeOfDay":"...","atmosphere":"...","speakerName":"...","speakerEmotion":"...","speakerPosition":"left|center|right","narration":"...","dialogue":"...","cameraNote":"...","choices":[{"label":"...","targetSceneId":null}]}',
    character_concept:
      '{"mode":"character_concept","name":"...","epithet":"...","japaneseName":"...","role":"...","bio":"...","hairStyle":"...","hairColor":"#1f2430","eyeColor":"#c50516","accentColor":"#c50516","outfitStyle":"...","defaultEmotion":"...","stats":[{"label":"Resolve","value":80}]}',
    dialogue_branches:
      '{"mode":"dialogue_branches","narrationSuggestion":"...","dialogueSuggestion":"...","choices":[{"label":"...","targetSceneId":null,"tone":"bold|inquisitive|guarded"}]}',
    art_direction:
      '{"mode":"art_direction","worldPack":"...","timeOfDay":"...","atmosphere":"...","speakerEmotion":"...","speakerPosition":"left|center|right","coverAccent":"#c50516","cameraNote":"...","lightingSummary":"...","paletteNotes":["Key light: ...","Rim light: ...","Shadow tone: ..."]}',
  };

  return [
    "You are an anime visual novel director and cel art supervisor for Lyra Studio.",
    "Return ONLY one valid JSON object matching the exact schema requested. Do not wrap in commentary.",
    `Allowed enum values:\n${enumReference}`,
    `Required JSON shape:\n${shapeByMode[mode]}`,
  ].join("\n\n");
}

export function buildUserPrompt(input: GenerateInput): string {
  const lines: string[] = [
    `Mode: ${input.mode}`,
    `Creative brief: ${input.prompt}`,
  ];

  const ctx = input.context;
  if (ctx) {
    if (ctx.projectTitle) lines.push(`Project title: ${ctx.projectTitle}`);
    if (ctx.projectFormat) lines.push(`Format: ${ctx.projectFormat}`);
    if (ctx.genre) lines.push(`Genre: ${ctx.genre}`);
    if (ctx.sceneTitle) lines.push(`Current scene: ${ctx.sceneTitle}`);
    if (ctx.worldPack) lines.push(`Current world pack: ${ctx.worldPack}`);
    if (ctx.timeOfDay) lines.push(`Current time of day: ${ctx.timeOfDay}`);
    if (ctx.atmosphere) lines.push(`Current atmosphere: ${ctx.atmosphere}`);
    if (ctx.existingCharacters && ctx.existingCharacters.length > 0) {
      lines.push(
        `Existing characters: ${ctx.existingCharacters
          .slice(0, 12)
          .map((c) => `${c.name}${c.role ? ` (${c.role})` : ""}`)
          .join(", ")}`,
      );
    }
    if (ctx.existingScenes && ctx.existingScenes.length > 0) {
      lines.push(
        `Existing scenes (valid targetSceneId values): ${ctx.existingScenes
          .slice(0, 12)
          .map((s) => `${s.id}="${s.title}"`)
          .join(", ")}`,
      );
    }
  }

  return lines.join("\n");
}

function extractJsonObjectString(rawText: string): string {
  const trimmed = rawText.trim();
  const fencedMatch = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const candidate = fencedMatch ? fencedMatch[1].trim() : trimmed;

  const firstBrace = candidate.indexOf("{");
  const lastBrace = candidate.lastIndexOf("}");
  if (firstBrace === -1 || lastBrace === -1 || lastBrace <= firstBrace) {
    throw new Error("No JSON object found in model output.");
  }
  return candidate.slice(firstBrace, lastBrace + 1);
}

/**
 * Extracts, validates, and sanitizes an LLM text output into a strongly-typed GenerateDraft.
 */
export function parseAndValidateDraft(
  mode: GenerationMode,
  rawText: string,
  provider: ProviderId,
  context?: GenerateContext,
): GenerateDraft {
  let parsedJson: unknown;
  try {
    const jsonString = extractJsonObjectString(rawText);
    parsedJson = JSON.parse(jsonString);
  } catch {
    throw new ProviderError(
      "AI provider returned malformed JSON output.",
      "PROVIDER_INVALID_OUTPUT",
      502,
      provider,
    );
  }

  if (!parsedJson || typeof parsedJson !== "object" || Array.isArray(parsedJson)) {
    throw new ProviderError(
      "AI provider returned an unexpected non-object JSON payload.",
      "PROVIDER_INVALID_OUTPUT",
      502,
      provider,
    );
  }

  const withMode = { ...(parsedJson as Record<string, unknown>), mode };
  const validSceneIds = new Set(
    (context?.existingScenes ?? []).map((scene) => scene.id),
  );

  const scrubTargetScene = (target: string | null): string | null => {
    if (!target) {
      return null;
    }
    if (validSceneIds.size === 0) {
      return null;
    }
    return validSceneIds.has(target) ? target : null;
  };

  try {
    switch (mode) {
      case "scene_script": {
        const parsed = sceneScriptDraftSchema.parse(withMode);
        return {
          ...parsed,
          choices: parsed.choices.map((c) => ({
            label: c.label,
            targetSceneId: scrubTargetScene(c.targetSceneId),
          })),
        };
      }
      case "character_concept":
        return characterConceptDraftSchema.parse(withMode);
      case "dialogue_branches": {
        const parsed = dialogueBranchesDraftSchema.parse(withMode);
        return {
          ...parsed,
          choices: parsed.choices.map((c) => ({
            label: c.label,
            tone: c.tone,
            targetSceneId: scrubTargetScene(c.targetSceneId),
          })),
        };
      }
      case "art_direction":
        return artDirectionDraftSchema.parse(withMode);
    }
  } catch {
    throw new ProviderError(
      `AI provider output did not match the expected "${mode}" draft format.`,
      "PROVIDER_INVALID_OUTPUT",
      502,
      provider,
    );
  }
}
