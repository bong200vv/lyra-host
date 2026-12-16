import type {
  Atmosphere,
  CharacterStat,
  Emotion,
  HairStyle,
  OutfitStyle,
  ProjectFormat,
  SpeakerPosition,
  TimeOfDay,
  WorldPack,
} from "@/lib/types";

export const GENERATION_MODES = [
  "scene_script",
  "character_concept",
  "dialogue_branches",
  "art_direction",
] as const;
export type GenerationMode = (typeof GENERATION_MODES)[number];

export const PROVIDER_IDS = ["bedrock", "byok", "lyra_cel"] as const;
export type ProviderId = (typeof PROVIDER_IDS)[number];
export type ProviderPreference = ProviderId | "auto";

export interface GenerateContext {
  projectTitle?: string;
  projectFormat?: ProjectFormat;
  genre?: string;
  sceneTitle?: string;
  worldPack?: WorldPack;
  timeOfDay?: TimeOfDay;
  atmosphere?: Atmosphere;
  existingCharacters?: Array<{ id?: string; name: string; role?: string }>;
  existingScenes?: Array<{ id: string; title: string }>;
}

export interface ByokOverrideConfig {
  endpoint: string;
  apiKey: string;
  model?: string;
}

export interface GenerateInput {
  mode: GenerationMode;
  prompt: string;
  provider?: ProviderPreference;
  context?: GenerateContext;
  byok?: ByokOverrideConfig;
}

export interface SceneScriptDraft {
  mode: "scene_script";
  title: string;
  worldPack: WorldPack;
  timeOfDay: TimeOfDay;
  atmosphere: Atmosphere;
  speakerName: string;
  speakerEmotion: Emotion;
  speakerPosition: SpeakerPosition;
  narration: string;
  dialogue: string;
  cameraNote: string;
  choices: Array<{ label: string; targetSceneId: string | null }>;
}

export interface CharacterConceptDraft {
  mode: "character_concept";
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

export interface DialogueBranchesDraft {
  mode: "dialogue_branches";
  narrationSuggestion: string;
  dialogueSuggestion: string;
  choices: Array<{ label: string; targetSceneId: string | null; tone: string }>;
}

export interface ArtDirectionDraft {
  mode: "art_direction";
  worldPack: WorldPack;
  timeOfDay: TimeOfDay;
  atmosphere: Atmosphere;
  speakerEmotion: Emotion;
  speakerPosition: SpeakerPosition;
  coverAccent: string;
  cameraNote: string;
  lightingSummary: string;
  paletteNotes: string[];
}

export type GenerateDraft =
  | SceneScriptDraft
  | CharacterConceptDraft
  | DialogueBranchesDraft
  | ArtDirectionDraft;

export interface GenerateResult {
  providerUsed: ProviderId;
  providerLabel: string;
  model: string;
  fallbackUsed: boolean;
  fallbackReason?: string;
  draft: GenerateDraft;
}

export interface ProviderStatus {
  id: ProviderId;
  name: string;
  description: string;
  configured: boolean;
  requiresKey: boolean;
  model: string | null;
  activeByDefault: boolean;
}

export interface CreativeProvider {
  readonly id: ProviderId;
  readonly name: string;
  isConfigured(): boolean;
  generate(input: GenerateInput): Promise<GenerateResult>;
}

export type ProviderErrorCode =
  | "SSRF_BLOCKED"
  | "PROVIDER_NOT_CONFIGURED"
  | "PROVIDER_UPSTREAM_ERROR"
  | "PROVIDER_INVALID_OUTPUT"
  | "PROVIDER_TIMEOUT";

export class ProviderError extends Error {
  readonly code: ProviderErrorCode;
  readonly status: number;
  readonly provider: ProviderId;

  constructor(
    message: string,
    code: ProviderErrorCode,
    status: number,
    provider: ProviderId,
  ) {
    super(message);
    this.name = "ProviderError";
    this.code = code;
    this.status = status;
    this.provider = provider;
  }
}
