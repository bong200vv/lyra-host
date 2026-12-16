import type { TimeOfDay, WorldPack } from "@/lib/types";

/**
 * Primary showcase time-of-day per world pack, matching Wave 1 art direction.
 */
export const WORLD_PACK_HERO_TIME: Readonly<Record<WorldPack, TimeOfDay>> = {
  kyoto_shrine: "dusk",
  shibuya_rain: "night",
  skyship_observatory: "day",
  sakura_rail: "dusk",
  astral_library: "night",
  coastal_hilltown: "day",
};

/**
 * Slugs that ship dedicated Wave 1 theatrical key-visual cover plates
 * under `/media/covers/{slug}.webp`.
 */
export const KEY_VISUAL_COVER_SLUGS: ReadonlySet<string> = new Set([
  "vermilion-torii-oath",
  "shibuya-rain-requiem",
  "aether-compass-chronicles",
  "last-train-to-sakuragaoka",
  "codex-of-the-astral-archive",
  "kamakura-saltwind-summer",
]);

export function getMediaCdnBaseUrl(): string {
  const raw = process.env.NEXT_PUBLIC_MEDIA_CDN_URL?.trim();
  if (!raw) {
    return "";
  }
  return raw.replace(/\/+$/, "");
}

export interface WorldBackdropMediaUrls {
  webpUrl: string;
  thumbUrl: string;
  videoUrl: string;
}

export function getWorldBackdropMediaUrls(
  worldPack: WorldPack,
  timeOfDay: TimeOfDay,
): WorldBackdropMediaUrls {
  const base = getMediaCdnBaseUrl();
  return {
    webpUrl: `${base}/media/backdrops/${worldPack}/${timeOfDay}.webp`,
    thumbUrl: `${base}/media/backdrops/${worldPack}/${timeOfDay}_thumb.webp`,
    videoUrl: `${base}/media/backdrops/${worldPack}/${timeOfDay}.mp4`,
  };
}

export function resolveProjectCoverUrl(
  slug: string,
  worldPack: WorldPack,
  timeOfDay: TimeOfDay = WORLD_PACK_HERO_TIME[worldPack] ?? "dusk",
): string {
  const base = getMediaCdnBaseUrl();
  if (KEY_VISUAL_COVER_SLUGS.has(slug)) {
    return `${base}/media/covers/${encodeURIComponent(slug)}.webp`;
  }
  return getWorldBackdropMediaUrls(worldPack, timeOfDay).webpUrl;
}
