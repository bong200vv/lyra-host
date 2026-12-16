import type {
  Atmosphere,
  Emotion,
  HairStyle,
  OutfitStyle,
  TimeOfDay,
  WorldPack,
} from "@/lib/types";

export interface SkyPalette {
  zenith: string;
  mid: string;
  horizon: string;
  cloudLit: string;
  cloudShadow: string;
  haze: string;
  rim: string;
  farRidge: string;
  midRidge: string;
  groundBase: string;
  groundShadow: string;
  inkLine: string;
  windowGlow: string;
  lanternGlow: string;
  celestialFill: string;
  celestialOpacity: string;
  starsVisible: boolean;
  lanternIntensity: number;
}

export const SKY_PALETTES: Readonly<Record<TimeOfDay, SkyPalette>> = {
  dawn: {
    zenith: "#24385c",
    mid: "#b87279",
    horizon: "#f2c69c",
    cloudLit: "#fce4d4",
    cloudShadow: "#847794",
    haze: "#f6d7bc",
    rim: "#f7d9b4",
    farRidge: "#485172",
    midRidge: "#303a56",
    groundBase: "#545b70",
    groundShadow: "#2a3144",
    inkLine: "#121826",
    windowGlow: "#f7d694",
    lanternGlow: "#f5b864",
    celestialFill: "#fff2d8",
    celestialOpacity: "0.92",
    starsVisible: false,
    lanternIntensity: 0.65,
  },
  day: {
    zenith: "#245b96",
    mid: "#5a9ad4",
    horizon: "#cfe6f7",
    cloudLit: "#f7fbff",
    cloudShadow: "#94b4d4",
    haze: "#e2f0fa",
    rim: "#e6f2fc",
    farRidge: "#587ba1",
    midRidge: "#3b5a7d",
    groundBase: "#7a8799",
    groundShadow: "#4a5668",
    inkLine: "#121826",
    windowGlow: "#d9ecfa",
    lanternGlow: "#f5e3c4",
    celestialFill: "#ffffff",
    celestialOpacity: "0.95",
    starsVisible: false,
    lanternIntensity: 0.25,
  },
  dusk: {
    zenith: "#1a2847",
    mid: "#be5636",
    horizon: "#eea158",
    cloudLit: "#f7c58c",
    cloudShadow: "#574463",
    haze: "#f2ab6d",
    rim: "#f29a57",
    farRidge: "#3f3854",
    midRidge: "#28283e",
    groundBase: "#474354",
    groundShadow: "#232333",
    inkLine: "#121826",
    windowGlow: "#f5bf6b",
    lanternGlow: "#f7a448",
    celestialFill: "#ffe0a3",
    celestialOpacity: "0.94",
    starsVisible: true,
    lanternIntensity: 0.88,
  },
  night: {
    zenith: "#0d1424",
    mid: "#162542",
    horizon: "#243b61",
    cloudLit: "#3a5278",
    cloudShadow: "#10192b",
    haze: "#2b4269",
    rim: "#7ea0cc",
    farRidge: "#19263d",
    midRidge: "#111b2e",
    groundBase: "#243045",
    groundShadow: "#121927",
    inkLine: "#0c111c",
    windowGlow: "#f4c76b",
    lanternGlow: "#f5b553",
    celestialFill: "#eef5ff",
    celestialOpacity: "0.96",
    starsVisible: true,
    lanternIntensity: 1,
  },
};

export interface WorldPackMeta {
  id: WorldPack;
  label: string;
  description: string;
  defaultAccent: string;
}

export const WORLD_PACK_CATALOG: readonly WorldPackMeta[] = [
  {
    id: "kyoto_shrine",
    label: "Kyoto Shrine",
    description: "Vermilion torii corridor, cedar ridges, and stone lantern stairs.",
    defaultAccent: "#c50516",
  },
  {
    id: "shibuya_rain",
    label: "Shibuya Rain",
    description: "Wet crossing reflections, commuter viaduct, and warm tower signage.",
    defaultAccent: "#1e56a0",
  },
  {
    id: "skyship_observatory",
    label: "Skyship Observatory",
    description: "Cumulus cloud sea, basalt spires, brass astrolabe rings, and airship rail.",
    defaultAccent: "#c77d2b",
  },
  {
    id: "sakura_rail",
    label: "Sakura Rail",
    description: "Spring crossing gate, local commuter train, and overhanging cherry boughs.",
    defaultAccent: "#c94b6c",
  },
  {
    id: "astral_library",
    label: "Astral Library",
    description: "Vaulted rotunda stacks, brass mezzanines, and starlight clerestory.",
    defaultAccent: "#2c548a",
  },
  {
    id: "coastal_hilltown",
    label: "Coastal Hilltown",
    description: "Kamakura terraced roofs, ocean horizon, seawall, and cape lighthouse.",
    defaultAccent: "#246b7d",
  },
] as const;

export const TIME_OF_DAY_CATALOG: readonly { id: TimeOfDay; label: string }[] = [
  { id: "dawn", label: "Dawn" },
  { id: "day", label: "Daylight" },
  { id: "dusk", label: "Dusk" },
  { id: "night", label: "Night" },
] as const;

export const ATMOSPHERE_CATALOG: readonly { id: Atmosphere; label: string }[] = [
  { id: "none", label: "Clear air" },
  { id: "sakura", label: "Sakura petals" },
  { id: "rain", label: "Slanted rain" },
  { id: "speedlines", label: "Action speedlines" },
  { id: "embers", label: "Lantern embers" },
  { id: "starlight", label: "Starlight motes" },
] as const;

export const EMOTION_CATALOG: readonly { id: Emotion; label: string }[] = [
  { id: "calm", label: "Calm" },
  { id: "determined", label: "Determined" },
  { id: "surprised", label: "Surprised" },
  { id: "smiling", label: "Smiling" },
  { id: "pensive", label: "Pensive" },
] as const;

export const HAIR_STYLE_CATALOG: readonly { id: HairStyle; label: string }[] = [
  { id: "short_spiky", label: "Short spiky" },
  { id: "long_flowing", label: "Long flowing" },
  { id: "bob_cut", label: "Sculpted bob" },
  { id: "twin_tails", label: "Twin tails" },
  { id: "ponytail", label: "High ponytail" },
] as const;

export const OUTFIT_STYLE_CATALOG: readonly { id: OutfitStyle; label: string }[] = [
  { id: "academy", label: "Academy blazer" },
  { id: "shrine", label: "Shrine haori" },
  { id: "cyber_coat", label: "Tech trench coat" },
  { id: "aviator", label: "Aviator bomber" },
  { id: "streetwear", label: "Layered streetwear" },
] as const;

export const CEL_ACCENT_SWATCHES = [
  "#c50516",
  "#1d4e89",
  "#b86b2a",
  "#c44d6b",
  "#2a6f7b",
  "#385746",
] as const;

export function getWorldPackLabel(pack: WorldPack): string {
  return WORLD_PACK_CATALOG.find((item) => item.id === pack)?.label ?? "Kyoto Shrine";
}

export function getTimeOfDayLabel(timeOfDay: TimeOfDay): string {
  return TIME_OF_DAY_CATALOG.find((item) => item.id === timeOfDay)?.label ?? "Dusk";
}

export function getAtmosphereLabel(atmosphere: Atmosphere): string {
  return ATMOSPHERE_CATALOG.find((item) => item.id === atmosphere)?.label ?? "Clear air";
}
