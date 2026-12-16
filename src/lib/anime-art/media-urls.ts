import {
  TIME_OF_DAYS,
  WORLD_PACKS,
  type TimeOfDay,
  type WorldPack,
} from "@/lib/types";

const WORLD_PACK_SET: ReadonlySet<string> = new Set<string>(WORLD_PACKS);
const TIME_OF_DAY_SET: ReadonlySet<string> = new Set<string>(TIME_OF_DAYS);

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

function resolveSafeWorldPack(worldPack: WorldPack): WorldPack {
  return WORLD_PACK_SET.has(worldPack) ? worldPack : "kyoto_shrine";
}

function resolveSafeTimeOfDay(timeOfDay: TimeOfDay): TimeOfDay {
  return TIME_OF_DAY_SET.has(timeOfDay) ? timeOfDay : "dusk";
}

export function getMediaCdnBaseUrl(): string {
  const raw = process.env.NEXT_PUBLIC_MEDIA_CDN_URL?.trim();
  if (!raw) {
    return "";
  }
  try {
    const parsed = new URL(raw);
    if (parsed.protocol !== "https:" && parsed.protocol !== "http:") {
      return "";
    }
    if (parsed.username || parsed.password) {
      return "";
    }
    const cleanPath = parsed.pathname.replace(/\/+$/, "");
    return `${parsed.origin}${cleanPath}`;
  } catch {
    return "";
  }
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
  const safePack = resolveSafeWorldPack(worldPack);
  const safeTime = resolveSafeTimeOfDay(timeOfDay);
  const base = getMediaCdnBaseUrl();
  return {
    webpUrl: `${base}/media/backdrops/${safePack}/${safeTime}.webp`,
    thumbUrl: `${base}/media/backdrops/${safePack}/${safeTime}_thumb.webp`,
    videoUrl: `${base}/media/backdrops/${safePack}/${safeTime}.mp4`,
  };
}

export function resolveProjectCoverUrl(
  slug: string,
  worldPack: WorldPack,
  timeOfDay?: TimeOfDay,
): string {
  const safePack = resolveSafeWorldPack(worldPack);
  const effectiveTime =
    timeOfDay !== undefined
      ? resolveSafeTimeOfDay(timeOfDay)
      : WORLD_PACK_HERO_TIME[safePack];
  const base = getMediaCdnBaseUrl();
  if (KEY_VISUAL_COVER_SLUGS.has(slug)) {
    return `${base}/media/covers/${encodeURIComponent(slug)}.webp`;
  }
  return getWorldBackdropMediaUrls(safePack, effectiveTime).webpUrl;
}
