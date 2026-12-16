import crypto from "node:crypto";
import { z } from "zod";
import type {
  CharacterRow,
  ProjectRow,
  SceneRow,
  UserRow,
} from "@/db/schema";
import {
  ATMOSPHERES,
  EMOTIONS,
  HAIR_STYLES,
  OUTFIT_STYLES,
  PROJECT_FORMATS,
  SPEAKER_POSITIONS,
  TIME_OF_DAYS,
  WORLD_PACKS,
  type CharacterStat,
  type ReleaseSnapshot,
  type SceneChoice,
  type WorldPack,
} from "@/lib/types";

const SHA256_HEX_RE = /^[0-9a-f]{64}$/;

const sceneChoiceSchema = z.object({
  id: z.string().min(1),
  label: z.string().min(1),
  targetSceneId: z.string().min(1).nullable(),
});

const characterStatSchema = z.object({
  label: z.string().min(1),
  value: z.number().finite().min(0).max(100),
});

export const releaseSnapshotSchema = z.object({
  schemaVersion: z.literal(1),
  versionNumber: z.number().int().positive(),
  publishedAt: z.string().min(1),
  project: z.object({
    id: z.string().min(1),
    slug: z.string().min(1),
    title: z.string().min(1),
    tagline: z.string(),
    description: z.string(),
    format: z.enum(PROJECT_FORMATS),
    genre: z.string(),
    tags: z.array(z.string()),
    coverWorldPack: z.enum(WORLD_PACKS),
    coverAccent: z.string(),
    allowEmbed: z.boolean(),
    allowFork: z.boolean(),
    author: z.object({
      id: z.string().min(1),
      displayName: z.string(),
      handle: z.string(),
      avatarPalette: z.string(),
    }),
  }),
  scenes: z.array(
    z.object({
      id: z.string().min(1),
      orderIndex: z.number().int(),
      title: z.string(),
      worldPack: z.enum(WORLD_PACKS),
      timeOfDay: z.enum(TIME_OF_DAYS),
      atmosphere: z.enum(ATMOSPHERES),
      speakerName: z.string(),
      speakerCharacterId: z.string().min(1).nullable(),
      speakerEmotion: z.enum(EMOTIONS),
      speakerPosition: z.enum(SPEAKER_POSITIONS),
      narration: z.string(),
      dialogue: z.string(),
      choices: z.array(sceneChoiceSchema),
      cameraNote: z.string(),
    }),
  ),
  characters: z.array(
    z.object({
      id: z.string().min(1),
      name: z.string(),
      epithet: z.string(),
      japaneseName: z.string(),
      role: z.string(),
      bio: z.string(),
      hairStyle: z.enum(HAIR_STYLES),
      hairColor: z.string(),
      eyeColor: z.string(),
      accentColor: z.string(),
      outfitStyle: z.enum(OUTFIT_STYLES),
      defaultEmotion: z.enum(EMOTIONS),
      stats: z.array(characterStatSchema),
    }),
  ),
  studioMetadata: z.object({
    sceneCount: z.number().int().nonnegative(),
    characterCount: z.number().int().nonnegative(),
    worldPacksUsed: z.array(z.enum(WORLD_PACKS)),
  }),
});

function safeParseStringArray(raw: string): string[] {
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) {
      return [];
    }
    return parsed
      .filter((item): item is string => typeof item === "string")
      .map((item) => item.trim())
      .filter(Boolean);
  } catch {
    return [];
  }
}

function safeParseSceneChoices(
  raw: string,
  validSceneIds: ReadonlySet<string>,
): SceneChoice[] {
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) {
      return [];
    }
    const out: SceneChoice[] = [];
    for (let i = 0; i < parsed.length; i += 1) {
      const entry = parsed[i];
      if (!entry || typeof entry !== "object") {
        continue;
      }
      const obj = entry as Record<string, unknown>;
      const label = typeof obj.label === "string" ? obj.label.trim() : "";
      if (!label) {
        continue;
      }
      const id =
        typeof obj.id === "string" && obj.id.trim().length > 0
          ? obj.id.trim()
          : `ch_${i + 1}`;
      const rawTarget =
        typeof obj.targetSceneId === "string" && obj.targetSceneId.trim().length > 0
          ? obj.targetSceneId.trim()
          : null;
      const targetSceneId =
        rawTarget && validSceneIds.has(rawTarget) ? rawTarget : null;
      out.push({ id, label, targetSceneId });
    }
    return out;
  } catch {
    return [];
  }
}

function safeParseCharacterStats(raw: string): CharacterStat[] {
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) {
      return [];
    }
    const out: CharacterStat[] = [];
    for (const entry of parsed) {
      if (!entry || typeof entry !== "object") {
        continue;
      }
      const obj = entry as Record<string, unknown>;
      const label = typeof obj.label === "string" ? obj.label.trim() : "";
      const value =
        typeof obj.value === "number" ? obj.value : Number(obj.value);
      if (!label || !Number.isFinite(value)) {
        continue;
      }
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

export interface BuildReleaseSnapshotParams {
  project: ProjectRow;
  author: Pick<UserRow, "id" | "displayName" | "handle" | "avatarPalette">;
  scenes: SceneRow[];
  characters: CharacterRow[];
  versionNumber: number;
  publishedAt: string;
}

export interface BuiltReleaseSnapshot {
  snapshot: ReleaseSnapshot;
  snapshotJson: string;
  assetHash: string;
  sizeBytes: number;
}

/**
 * Builds a deterministic, immutable ReleaseSnapshot matching seeded v1 parity exactly.
 * Scrubs dangling speaker/choice references and omits sensitive columns (email, password hashes).
 */
export function buildReleaseSnapshot(
  params: BuildReleaseSnapshotParams,
): BuiltReleaseSnapshot {
  const sortedScenes = [...params.scenes].sort(
    (a, b) =>
      a.orderIndex - b.orderIndex ||
      a.createdAt.localeCompare(b.createdAt) ||
      a.id.localeCompare(b.id),
  );

  const sortedCharacters = [...params.characters].sort(
    (a, b) =>
      a.createdAt.localeCompare(b.createdAt) || a.id.localeCompare(b.id),
  );

  const validSceneIds = new Set(sortedScenes.map((s) => s.id));
  const validCharacterIds = new Set(sortedCharacters.map((c) => c.id));

  const snapshotScenes = sortedScenes.map((s) => ({
    id: s.id,
    orderIndex: s.orderIndex,
    title: s.title,
    worldPack: s.worldPack,
    timeOfDay: s.timeOfDay,
    atmosphere: s.atmosphere,
    speakerName: s.speakerName,
    speakerCharacterId:
      s.speakerCharacterId && validCharacterIds.has(s.speakerCharacterId)
        ? s.speakerCharacterId
        : null,
    speakerEmotion: s.speakerEmotion,
    speakerPosition: s.speakerPosition,
    narration: s.narration,
    dialogue: s.dialogue,
    choices: safeParseSceneChoices(s.choicesJson, validSceneIds),
    cameraNote: s.cameraNote,
  }));

  const snapshotCharacters = sortedCharacters.map((c) => ({
    id: c.id,
    name: c.name,
    epithet: c.epithet,
    japaneseName: c.japaneseName,
    role: c.role,
    bio: c.bio,
    hairStyle: c.hairStyle,
    hairColor: c.hairColor,
    eyeColor: c.eyeColor,
    accentColor: c.accentColor,
    outfitStyle: c.outfitStyle,
    defaultEmotion: c.defaultEmotion,
    stats: safeParseCharacterStats(c.statsJson),
  }));

  const worldPacksUsed: WorldPack[] = Array.from(
    new Set(snapshotScenes.map((s) => s.worldPack)),
  );

  const snapshot: ReleaseSnapshot = {
    schemaVersion: 1,
    versionNumber: params.versionNumber,
    publishedAt: params.publishedAt,
    project: {
      id: params.project.id,
      slug: params.project.slug,
      title: params.project.title,
      tagline: params.project.tagline,
      description: params.project.description,
      format: params.project.format,
      genre: params.project.genre,
      tags: safeParseStringArray(params.project.tagsJson),
      coverWorldPack: params.project.coverWorldPack,
      coverAccent: params.project.coverAccent,
      allowEmbed: params.project.allowEmbed === 1,
      allowFork: params.project.allowFork === 1,
      author: {
        id: params.author.id,
        displayName: params.author.displayName,
        handle: params.author.handle,
        avatarPalette: params.author.avatarPalette,
      },
    },
    scenes: snapshotScenes,
    characters: snapshotCharacters,
    studioMetadata: {
      sceneCount: snapshotScenes.length,
      characterCount: snapshotCharacters.length,
      worldPacksUsed,
    },
  };

  const snapshotJson = JSON.stringify(snapshot);
  const assetHash = crypto
    .createHash("sha256")
    .update(snapshotJson, "utf8")
    .digest("hex");
  const sizeBytes = Buffer.byteLength(snapshotJson, "utf8");

  return {
    snapshot,
    snapshotJson,
    assetHash,
    sizeBytes,
  };
}

export function parseReleaseSnapshot(rawJson: string): ReleaseSnapshot | null {
  if (typeof rawJson !== "string" || rawJson.length === 0) {
    return null;
  }
  try {
    const parsed: unknown = JSON.parse(rawJson);
    const result = releaseSnapshotSchema.safeParse(parsed);
    return result.success ? result.data : null;
  } catch {
    return null;
  }
}

export function verifyReleaseIntegrity(
  snapshotJson: string,
  expectedAssetHash: string,
): boolean {
  if (
    typeof snapshotJson !== "string" ||
    typeof expectedAssetHash !== "string"
  ) {
    return false;
  }
  const normalizedExpected = expectedAssetHash.trim().toLowerCase();
  if (!SHA256_HEX_RE.test(normalizedExpected)) {
    return false;
  }
  const actualHash = crypto
    .createHash("sha256")
    .update(snapshotJson, "utf8")
    .digest("hex");

  const actualBuf = Buffer.from(actualHash, "utf8");
  const expectedBuf = Buffer.from(normalizedExpected, "utf8");
  if (actualBuf.length !== expectedBuf.length) {
    return false;
  }
  return crypto.timingSafeEqual(actualBuf, expectedBuf);
}
