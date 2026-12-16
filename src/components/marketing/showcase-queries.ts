import { and, asc, desc, eq, inArray, isNotNull } from "drizzle-orm";
import { getDb } from "@/db";
import { characters, projects, releases, scenes, users } from "@/db/schema";
import { parseReleaseSnapshot } from "@/lib/publishing/snapshot";
import { validateHandle } from "@/lib/slugs";
import type { ProjectFormat, TimeOfDay } from "@/lib/types";
import {
  filterAndSortPublicShowcases,
  firstSearchParam,
  normalizeExploreFormat,
  normalizeExploreQuery,
  normalizeExploreSort,
  type CreatorProfileResult,
  type ExploreSortOption,
  type HeroDemoPayload,
  type PublicShowcaseCardDto,
  type SearchParamValue,
} from "./showcase-types";

export {
  filterAndSortPublicShowcases,
  firstSearchParam,
  normalizeExploreFormat,
  normalizeExploreQuery,
  normalizeExploreSort,
  type CreatorProfileResult,
  type ExploreSortOption,
  type HeroDemoPayload,
  type PublicShowcaseCardDto,
  type SearchParamValue,
};

/**
 * Strict public showcase visibility filter enforced identically across
 * Landing (/), Explore (/explore), and Creator Profiles (/u/[handle]).
 */
export const PUBLIC_SHOWCASE_FILTER = and(
  eq(projects.status, "published"),
  eq(projects.visibility, "public"),
  isNotNull(projects.activeReleaseId),
);

export const FALLBACK_HERO_DEMO: HeroDemoPayload = {
  projectId: null,
  slug: null,
  title: "Vermilion Gate Dispatch",
  tagline: "Two couriers cross the Higashiyama shrine steps before dusk curfew.",
  format: "visual_novel",
  coverAccent: "#c50516",
  authorDisplayName: "Lyra Studio",
  authorHandle: "lyra",
  isFallback: true,
  characters: [
    {
      id: "demo_chr_ren",
      name: "Ren Kurosawa",
      hairStyle: "short_spiky",
      hairColor: "#1e2436",
      eyeColor: "#c50516",
      accentColor: "#c50516",
      outfitStyle: "shrine",
      defaultEmotion: "determined",
    },
    {
      id: "demo_chr_aoi",
      name: "Aoi Mizuki",
      hairStyle: "long_flowing",
      hairColor: "#2b3b5e",
      eyeColor: "#31579a",
      accentColor: "#31579a",
      outfitStyle: "academy",
      defaultEmotion: "calm",
    },
  ],
  scenes: [
    {
      id: "demo_scn_1",
      title: "The Thousandth Torii",
      worldPack: "kyoto_shrine",
      timeOfDay: "dusk",
      atmosphere: "sakura",
      speakerName: "Ren Kurosawa",
      speakerCharacterId: "demo_chr_ren",
      speakerEmotion: "determined",
      speakerPosition: "left",
      narration:
        "Lantern cords sway above the stone steps as the last dusk bell fades across Higashiyama.",
      dialogue:
        "The seal courier is ten minutes ahead of us. Do we take the lower rail bridge or climb through the lantern corridor?",
      cameraNote: "Medium wide tracking shot through vermilion pillars",
      choices: [
        {
          id: "demo_ch_1",
          label: "Climb through the lantern corridor",
          targetSceneId: "demo_scn_2",
        },
        {
          id: "demo_ch_2",
          label: "Cut across the rain-slick rail bridge",
          targetSceneId: "demo_scn_3",
        },
      ],
    },
    {
      id: "demo_scn_2",
      title: "Hall of Paper Seals",
      worldPack: "astral_library",
      timeOfDay: "night",
      atmosphere: "starlight",
      speakerName: "Aoi Mizuki",
      speakerCharacterId: "demo_chr_aoi",
      speakerEmotion: "calm",
      speakerPosition: "right",
      narration:
        "Inside the hillside archive, paper charms mark every route recorded since the first eclipse.",
      dialogue:
        "Look at the ink stamp on this ledger. The courier left the return key waiting for whoever chose the quiet path.",
      cameraNote: "Slow push-in across hanging star charts",
      choices: [
        {
          id: "demo_ch_3",
          label: "Inspect the final rail departure",
          targetSceneId: "demo_scn_3",
        },
      ],
    },
    {
      id: "demo_scn_3",
      title: "Last Crossing Over the Bay",
      worldPack: "sakura_rail",
      timeOfDay: "dawn",
      atmosphere: "sakura",
      speakerName: "Ren Kurosawa",
      speakerCharacterId: "demo_chr_ren",
      speakerEmotion: "smiling",
      speakerPosition: "center",
      narration:
        "First light breaks above the coastal tracks as the morning local clears the ridge signal.",
      dialogue:
        "We made the handoff before sunrise. Every frame, branch, and character portrait runs live at a single .host URL.",
      cameraNote: "Wide crane pull-back over dawn commuter line",
      choices: [],
    },
  ],
};

function safeParseTags(raw: string): string[] {
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) {
      return [];
    }
    return parsed
      .filter((item): item is string => typeof item === "string")
      .map((s) => s.trim())
      .filter(Boolean);
  } catch {
    return [];
  }
}

/**
 * Loads the live interactive hero showcase demo from published public releases,
 * preferring seeded vermilion-torii-oath or another branching showcase, with a
 * deterministic fallback so empty databases never crash.
 */
export function loadHeroShowcaseDemo(): HeroDemoPayload {
  const db = getDb();

  const candidates = db
    .select({
      projectId: projects.id,
      slug: projects.slug,
      title: projects.title,
      tagline: projects.tagline,
      format: projects.format,
      coverAccent: projects.coverAccent,
      viewCount: projects.viewCount,
      createdAt: projects.createdAt,
      authorDisplayName: users.displayName,
      authorHandle: users.handle,
      snapshotJson: releases.snapshotJson,
    })
    .from(projects)
    .innerJoin(users, eq(projects.authorId, users.id))
    .innerJoin(releases, eq(projects.activeReleaseId, releases.id))
    .where(PUBLIC_SHOWCASE_FILTER)
    .orderBy(desc(projects.viewCount), desc(projects.createdAt))
    .limit(12)
    .all();

  const ordered = [...candidates].sort((a, b) => {
    if (a.slug === "vermilion-torii-oath" && b.slug !== "vermilion-torii-oath") {
      return -1;
    }
    if (b.slug === "vermilion-torii-oath" && a.slug !== "vermilion-torii-oath") {
      return 1;
    }
    return b.viewCount - a.viewCount;
  });

  let nonBranchingFallback: HeroDemoPayload | null = null;

  for (const row of ordered) {
    const snapshot = parseReleaseSnapshot(row.snapshotJson);
    if (!snapshot || snapshot.scenes.length === 0) {
      continue;
    }

    const payload: HeroDemoPayload = {
      projectId: row.projectId,
      slug: row.slug,
      title: snapshot.project.title || row.title,
      tagline: snapshot.project.tagline || row.tagline,
      format: snapshot.project.format || row.format,
      coverAccent: snapshot.project.coverAccent || row.coverAccent,
      authorDisplayName:
        snapshot.project.author.displayName || row.authorDisplayName,
      authorHandle: snapshot.project.author.handle || row.authorHandle,
      isFallback: false,
      scenes: snapshot.scenes.map((scene) => ({
        id: scene.id,
        title: scene.title,
        worldPack: scene.worldPack,
        timeOfDay: scene.timeOfDay,
        atmosphere: scene.atmosphere,
        speakerName: scene.speakerName,
        speakerCharacterId: scene.speakerCharacterId,
        speakerEmotion: scene.speakerEmotion,
        speakerPosition: scene.speakerPosition,
        narration: scene.narration,
        dialogue: scene.dialogue,
        choices: scene.choices,
        cameraNote: scene.cameraNote,
      })),
      characters: snapshot.characters.map((ch) => ({
        id: ch.id,
        name: ch.name,
        hairStyle: ch.hairStyle,
        hairColor: ch.hairColor,
        eyeColor: ch.eyeColor,
        accentColor: ch.accentColor,
        outfitStyle: ch.outfitStyle,
        defaultEmotion: ch.defaultEmotion,
      })),
    };

    if (
      payload.scenes.length >= 2 &&
      payload.scenes[0] &&
      payload.scenes[0].choices.length >= 1
    ) {
      return payload;
    }

    if (!nonBranchingFallback) {
      nonBranchingFallback = payload;
    }
  }

  return nonBranchingFallback ?? FALLBACK_HERO_DEMO;
}

/**
 * Queries strictly public, published showcases with active releases.
 * NEVER selects or returns email, passwordHash, or accessPasswordHash.
 */
export function queryPublicShowcases(options?: {
  q?: SearchParamValue;
  format?: SearchParamValue;
  worldPack?: SearchParamValue;
  sort?: SearchParamValue;
  limit?: number;
  authorId?: string;
}): PublicShowcaseCardDto[] {
  const db = getDb();
  const format = normalizeExploreFormat(options?.format);
  const sort = normalizeExploreSort(options?.sort);

  const conditions = [PUBLIC_SHOWCASE_FILTER];
  if (format !== "all") {
    conditions.push(eq(projects.format, format as ProjectFormat));
  }
  if (options?.authorId) {
    conditions.push(eq(projects.authorId, options.authorId));
  }

  const orderBy =
    sort === "newest"
      ? [desc(projects.createdAt), desc(projects.viewCount)]
      : [
          desc(projects.viewCount),
          desc(projects.reactionCount),
          desc(projects.createdAt),
        ];

  const rows = db
    .select({
      id: projects.id,
      title: projects.title,
      slug: projects.slug,
      tagline: projects.tagline,
      description: projects.description,
      format: projects.format,
      genre: projects.genre,
      tagsJson: projects.tagsJson,
      coverWorldPack: projects.coverWorldPack,
      coverAccent: projects.coverAccent,
      allowFork: projects.allowFork,
      viewCount: projects.viewCount,
      reactionCount: projects.reactionCount,
      createdAt: projects.createdAt,
      authorDisplayName: users.displayName,
      authorHandle: users.handle,
      authorAvatarPalette: users.avatarPalette,
    })
    .from(projects)
    .innerJoin(users, eq(projects.authorId, users.id))
    .where(and(...conditions))
    .orderBy(...orderBy)
    .all();

  if (rows.length === 0) {
    return [];
  }

  const projectIds = rows.map((row) => row.id);

  const sceneRows = db
    .select({
      projectId: scenes.projectId,
      orderIndex: scenes.orderIndex,
      timeOfDay: scenes.timeOfDay,
    })
    .from(scenes)
    .where(inArray(scenes.projectId, projectIds))
    .orderBy(asc(scenes.orderIndex))
    .all();

  const sceneCounts = new Map<string, number>();
  const firstSceneTimeOfDay = new Map<string, TimeOfDay>();
  for (const s of sceneRows) {
    sceneCounts.set(s.projectId, (sceneCounts.get(s.projectId) ?? 0) + 1);
    if (!firstSceneTimeOfDay.has(s.projectId)) {
      firstSceneTimeOfDay.set(s.projectId, s.timeOfDay);
    }
  }

  const charRows = db
    .select({
      projectId: characters.projectId,
    })
    .from(characters)
    .where(inArray(characters.projectId, projectIds))
    .all();

  const charCounts = new Map<string, number>();
  for (const c of charRows) {
    charCounts.set(c.projectId, (charCounts.get(c.projectId) ?? 0) + 1);
  }

  const mapped: PublicShowcaseCardDto[] = rows.map((row) => ({
    id: row.id,
    title: row.title,
    slug: row.slug,
    tagline: row.tagline,
    description: row.description,
    format: row.format,
    genre: row.genre,
    tags: safeParseTags(row.tagsJson),
    coverWorldPack: row.coverWorldPack,
    coverTimeOfDay: firstSceneTimeOfDay.get(row.id) ?? "dusk",
    coverAccent: row.coverAccent,
    allowFork: row.allowFork === 1,
    viewCount: row.viewCount,
    reactionCount: row.reactionCount,
    sceneCount: sceneCounts.get(row.id) ?? 0,
    characterCount: charCounts.get(row.id) ?? 0,
    createdAt: row.createdAt,
    authorDisplayName: row.authorDisplayName,
    authorHandle: row.authorHandle,
    authorAvatarPalette: row.authorAvatarPalette,
  }));

  const filtered = filterAndSortPublicShowcases(mapped, {
    q: options?.q,
    format,
    worldPack: options?.worldPack,
    sort,
  });

  if (typeof options?.limit === "number" && options.limit > 0) {
    return filtered.slice(0, options.limit);
  }

  return filtered;
}

export interface ExploreGalleryPageData {
  initialQuery: string;
  initialFormat: string;
  initialSort: ExploreSortOption;
  initialShowcases: PublicShowcaseCardDto[];
  initialHasFullCatalog: boolean;
}

/**
 * Resolves normalized /explore search params and queries ONLY matching public
 * showcases server-side so non-matching titles are never serialized into RSC payloads.
 */
export function loadExploreGalleryData(params: {
  q?: SearchParamValue;
  format?: SearchParamValue;
  sort?: SearchParamValue;
}): ExploreGalleryPageData {
  const initialQuery = normalizeExploreQuery(params.q);
  const initialFormat = normalizeExploreFormat(params.format);
  const initialSort = normalizeExploreSort(params.sort);

  const initialShowcases = queryPublicShowcases({
    q: initialQuery,
    format: initialFormat,
    sort: initialSort,
    limit: 200,
  });

  const initialHasFullCatalog =
    initialQuery.length === 0 && initialFormat === "all";

  return {
    initialQuery,
    initialFormat,
    initialSort,
    initialShowcases,
    initialHasFullCatalog,
  };
}

/**
 * Looks up a creator profile by case-insensitive handle (strips optional leading @).
 * Returns null for invalid, reserved, or unknown handles so callers invoke notFound().
 * NEVER selects or returns email, passwordHash, or non-public showcases.
 */
export function queryCreatorProfileByHandle(
  rawHandle: string,
): CreatorProfileResult | null {
  const normalized = rawHandle.trim().replace(/^@+/, "").toLowerCase();
  if (!validateHandle(normalized).valid) {
    return null;
  }

  const db = getDb();
  const creator = db
    .select({
      id: users.id,
      displayName: users.displayName,
      handle: users.handle,
      bio: users.bio,
      avatarPalette: users.avatarPalette,
      createdAt: users.createdAt,
    })
    .from(users)
    .where(eq(users.handle, normalized))
    .get();

  if (!creator) {
    return null;
  }

  const showcases = queryPublicShowcases({
    authorId: creator.id,
    sort: "popular",
    limit: 100,
  });

  let totalViews = 0;
  let totalReactions = 0;
  for (const showcase of showcases) {
    totalViews += showcase.viewCount;
    totalReactions += showcase.reactionCount;
  }

  return {
    creator,
    showcases,
    totalViews,
    totalReactions,
  };
}
