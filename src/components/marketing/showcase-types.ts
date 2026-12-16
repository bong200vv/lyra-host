import type { AnimeStageScene } from "@/components/anime/AnimeStage";
import {
  PROJECT_FORMATS,
  type CharacterAppearance,
  type CreatorProfileSummary,
  type ProjectFormat,
  type TimeOfDay,
  type WorldPack,
} from "@/lib/types";

export interface PublicShowcaseCardDto {
  id: string;
  title: string;
  slug: string;
  tagline: string;
  description: string;
  format: ProjectFormat;
  genre: string;
  tags: string[];
  coverWorldPack: WorldPack;
  coverTimeOfDay: TimeOfDay;
  coverAccent: string;
  allowFork: boolean;
  viewCount: number;
  reactionCount: number;
  sceneCount: number;
  characterCount: number;
  createdAt: string;
  authorDisplayName: string;
  authorHandle: string;
  authorAvatarPalette: string;
}

export interface HeroDemoPayload {
  projectId: string | null;
  slug: string | null;
  title: string;
  tagline: string;
  format: ProjectFormat;
  coverAccent: string;
  authorDisplayName: string;
  authorHandle: string;
  scenes: Array<AnimeStageScene & { id: string; speakerCharacterId: string | null }>;
  characters: Array<CharacterAppearance & { id: string }>;
  isFallback: boolean;
}

export interface CreatorProfileResult {
  creator: CreatorProfileSummary;
  showcases: PublicShowcaseCardDto[];
  totalViews: number;
  totalReactions: number;
}

export type ExploreSortOption = "popular" | "newest";

export type SearchParamValue = string | string[] | undefined;

export function firstSearchParam(raw: SearchParamValue): string {
  if (typeof raw === "string") {
    return raw;
  }
  if (Array.isArray(raw) && typeof raw[0] === "string") {
    return raw[0];
  }
  return "";
}

export function normalizeExploreFormat(raw: SearchParamValue): string {
  const cleaned = firstSearchParam(raw).trim().toLowerCase();
  if ((PROJECT_FORMATS as readonly string[]).includes(cleaned)) {
    return cleaned;
  }
  return "all";
}

export function normalizeExploreSort(raw: SearchParamValue): ExploreSortOption {
  const cleaned = firstSearchParam(raw).trim().toLowerCase();
  return cleaned === "newest" ? "newest" : "popular";
}

export function normalizeExploreQuery(raw: SearchParamValue): string {
  return firstSearchParam(raw).trim().slice(0, 100);
}

/**
 * Pure filtering and sorting helper shared between server SSR and
 * ExploreGalleryClient so initial HTML and interactive filtering stay identical.
 */
export function filterAndSortPublicShowcases(
  items: readonly PublicShowcaseCardDto[],
  options?: {
    q?: SearchParamValue;
    format?: SearchParamValue;
    sort?: SearchParamValue;
    worldPack?: SearchParamValue;
  },
): PublicShowcaseCardDto[] {
  const q = normalizeExploreQuery(options?.q).toLowerCase();
  const format = normalizeExploreFormat(options?.format);
  const sort = normalizeExploreSort(options?.sort);
  const worldPack = firstSearchParam(options?.worldPack).trim().toLowerCase();

  const filtered = items.filter((item) => {
    if (format !== "all" && item.format !== format) {
      return false;
    }
    if (worldPack && worldPack !== "all" && item.coverWorldPack !== worldPack) {
      return false;
    }
    if (!q) {
      return true;
    }
    const haystack = [
      item.title,
      item.tagline,
      item.description,
      item.genre,
      item.slug,
      item.authorDisplayName,
      item.authorHandle,
      ...item.tags,
    ]
      .join(" ")
      .toLowerCase();
    return haystack.includes(q);
  });

  return [...filtered].sort((a, b) => {
    if (sort === "newest") {
      return (
        b.createdAt.localeCompare(a.createdAt) ||
        b.viewCount - a.viewCount ||
        a.id.localeCompare(b.id)
      );
    }
    return (
      b.viewCount - a.viewCount ||
      b.reactionCount - a.reactionCount ||
      b.createdAt.localeCompare(a.createdAt) ||
      a.id.localeCompare(b.id)
    );
  });
}
