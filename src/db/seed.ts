import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { and, eq, isNull } from "drizzle-orm";
import { getDb, type LyraDb } from "./index";
import {
  analyticsEvents,
  characters,
  deployLogs,
  projects,
  reactions,
  releases,
  scenes,
  users,
  workspaceMembers,
  workspaces,
} from "./schema";
import { hashPassword } from "@/lib/auth/password";
import type {
  AnalyticsEventType,
  Atmosphere,
  CharacterStat,
  Emotion,
  HairStyle,
  OutfitStyle,
  PlanId,
  ProjectFormat,
  ReactionKind,
  ReleaseSnapshot,
  SceneChoice,
  SpeakerPosition,
  TimeOfDay,
  WorldPack,
} from "@/lib/types";

export const DEMO_PASSWORD = "LyraStudio2026!";

export interface SeedResult {
  users: number;
  workspaces: number;
  workspaceMembers: number;
  projects: number;
  scenes: number;
  characters: number;
  releases: number;
  deployLogs: number;
  analyticsEvents: number;
  reactions: number;
}

interface SeedUserSpec {
  id: string;
  email: string;
  displayName: string;
  handle: string;
  bio: string;
  avatarPalette: string;
  createdAt: string;
}

interface SeedWorkspaceSpec {
  id: string;
  name: string;
  slug: string;
  ownerId: string;
  memberId: string;
  ownerEmail: string;
  plan: PlanId;
  monthlyVisitsUsed: number;
  storageBytesUsed: number;
  aiCreditsUsed: number;
  spendingCapCents: number;
  createdAt: string;
}

interface SeedCharacterSpec {
  id: string;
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

interface SeedSceneSpec {
  id: string;
  orderIndex: number;
  title: string;
  worldPack: WorldPack;
  timeOfDay: TimeOfDay;
  atmosphere: Atmosphere;
  speakerName: string;
  speakerCharacterId: string;
  speakerEmotion: Emotion;
  speakerPosition: SpeakerPosition;
  narration: string;
  dialogue: string;
  choices: SceneChoice[];
  cameraNote: string;
}

interface SeedProjectSpec {
  id: string;
  releaseId: string;
  workspaceId: string;
  authorId: string;
  title: string;
  slug: string;
  tagline: string;
  description: string;
  format: ProjectFormat;
  genre: string;
  tags: string[];
  coverWorldPack: WorldPack;
  coverAccent: string;
  viewCount: number;
  reactionCount: number;
  createdAt: string;
  characters: SeedCharacterSpec[];
  scenes: SeedSceneSpec[];
  reactions: Array<{
    id: string;
    visitorHash: string;
    kind: ReactionKind;
    comment: string;
  }>;
}

const SEED_USERS: SeedUserSpec[] = [
  {
    id: "usr_seed_akira",
    email: "akira@lyra.host",
    displayName: "Akira Takahashi",
    handle: "akira",
    bio: "Director and visual storyteller building interactive anime worlds and kinetic storyboards in Tokyo.",
    avatarPalette: "vermilion",
    createdAt: "2026-11-01T09:00:00.000Z",
  },
  {
    id: "usr_seed_hana",
    email: "hana@lyra.host",
    displayName: "Hana Sato",
    handle: "hana",
    bio: "Character designer and lore archivist crafting coastal anime codices and starlight atlases.",
    avatarPalette: "aizome",
    createdAt: "2026-11-05T10:30:00.000Z",
  },
];

const SEED_WORKSPACES: SeedWorkspaceSpec[] = [
  {
    id: "ws_seed_studio_takahashi",
    name: "Studio Takahashi",
    slug: "studio-takahashi",
    ownerId: "usr_seed_akira",
    memberId: "wsm_seed_akira_owner",
    ownerEmail: "akira@lyra.host",
    plan: "studio",
    monthlyVisitsUsed: 18420,
    storageBytesUsed: 184320,
    aiCreditsUsed: 64,
    spendingCapCents: 2500,
    createdAt: "2026-11-01T09:00:00.000Z",
  },
  {
    id: "ws_seed_hana_works",
    name: "Hana Works",
    slug: "hana-works",
    ownerId: "usr_seed_hana",
    memberId: "wsm_seed_hana_owner",
    ownerEmail: "hana@lyra.host",
    plan: "free",
    monthlyVisitsUsed: 1940,
    storageBytesUsed: 61440,
    aiCreditsUsed: 9,
    spendingCapCents: 0,
    createdAt: "2026-11-05T10:30:00.000Z",
  },
];

const SEED_PROJECTS: SeedProjectSpec[] = [
  {
    id: "prj_seed_01",
    releaseId: "rel_seed_01_v1",
    workspaceId: "ws_seed_studio_takahashi",
    authorId: "usr_seed_akira",
    title: "Vermilion Torii Oath",
    slug: "vermilion-torii-oath",
    tagline:
      "At twilight on Mount Inari, a vow bound to a paper talisman decides who remembers autumn.",
    description:
      "A four-scene branching anime visual novel set across lantern-lit shrine corridors in Kyoto. Direct the shrine guardian Ren Kurosawa and archivist Aoi Mizuki as they repair a fractured mountain ward before dawn.",
    format: "visual_novel",
    genre: "Supernatural Drama",
    tags: ["kyoto", "shrine", "branching", "folklore"],
    coverWorldPack: "kyoto_shrine",
    coverAccent: "#c50516",
    viewCount: 6420,
    reactionCount: 318,
    createdAt: "2026-11-10T11:00:00.000Z",
    characters: [
      {
        id: "chr_seed_01_1",
        name: "Ren Kurosawa",
        epithet: "Lantern Keeper",
        japaneseName: "黒澤 蓮",
        role: "Shrine Guardian",
        bio: "Guards the cedar gate stairs with a brass fox lantern inherited from his grandfather.",
        hairStyle: "short_spiky",
        hairColor: "#1d2230",
        eyeColor: "#c50516",
        accentColor: "#c50516",
        outfitStyle: "shrine",
        defaultEmotion: "determined",
        stats: [
          { label: "Spirit", value: 88 },
          { label: "Resolve", value: 92 },
          { label: "Agility", value: 79 },
          { label: "Lore", value: 74 },
        ],
      },
      {
        id: "chr_seed_01_2",
        name: "Aoi Mizuki",
        epithet: "Voice of the Bell",
        japaneseName: "水月 葵",
        role: "Miko Archivist",
        bio: "Catalogs hand-inked paper talismans inside the mountain storehouse and deciphers seasonal oaths.",
        hairStyle: "long_flowing",
        hairColor: "#1b2845",
        eyeColor: "#3a6ea5",
        accentColor: "#154d8c",
        outfitStyle: "shrine",
        defaultEmotion: "calm",
        stats: [
          { label: "Spirit", value: 95 },
          { label: "Resolve", value: 84 },
          { label: "Agility", value: 68 },
          { label: "Lore", value: 96 },
        ],
      },
      {
        id: "chr_seed_01_3",
        name: "Tetsu Inari",
        epithet: "Iron Fox Envoy",
        japaneseName: "稲荷 徹",
        role: "Wandering Warden",
        bio: "Patrols the upper mountain ridge carrying twin iron bells that quiet stray embers.",
        hairStyle: "ponytail",
        hairColor: "#4b2e2b",
        eyeColor: "#b86b2a",
        accentColor: "#b86b2a",
        outfitStyle: "shrine",
        defaultEmotion: "pensive",
        stats: [
          { label: "Spirit", value: 82 },
          { label: "Resolve", value: 78 },
          { label: "Agility", value: 91 },
          { label: "Lore", value: 85 },
        ],
      },
    ],
    scenes: [
      {
        id: "scn_seed_01_1",
        orderIndex: 0,
        title: "The Thousandth Gate",
        worldPack: "kyoto_shrine",
        timeOfDay: "dusk",
        atmosphere: "embers",
        speakerName: "Ren Kurosawa",
        speakerCharacterId: "chr_seed_01_1",
        speakerEmotion: "determined",
        speakerPosition: "left",
        narration:
          "Vermilion timber arches narrow into steep mountain mist as maple embers drift down the stone steps.",
        dialogue:
          "The seventh cedar seal split right at sundown. If we do not bind it tonight, the upper trail vanishes from memory.",
        choices: [
          {
            id: "ch_01_1_a",
            label: "Inspect the torn cedar talisman",
            targetSceneId: "scn_seed_01_2",
          },
          {
            id: "ch_01_1_b",
            label: "Follow the fox bell up the stone steps",
            targetSceneId: "scn_seed_01_3",
          },
        ],
        cameraNote:
          "Wide 24mm low angle down the torii corridor; slow push toward Ren's lantern.",
      },
      {
        id: "scn_seed_01_2",
        orderIndex: 1,
        title: "Hall of Paper Seals",
        worldPack: "kyoto_shrine",
        timeOfDay: "night",
        atmosphere: "starlight",
        speakerName: "Aoi Mizuki",
        speakerCharacterId: "chr_seed_01_2",
        speakerEmotion: "pensive",
        speakerPosition: "right",
        narration:
          "Inside the wooden archive, indigo ink scrolls hang like wind chimes beneath a cool starlit transom.",
        dialogue:
          "Two ink strokes are missing from the mountain register. Someone traded their own autumn recollection to keep this gate open.",
        choices: [
          {
            id: "ch_01_2_a",
            label: "Restore the seal with Ren's lantern",
            targetSceneId: "scn_seed_01_4",
          },
          {
            id: "ch_01_2_b",
            label: "Confront the envoy at the ridge",
            targetSceneId: "scn_seed_01_3",
          },
        ],
        cameraNote:
          "Medium two-shot framed between hanging paper strips; steady eye-level pan.",
      },
      {
        id: "scn_seed_01_3",
        orderIndex: 2,
        title: "Ridge of Cinder Winds",
        worldPack: "kyoto_shrine",
        timeOfDay: "night",
        atmosphere: "speedlines",
        speakerName: "Tetsu Inari",
        speakerCharacterId: "chr_seed_01_3",
        speakerEmotion: "surprised",
        speakerPosition: "center",
        narration:
          "A sudden mountain gust snaps the banner cords as iron bells chime twice across the Kyoto valley.",
        dialogue:
          "You actually brought the original brass lantern up here? Then strike the twin bells with me before the wind turns.",
        choices: [
          {
            id: "ch_01_3_a",
            label: "Accept the twin-bell pact",
            targetSceneId: "scn_seed_01_4",
          },
          {
            id: "ch_01_3_b",
            label: "Retreat to Aoi's archive",
            targetSceneId: "scn_seed_01_2",
          },
        ],
        cameraNote:
          "Kinetic diagonal composition with rapid speedline foreground sweep.",
      },
      {
        id: "scn_seed_01_4",
        orderIndex: 3,
        title: "First Light Over Higashiyama",
        worldPack: "kyoto_shrine",
        timeOfDay: "dawn",
        atmosphere: "sakura",
        speakerName: "Aoi Mizuki",
        speakerCharacterId: "chr_seed_01_2",
        speakerEmotion: "smiling",
        speakerPosition: "center",
        narration:
          "Pale dawn settles across tiled rooftops as the fresh vermilion seal catches the first wind off the hillside.",
        dialogue:
          "The ink held. Every lantern along the thousand gates is lit again, and the town remembers the mountain.",
        choices: [
          {
            id: "ch_01_4_a",
            label: "Replay from the Thousandth Gate",
            targetSceneId: "scn_seed_01_1",
          },
        ],
        cameraNote:
          "Slow crane lift clearing the shrine roof to reveal the morning Kyoto valley.",
      },
    ],
    reactions: [
      {
        id: "rxn_seed_01_1",
        visitorHash: "vis_01_alpha",
        kind: "applause",
        comment: "Crisp cel mood on the dusk torii opening cut.",
      },
      {
        id: "rxn_seed_01_2",
        visitorHash: "vis_01_beta",
        kind: "bookmark",
        comment: "Saved for branching dialogue timing reference.",
      },
    ],
  },
  {
    id: "prj_seed_02",
    releaseId: "rel_seed_02_v1",
    workspaceId: "ws_seed_studio_takahashi",
    authorId: "usr_seed_akira",
    title: "Shibuya Rain Requiem",
    slug: "shibuya-rain-requiem",
    tagline:
      "Four kinetic camera cuts through a midnight downpour while a courier outruns a signal blackout.",
    description:
      "An interactive anime storyboard sequence built around camera blocking notes, wet street reflections, and tactical radio cues in midnight Shibuya.",
    format: "storyboard",
    genre: "Urban Sci-Fi Thriller",
    tags: ["shibuya", "storyboard", "cyber", "rain"],
    coverWorldPack: "shibuya_rain",
    coverAccent: "#154d8c",
    viewCount: 5180,
    reactionCount: 264,
    createdAt: "2026-11-14T14:20:00.000Z",
    characters: [
      {
        id: "chr_seed_02_1",
        name: "Kaito Fujimoto",
        epithet: "Signal Runner",
        japaneseName: "藤本 海斗",
        role: "Field Courier",
        bio: "Carries encrypted optical cartridges across rain-slick Shibuya corridors when wireless relays fail.",
        hairStyle: "short_spiky",
        hairColor: "#222733",
        eyeColor: "#2e6f95",
        accentColor: "#154d8c",
        outfitStyle: "cyber_coat",
        defaultEmotion: "determined",
        stats: [
          { label: "Agility", value: 94 },
          { label: "Tech", value: 81 },
          { label: "Focus", value: 87 },
          { label: "Sync", value: 78 },
        ],
      },
      {
        id: "chr_seed_02_2",
        name: "Sora Tachibana",
        epithet: "Relay Architect",
        japaneseName: "橘 空",
        role: "Tactical Operator",
        bio: "Maps live traffic cameras and subway power grids from a rooftop relay booth above Center Gai.",
        hairStyle: "bob_cut",
        hairColor: "#2a3448",
        eyeColor: "#c50516",
        accentColor: "#c50516",
        outfitStyle: "cyber_coat",
        defaultEmotion: "calm",
        stats: [
          { label: "Agility", value: 72 },
          { label: "Tech", value: 96 },
          { label: "Focus", value: 93 },
          { label: "Sync", value: 89 },
        ],
      },
      {
        id: "chr_seed_02_3",
        name: "Kenji Oda",
        epithet: "Crossing Inspector",
        japaneseName: "織田 健二",
        role: "Security Lead",
        bio: "Veteran municipal grid auditor tracking unauthorized substation uplinks in heavy storms.",
        hairStyle: "ponytail",
        hairColor: "#363b47",
        eyeColor: "#8c6239",
        accentColor: "#52658c",
        outfitStyle: "cyber_coat",
        defaultEmotion: "pensive",
        stats: [
          { label: "Agility", value: 80 },
          { label: "Tech", value: 85 },
          { label: "Focus", value: 90 },
          { label: "Sync", value: 74 },
        ],
      },
    ],
    scenes: [
      {
        id: "scn_seed_02_1",
        orderIndex: 0,
        title: "Cut 01: Scramble Crossing",
        worldPack: "shibuya_rain",
        timeOfDay: "night",
        atmosphere: "rain",
        speakerName: "Kaito Fujimoto",
        speakerCharacterId: "chr_seed_02_1",
        speakerEmotion: "determined",
        speakerPosition: "left",
        narration:
          "Rain sheets sweep across crosswalk stripes as pedestrian signals flicker and drop to manual hold.",
        dialogue:
          "Sora, the west relay tower just went dark. Give me the cleanest dry line toward the overpass.",
        choices: [
          {
            id: "ch_02_1_a",
            label: "Cut to overhead walkway sprint",
            targetSceneId: "scn_seed_02_2",
          },
          {
            id: "ch_02_1_b",
            label: "Duck into the alley substation",
            targetSceneId: "scn_seed_02_3",
          },
        ],
        cameraNote:
          "Low-angle 28mm dolly push through umbrella crowd; rack focus to relay earpiece.",
      },
      {
        id: "scn_seed_02_2",
        orderIndex: 1,
        title: "Cut 02: Overhead Walkway",
        worldPack: "shibuya_rain",
        timeOfDay: "night",
        atmosphere: "speedlines",
        speakerName: "Sora Tachibana",
        speakerCharacterId: "chr_seed_02_2",
        speakerEmotion: "surprised",
        speakerPosition: "right",
        narration:
          "Footsteps drum across wet steel grates above the avenue while rail-line headlights sweep past below.",
        dialogue:
          "Hold your pace! Inspector Oda locked the east stairwell, so jump the service catwalk in six seconds.",
        choices: [
          {
            id: "ch_02_2_a",
            label: "Vault toward the dawn uplink roof",
            targetSceneId: "scn_seed_02_4",
          },
          {
            id: "ch_02_2_b",
            label: "Drop into the alley substation",
            targetSceneId: "scn_seed_02_3",
          },
        ],
        cameraNote:
          "Dutch tilt whip-pan matching sprint across wet steel grates.",
      },
      {
        id: "scn_seed_02_3",
        orderIndex: 2,
        title: "Cut 03: Alley Substation",
        worldPack: "shibuya_rain",
        timeOfDay: "night",
        atmosphere: "rain",
        speakerName: "Kenji Oda",
        speakerCharacterId: "chr_seed_02_3",
        speakerEmotion: "pensive",
        speakerPosition: "center",
        narration:
          "Warm exhaust steam rises from iron vents, slicing the neon reflection across the service alley.",
        dialogue:
          "Wait before you run, Fujimoto. If that cartridge restores hospital telemetry, take the roof key and move.",
        choices: [
          {
            id: "ch_02_3_a",
            label: "Take the roof key to the uplink",
            targetSceneId: "scn_seed_02_4",
          },
          {
            id: "ch_02_3_b",
            label: "Reset to Cut 01 blocking",
            targetSceneId: "scn_seed_02_1",
          },
        ],
        cameraNote:
          "Static telephoto frame; steam vents bisect foreground.",
      },
      {
        id: "scn_seed_02_4",
        orderIndex: 3,
        title: "Cut 04: Dawn Uplink",
        worldPack: "shibuya_rain",
        timeOfDay: "dawn",
        atmosphere: "none",
        speakerName: "Kaito Fujimoto",
        speakerCharacterId: "chr_seed_02_1",
        speakerEmotion: "smiling",
        speakerPosition: "center",
        narration:
          "The rain breaks to crisp pale blue over Tokyo rooftops as the dish locks onto the backup satellite pass.",
        dialogue:
          "Signal checksum verified. The district relay is back online before the first commuter train.",
        choices: [
          {
            id: "ch_02_4_a",
            label: "Loop storyboard from Cut 01",
            targetSceneId: "scn_seed_02_1",
          },
        ],
        cameraNote:
          "Slow crane rise over clearing Tokyo skyline as transmission completes.",
      },
    ],
    reactions: [
      {
        id: "rxn_seed_02_1",
        visitorHash: "vis_02_alpha",
        kind: "spark",
        comment: "Love the explicit camera lens notes on every cut.",
      },
      {
        id: "rxn_seed_02_2",
        visitorHash: "vis_02_beta",
        kind: "applause",
        comment: "Pacing between Cut 02 and Cut 03 feels like an anime OVA.",
      },
    ],
  },
  {
    id: "prj_seed_03",
    releaseId: "rel_seed_03_v1",
    workspaceId: "ws_seed_studio_takahashi",
    authorId: "usr_seed_akira",
    title: "Aether Compass Chronicles",
    slug: "aether-compass-chronicles",
    tagline:
      "Chart the upper cloud archipelagos aboard the brass observatory vessel Halcyon-IV.",
    description:
      "An illustrated anime world atlas documenting high-altitude trade winds, astrolabe mechanics, and cloud-harbor landmarks across three playable chapters.",
    format: "world_atlas",
    genre: "Skyfaring Adventure",
    tags: ["airship", "worldbuilding", "atlas", "steampunk"],
    coverWorldPack: "skyship_observatory",
    coverAccent: "#b86b2a",
    viewCount: 3890,
    reactionCount: 192,
    createdAt: "2026-11-18T08:45:00.000Z",
    characters: [
      {
        id: "chr_seed_03_1",
        name: "Haru Aoyama",
        epithet: "Cloud Navigator",
        japaneseName: "青山 晴",
        role: "Skyship Captain",
        bio: "Plots safe thermal corridors across floating basalt reefs using brass sextants and wind chimes.",
        hairStyle: "ponytail",
        hairColor: "#4a3222",
        eyeColor: "#2d6a7a",
        accentColor: "#b86b2a",
        outfitStyle: "aviator",
        defaultEmotion: "smiling",
        stats: [
          { label: "Navigation", value: 94 },
          { label: "Courage", value: 91 },
          { label: "Craft", value: 78 },
          { label: "Aether", value: 83 },
        ],
      },
      {
        id: "chr_seed_03_2",
        name: "Yuki Hoshino",
        epithet: "Astrolabe Machinist",
        japaneseName: "星野 雪",
        role: "Chief Engineer",
        bio: "Calibrates the Halcyon-IV gyro-rings and maintains the high-altitude starlight logbook.",
        hairStyle: "twin_tails",
        hairColor: "#c9883b",
        eyeColor: "#3a5f8a",
        accentColor: "#154d8c",
        outfitStyle: "aviator",
        defaultEmotion: "surprised",
        stats: [
          { label: "Navigation", value: 76 },
          { label: "Courage", value: 82 },
          { label: "Craft", value: 97 },
          { label: "Aether", value: 90 },
        ],
      },
    ],
    scenes: [
      {
        id: "scn_seed_03_1",
        orderIndex: 0,
        title: "The Brass Astrolabe Deck",
        worldPack: "skyship_observatory",
        timeOfDay: "day",
        atmosphere: "none",
        speakerName: "Haru Aoyama",
        speakerCharacterId: "chr_seed_03_1",
        speakerEmotion: "smiling",
        speakerPosition: "left",
        narration:
          "Sunlight glints across copper rigging as cumulus towers rise past the observatory dome at twelve thousand feet.",
        dialogue:
          "Barometer is steady and the trade stream is open. Pick our survey bearing before the afternoon updraft.",
        choices: [
          {
            id: "ch_03_1_a",
            label: "Enter the Cumulus Spire Slipstream",
            targetSceneId: "scn_seed_03_2",
          },
          {
            id: "ch_03_1_b",
            label: "Climb straight to Meridian Zenith Watch",
            targetSceneId: "scn_seed_03_3",
          },
        ],
        cameraNote:
          "Broad panoramic horizon frame centered on the astrolabe ring.",
      },
      {
        id: "scn_seed_03_2",
        orderIndex: 1,
        title: "Cumulus Spire Slipstream",
        worldPack: "skyship_observatory",
        timeOfDay: "dusk",
        atmosphere: "embers",
        speakerName: "Yuki Hoshino",
        speakerCharacterId: "chr_seed_03_2",
        speakerEmotion: "determined",
        speakerPosition: "right",
        narration:
          "Amber furnace sparks trail the aft rudder as the hull skims a sunset ridge of dense cloud pillars.",
        dialogue:
          "Trimming the port stabilizer by four degrees. The old lighthouse spire is right where the chart predicted!",
        choices: [
          {
            id: "ch_03_2_a",
            label: "Log coordinates for night starlight watch",
            targetSceneId: "scn_seed_03_3",
          },
          {
            id: "ch_03_2_b",
            label: "Return to the main astrolabe deck",
            targetSceneId: "scn_seed_03_1",
          },
        ],
        cameraNote:
          "Tracking shot from the port rail looking back toward the glowing dome.",
      },
      {
        id: "scn_seed_03_3",
        orderIndex: 2,
        title: "Meridian Zenith Watch",
        worldPack: "skyship_observatory",
        timeOfDay: "night",
        atmosphere: "starlight",
        speakerName: "Haru Aoyama",
        speakerCharacterId: "chr_seed_03_1",
        speakerEmotion: "calm",
        speakerPosition: "center",
        narration:
          "Above the cloud sea, constellations reflect cleanly on the polished brass compass ring.",
        dialogue:
          "Every archipelago beacon is marked. Next expedition can cross the eastern shelf in half a day.",
        choices: [
          {
            id: "ch_03_3_a",
            label: "Restart atlas survey from Deck One",
            targetSceneId: "scn_seed_03_1",
          },
        ],
        cameraNote:
          "Slow overhead tilt from the starfield down to the illuminated compass table.",
      },
    ],
    reactions: [
      {
        id: "rxn_seed_03_1",
        visitorHash: "vis_03_alpha",
        kind: "spark",
        comment: "Wonderful skyship atlas atmosphere.",
      },
      {
        id: "rxn_seed_03_2",
        visitorHash: "vis_03_beta",
        kind: "bookmark",
        comment: "Clean worldbuilding structure for multi-chapter lore.",
      },
    ],
  },
  {
    id: "prj_seed_04",
    releaseId: "rel_seed_04_v1",
    workspaceId: "ws_seed_studio_takahashi",
    authorId: "usr_seed_akira",
    title: "Last Train to Sakuragaoka",
    slug: "last-train-to-sakuragaoka",
    tagline:
      "Two graduation letters, one hillside local line, and seven minutes before the final bell.",
    description:
      "A four-scene slice-of-life anime visual novel following film club seniors Minato and Mei along a spring commuter line overlooking cherry blossom hills.",
    format: "visual_novel",
    genre: "Slice of Life Romance",
    tags: ["sakura", "train", "academy", "slice-of-life"],
    coverWorldPack: "sakura_rail",
    coverAccent: "#c44d6b",
    viewCount: 2930,
    reactionCount: 175,
    createdAt: "2026-11-22T16:10:00.000Z",
    characters: [
      {
        id: "chr_seed_04_1",
        name: "Minato Hayakawa",
        epithet: "Film Club Archivist",
        japaneseName: "早川 湊",
        role: "Senior Student",
        bio: "Carries an 8mm sketchbook filled with station timings and sunset color studies.",
        hairStyle: "ponytail",
        hairColor: "#232836",
        eyeColor: "#485b7c",
        accentColor: "#3a5178",
        outfitStyle: "academy",
        defaultEmotion: "pensive",
        stats: [
          { label: "Empathy", value: 89 },
          { label: "Memory", value: 93 },
          { label: "Voice", value: 76 },
          { label: "Timing", value: 84 },
        ],
      },
      {
        id: "chr_seed_04_2",
        name: "Mei Sakurai",
        epithet: "Spring Conductor",
        japaneseName: "桜井 芽衣",
        role: "Class Rep",
        bio: "Organizes the graduation screening and refuses to leave any unsent letter behind on the platform.",
        hairStyle: "long_flowing",
        hairColor: "#3b242c",
        eyeColor: "#b34766",
        accentColor: "#c44d6b",
        outfitStyle: "academy",
        defaultEmotion: "smiling",
        stats: [
          { label: "Empathy", value: 94 },
          { label: "Memory", value: 86 },
          { label: "Voice", value: 91 },
          { label: "Timing", value: 88 },
        ],
      },
    ],
    scenes: [
      {
        id: "scn_seed_04_1",
        orderIndex: 0,
        title: "Platform Two in April",
        worldPack: "sakura_rail",
        timeOfDay: "dusk",
        atmosphere: "sakura",
        speakerName: "Mei Sakurai",
        speakerCharacterId: "chr_seed_04_2",
        speakerEmotion: "smiling",
        speakerPosition: "right",
        narration:
          "Cherry petals drift across the yellow safety line as the local two-car train chimes into Sakuragaoka Station.",
        dialogue:
          "You kept the film club projector reel in your bag! Sit by the hillside window before the bells start.",
        choices: [
          {
            id: "ch_04_1_a",
            label: "Open the sketchbook by the window seat",
            targetSceneId: "scn_seed_04_2",
          },
          {
            id: "ch_04_1_b",
            label: "Pause by the crossing gate mural",
            targetSceneId: "scn_seed_04_3",
          },
        ],
        cameraNote:
          "Medium shot along the platform bench with drifting foreground petals.",
      },
      {
        id: "scn_seed_04_2",
        orderIndex: 1,
        title: "Window Seat Sketchbook",
        worldPack: "sakura_rail",
        timeOfDay: "dusk",
        atmosphere: "sakura",
        speakerName: "Minato Hayakawa",
        speakerCharacterId: "chr_seed_04_1",
        speakerEmotion: "pensive",
        speakerPosition: "left",
        narration:
          "Warm sunset bars slide across the carriage floor as utility poles beat a quiet rhythm past the glass.",
        dialogue:
          "I drew every station stop from freshman autumn to today. The last page still needs a caption for the hilltop overlook.",
        choices: [
          {
            id: "ch_04_2_a",
            label: "Walk up to the Hilltop Overlook",
            targetSceneId: "scn_seed_04_4",
          },
          {
            id: "ch_04_2_b",
            label: "Step off at the crossing gate",
            targetSceneId: "scn_seed_04_3",
          },
        ],
        cameraNote:
          "Quiet side profile framed through the commuter car window.",
      },
      {
        id: "scn_seed_04_3",
        orderIndex: 2,
        title: "Crossing Gate Pause",
        worldPack: "sakura_rail",
        timeOfDay: "day",
        atmosphere: "sakura",
        speakerName: "Mei Sakurai",
        speakerCharacterId: "chr_seed_04_2",
        speakerEmotion: "surprised",
        speakerPosition: "center",
        narration:
          "The striped barrier arm lifts with a metallic clack, revealing the steep stairs lined with blossom branches.",
        dialogue:
          "Look at the station clock! If we climb the shortcut stairs right now, we will catch the bell from the ridge.",
        choices: [
          {
            id: "ch_04_3_a",
            label: "Climb to the Hilltop Overlook",
            targetSceneId: "scn_seed_04_4",
          },
        ],
        cameraNote:
          "High-key daylight framing up the stone stairs past the crossing signal.",
      },
      {
        id: "scn_seed_04_4",
        orderIndex: 3,
        title: "Hilltop Overlook Promise",
        worldPack: "sakura_rail",
        timeOfDay: "dawn",
        atmosphere: "sakura",
        speakerName: "Minato Hayakawa",
        speakerCharacterId: "chr_seed_04_1",
        speakerEmotion: "calm",
        speakerPosition: "center",
        narration:
          "The rail line curves like a silver ribbon below the hillside as both envelopes are tucked inside the sketchbook cover.",
        dialogue:
          "Next spring we screen the finished film right here at Platform Two. Deal?",
        choices: [
          {
            id: "ch_04_4_a",
            label: "Replay from Platform Two",
            targetSceneId: "scn_seed_04_1",
          },
        ],
        cameraNote:
          "Wide serene horizon overlook holding on the distant commuter train.",
      },
    ],
    reactions: [
      {
        id: "rxn_seed_04_1",
        visitorHash: "vis_04_alpha",
        kind: "applause",
        comment: "Warm nostalgic tone without overdoing effects.",
      },
      {
        id: "rxn_seed_04_2",
        visitorHash: "vis_04_beta",
        kind: "spark",
        comment: "Great slice-of-life dialogue rhythm.",
      },
    ],
  },
  {
    id: "prj_seed_05",
    releaseId: "rel_seed_05_v1",
    workspaceId: "ws_seed_hana_works",
    authorId: "usr_seed_hana",
    title: "Codex of the Astral Archive",
    slug: "codex-of-the-astral-archive",
    tagline:
      "Dossiers on the three keepers guarding ink-bound constellations beneath the sunken observatory.",
    description:
      "An interactive character codex presenting three arcane archivists, their attribute sheets, and guided starlit chambers inside the Astral Library.",
    format: "character_codex",
    genre: "Arcane Mystery",
    tags: ["codex", "library", "starlight", "characters"],
    coverWorldPack: "astral_library",
    coverAccent: "#3d4c7a",
    viewCount: 1210,
    reactionCount: 94,
    createdAt: "2026-11-26T12:15:00.000Z",
    characters: [
      {
        id: "chr_seed_05_1",
        name: "Rina Tsukishima",
        epithet: "Index Keeper",
        japaneseName: "月島 莉奈",
        role: "Lead Cataloger",
        bio: "Memorizes shelf coordinates across four concentric star-chart galleries without consulting a ledger.",
        hairStyle: "long_flowing",
        hairColor: "#1e2742",
        eyeColor: "#4c659e",
        accentColor: "#3d4c7a",
        outfitStyle: "academy",
        defaultEmotion: "calm",
        stats: [
          { label: "Arcana", value: 94 },
          { label: "Deduction", value: 91 },
          { label: "Stealth", value: 73 },
          { label: "Poise", value: 89 },
        ],
      },
      {
        id: "chr_seed_05_2",
        name: "Nagi Morita",
        epithet: "Whisper Restorer",
        japaneseName: "森田 凪",
        role: "Folio Binder",
        bio: "Repairs brittle celestial maps with silver thread and detects forged marginalia by ink scent.",
        hairStyle: "twin_tails",
        hairColor: "#473652",
        eyeColor: "#2d7a73",
        accentColor: "#2d6a7a",
        outfitStyle: "academy",
        defaultEmotion: "surprised",
        stats: [
          { label: "Arcana", value: 82 },
          { label: "Deduction", value: 85 },
          { label: "Stealth", value: 88 },
          { label: "Poise", value: 79 },
        ],
      },
      {
        id: "chr_seed_05_3",
        name: "Shinji Kuze",
        epithet: "Curator of Omissions",
        japaneseName: "久世 慎二",
        role: "Senior Archivist",
        bio: "Maintains the sealed vault where discontinued star charts await verification.",
        hairStyle: "ponytail",
        hairColor: "#343a46",
        eyeColor: "#9c662f",
        accentColor: "#9c662f",
        outfitStyle: "streetwear",
        defaultEmotion: "pensive",
        stats: [
          { label: "Arcana", value: 96 },
          { label: "Deduction", value: 95 },
          { label: "Stealth", value: 70 },
          { label: "Poise", value: 92 },
        ],
      },
    ],
    scenes: [
      {
        id: "scn_seed_05_1",
        orderIndex: 0,
        title: "The Hanging Lamp Rotunda",
        worldPack: "astral_library",
        timeOfDay: "night",
        atmosphere: "starlight",
        speakerName: "Rina Tsukishima",
        speakerCharacterId: "chr_seed_05_1",
        speakerEmotion: "calm",
        speakerPosition: "left",
        narration:
          "Brass astrolabe lanterns sway softly beneath a domed ceiling inked with winter constellations.",
        dialogue:
          "Welcome to the lower catalogue. Every folio in this rotunda maps a star that vanished from surface charts.",
        choices: [
          {
            id: "ch_05_1_a",
            label: "Inspect the Stacks of Forgotten Maps",
            targetSceneId: "scn_seed_05_2",
          },
          {
            id: "ch_05_1_b",
            label: "Request access to the Sealed Seventh Folio",
            targetSceneId: "scn_seed_05_3",
          },
        ],
        cameraNote:
          "Symmetrical architectural framing centering the hanging astrolabe lamps.",
      },
      {
        id: "scn_seed_05_2",
        orderIndex: 1,
        title: "Stacks of Forgotten Maps",
        worldPack: "astral_library",
        timeOfDay: "night",
        atmosphere: "starlight",
        speakerName: "Nagi Morita",
        speakerCharacterId: "chr_seed_05_2",
        speakerEmotion: "surprised",
        speakerPosition: "right",
        narration:
          "Rolling ladders glide past three-story oak shelves stacked with linen-wrapped celestial atlases.",
        dialogue:
          "Careful with that sleeve! The silver stitching glows whenever someone brings an uncatalogued star compass nearby.",
        choices: [
          {
            id: "ch_05_2_a",
            label: "Bring the folio to Shinji Kuze",
            targetSceneId: "scn_seed_05_3",
          },
          {
            id: "ch_05_2_b",
            label: "Return to the Rotunda index",
            targetSceneId: "scn_seed_05_1",
          },
        ],
        cameraNote:
          "Tall vertical corridor shot emphasizing towering bookshelves.",
      },
      {
        id: "scn_seed_05_3",
        orderIndex: 2,
        title: "The Sealed Seventh Folio",
        worldPack: "astral_library",
        timeOfDay: "dawn",
        atmosphere: "none",
        speakerName: "Shinji Kuze",
        speakerCharacterId: "chr_seed_05_3",
        speakerEmotion: "determined",
        speakerPosition: "center",
        narration:
          "High clerestory windows wash the oak reading desk in crisp dawn light as the wax clasp snaps open.",
        dialogue:
          "The seventh dossier is verified. Record your signature in the ledger so the archive stays complete.",
        choices: [
          {
            id: "ch_05_3_a",
            label: "Return to the Hanging Lamp Rotunda",
            targetSceneId: "scn_seed_05_1",
          },
        ],
        cameraNote:
          "Tabletop close-up pulling out to eye-level portrait of Shinji.",
      },
    ],
    reactions: [
      {
        id: "rxn_seed_05_1",
        visitorHash: "vis_05_alpha",
        kind: "bookmark",
        comment: "Character stat sheets are clean and readable.",
      },
      {
        id: "rxn_seed_05_2",
        visitorHash: "vis_05_beta",
        kind: "applause",
        comment: "Astral library backdrop looks crisp at dusk and night.",
      },
    ],
  },
  {
    id: "prj_seed_06",
    releaseId: "rel_seed_06_v1",
    workspaceId: "ws_seed_hana_works",
    authorId: "usr_seed_hana",
    title: "Kamakura Saltwind Summer",
    slug: "kamakura-saltwind-summer",
    tagline:
      "Sun-bleached stairways, cassette tapes, and coastal character sheets sketched between tides.",
    description:
      "A bright coastal character codex capturing summer sketchbook studies, seaside sound-recording walks, and twilight lighthouse scenes in Kamakura.",
    format: "character_codex",
    genre: "Coming of Age",
    tags: ["coastal", "summer", "kamakura", "codex"],
    coverWorldPack: "coastal_hilltown",
    coverAccent: "#2d6a7a",
    viewCount: 730,
    reactionCount: 61,
    createdAt: "2026-12-01T07:30:00.000Z",
    characters: [
      {
        id: "chr_seed_06_1",
        name: "Hinako Shimizu",
        epithet: "Tide Sketcher",
        japaneseName: "清水 日向子",
        role: "Illustrator",
        bio: "Draws watercolor harbor elevation sheets from the stone stairs overlooking Yuigahama Bay.",
        hairStyle: "bob_cut",
        hairColor: "#3a2d28",
        eyeColor: "#2d6a7a",
        accentColor: "#2d6a7a",
        outfitStyle: "streetwear",
        defaultEmotion: "smiling",
        stats: [
          { label: "Craft", value: 93 },
          { label: "Curiosity", value: 95 },
          { label: "Stamina", value: 80 },
          { label: "Harmony", value: 90 },
        ],
      },
      {
        id: "chr_seed_06_2",
        name: "Daiki Watanabe",
        epithet: "Seawall Cyclist",
        japaneseName: "渡辺 大樹",
        role: "Sound Collector",
        bio: "Cycles the coastal road with a compact field recorder capturing harbor bells, cicadas, and surf.",
        hairStyle: "short_spiky",
        hairColor: "#242933",
        eyeColor: "#5c4a38",
        accentColor: "#c95b2b",
        outfitStyle: "streetwear",
        defaultEmotion: "calm",
        stats: [
          { label: "Craft", value: 84 },
          { label: "Curiosity", value: 88 },
          { label: "Stamina", value: 92 },
          { label: "Harmony", value: 87 },
        ],
      },
    ],
    scenes: [
      {
        id: "scn_seed_06_1",
        orderIndex: 0,
        title: "Slope Above Yuigahama",
        worldPack: "coastal_hilltown",
        timeOfDay: "day",
        atmosphere: "none",
        speakerName: "Hinako Shimizu",
        speakerCharacterId: "chr_seed_06_1",
        speakerEmotion: "smiling",
        speakerPosition: "left",
        narration:
          "Whitewashed stucco walls frame a vivid strip of Pacific blue at the foot of the hillside stair.",
        dialogue:
          "The afternoon light is crisp today! Let's finish the harbor outline before the tide shifts.",
        choices: [
          {
            id: "ch_06_1_a",
            label: "Walk down to the Seawall Tape Deck",
            targetSceneId: "scn_seed_06_2",
          },
          {
            id: "ch_06_1_b",
            label: "Head straight to Lighthouse Lantern Break",
            targetSceneId: "scn_seed_06_3",
          },
        ],
        cameraNote:
          "Bright daylight establishing shot down the coastal hillside stairs.",
      },
      {
        id: "scn_seed_06_2",
        orderIndex: 1,
        title: "Seawall Tape Deck",
        worldPack: "coastal_hilltown",
        timeOfDay: "dusk",
        atmosphere: "sakura",
        speakerName: "Daiki Watanabe",
        speakerCharacterId: "chr_seed_06_2",
        speakerEmotion: "calm",
        speakerPosition: "right",
        narration:
          "Sea spray cools the concrete breakwater while a yellow cassette reel spins steadily inside the recorder.",
        dialogue:
          "Listen to track four. You can hear the Enoden crossing bell right behind the low tide.",
        choices: [
          {
            id: "ch_06_2_a",
            label: "Stay until Lighthouse Lantern Break",
            targetSceneId: "scn_seed_06_3",
          },
          {
            id: "ch_06_2_b",
            label: "Climb back to the hillside slope",
            targetSceneId: "scn_seed_06_1",
          },
        ],
        cameraNote:
          "Golden-hour medium shot along the breakwater rail.",
      },
      {
        id: "scn_seed_06_3",
        orderIndex: 2,
        title: "Lighthouse Lantern Break",
        worldPack: "coastal_hilltown",
        timeOfDay: "night",
        atmosphere: "starlight",
        speakerName: "Hinako Shimizu",
        speakerCharacterId: "chr_seed_06_1",
        speakerEmotion: "smiling",
        speakerPosition: "center",
        narration:
          "The harbor beacon sweeps slowly over dark water while stars sharpen above the breakwater.",
        dialogue:
          "Six character plates and three sound tapes complete. Tomorrow we print the summer zine.",
        choices: [
          {
            id: "ch_06_3_a",
            label: "Return to the Slope Above Yuigahama",
            targetSceneId: "scn_seed_06_1",
          },
        ],
        cameraNote:
          "Calm wide night composition with subtle beacon sweep on the horizon.",
      },
    ],
    reactions: [
      {
        id: "rxn_seed_06_1",
        visitorHash: "vis_06_alpha",
        kind: "applause",
        comment: "Feels like a breezy summer anime key-art booklet.",
      },
      {
        id: "rxn_seed_06_2",
        visitorHash: "vis_06_beta",
        kind: "spark",
        comment: "Clean coastal palette and tight three-scene arc.",
      },
    ],
  },
];

const EVENT_TYPES: readonly AnalyticsEventType[] = [
  "pageview",
  "scene_view",
  "choice_click",
  "embed_view",
];
const REFERRERS = [
  "https://lyra.host/explore",
  "https://x.com",
  "https://github.com",
  "",
] as const;
const UTM_SOURCES = ["explore", "creator_profile", "embed", "launch"] as const;
const COUNTRIES = ["JP", "US", "VN", "GB", "DE", "SG"] as const;

export async function seedDatabase(overrideDb?: LyraDb): Promise<SeedResult> {
  const db = overrideDb ?? getDb();
  // Compute scrypt password hash asynchronously BEFORE synchronous better-sqlite3 transaction
  const akiraHash = await hashPassword(DEMO_PASSWORD);
  const hanaHash = await hashPassword(DEMO_PASSWORD);
  const passwordByUserId: Record<string, string> = {
    usr_seed_akira: akiraHash,
    usr_seed_hana: hanaHash,
  };

  const userById = new Map(SEED_USERS.map((u) => [u.id, u]));
  const baseNowMs = Date.now();

  let sceneCount = 0;
  let characterCount = 0;
  let deployLogCount = 0;
  let analyticsEventCount = 0;
  let reactionCount = 0;

  db.transaction((tx) => {
    for (const u of SEED_USERS) {
      tx.insert(users)
        .values({
          id: u.id,
          email: u.email,
          passwordHash: passwordByUserId[u.id],
          displayName: u.displayName,
          handle: u.handle,
          bio: u.bio,
          avatarPalette: u.avatarPalette,
          createdAt: u.createdAt,
          updatedAt: u.createdAt,
        })
        .onConflictDoNothing()
        .run();
    }

    for (const ws of SEED_WORKSPACES) {
      tx.insert(workspaces)
        .values({
          id: ws.id,
          name: ws.name,
          slug: ws.slug,
          ownerId: ws.ownerId,
          plan: ws.plan,
          monthlyVisitsUsed: ws.monthlyVisitsUsed,
          storageBytesUsed: ws.storageBytesUsed,
          aiCreditsUsed: ws.aiCreditsUsed,
          spendingCapCents: ws.spendingCapCents,
          createdAt: ws.createdAt,
          updatedAt: ws.createdAt,
        })
        .onConflictDoNothing()
        .run();

      tx.insert(workspaceMembers)
        .values({
          id: ws.memberId,
          workspaceId: ws.id,
          userId: ws.ownerId,
          role: "owner",
          invitedEmail: ws.ownerEmail,
          createdAt: ws.createdAt,
        })
        .onConflictDoNothing()
        .run();
    }

    SEED_PROJECTS.forEach((p, projectIndex) => {
      const author = userById.get(p.authorId);
      if (!author) {
        throw new Error(`Missing seed author ${p.authorId}`);
      }

      tx.insert(projects)
        .values({
          id: p.id,
          workspaceId: p.workspaceId,
          authorId: p.authorId,
          title: p.title,
          slug: p.slug,
          tagline: p.tagline,
          description: p.description,
          format: p.format,
          genre: p.genre,
          tagsJson: JSON.stringify(p.tags),
          coverWorldPack: p.coverWorldPack,
          coverAccent: p.coverAccent,
          visibility: "public",
          accessPasswordHash: null,
          status: "published",
          activeReleaseId: null,
          forkedFromProjectId: null,
          allowEmbed: 1,
          allowFork: 1,
          viewCount: p.viewCount,
          reactionCount: p.reactionCount,
          createdAt: p.createdAt,
          updatedAt: p.createdAt,
        })
        .onConflictDoNothing()
        .run();

      for (const c of p.characters) {
        characterCount += 1;
        tx.insert(characters)
          .values({
            id: c.id,
            projectId: p.id,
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
            statsJson: JSON.stringify(c.stats),
            createdAt: p.createdAt,
            updatedAt: p.createdAt,
          })
          .onConflictDoNothing()
          .run();
      }

      for (const s of p.scenes) {
        sceneCount += 1;
        tx.insert(scenes)
          .values({
            id: s.id,
            projectId: p.id,
            orderIndex: s.orderIndex,
            title: s.title,
            worldPack: s.worldPack,
            timeOfDay: s.timeOfDay,
            atmosphere: s.atmosphere,
            speakerName: s.speakerName,
            speakerCharacterId: s.speakerCharacterId,
            speakerEmotion: s.speakerEmotion,
            speakerPosition: s.speakerPosition,
            narration: s.narration,
            dialogue: s.dialogue,
            choicesJson: JSON.stringify(s.choices),
            cameraNote: s.cameraNote,
            createdAt: p.createdAt,
            updatedAt: p.createdAt,
          })
          .onConflictDoNothing()
          .run();
      }

      const snapshot: ReleaseSnapshot = {
        schemaVersion: 1,
        versionNumber: 1,
        publishedAt: p.createdAt,
        project: {
          id: p.id,
          slug: p.slug,
          title: p.title,
          tagline: p.tagline,
          description: p.description,
          format: p.format,
          genre: p.genre,
          tags: p.tags,
          coverWorldPack: p.coverWorldPack,
          coverAccent: p.coverAccent,
          allowEmbed: true,
          allowFork: true,
          author: {
            id: author.id,
            displayName: author.displayName,
            handle: author.handle,
            avatarPalette: author.avatarPalette,
          },
        },
        scenes: p.scenes.map((s) => ({
          id: s.id,
          orderIndex: s.orderIndex,
          title: s.title,
          worldPack: s.worldPack,
          timeOfDay: s.timeOfDay,
          atmosphere: s.atmosphere,
          speakerName: s.speakerName,
          speakerCharacterId: s.speakerCharacterId,
          speakerEmotion: s.speakerEmotion,
          speakerPosition: s.speakerPosition,
          narration: s.narration,
          dialogue: s.dialogue,
          choices: s.choices,
          cameraNote: s.cameraNote,
        })),
        characters: p.characters.map((c) => ({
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
          stats: c.stats,
        })),
        studioMetadata: {
          sceneCount: p.scenes.length,
          characterCount: p.characters.length,
          worldPacksUsed: Array.from(new Set(p.scenes.map((s) => s.worldPack))),
        },
      };

      const snapshotJson = JSON.stringify(snapshot);
      const assetHash = crypto
        .createHash("sha256")
        .update(snapshotJson)
        .digest("hex");
      const sizeBytes = Buffer.byteLength(snapshotJson, "utf8");

      tx.insert(releases)
        .values({
          id: p.releaseId,
          projectId: p.id,
          versionNumber: 1,
          commitMessage: "Initial studio publish",
          snapshotJson,
          assetHash,
          sizeBytes,
          status: "live",
          publishedById: p.authorId,
          createdAt: p.createdAt,
        })
        .onConflictDoNothing()
        .run();

      tx.update(projects)
        .set({ activeReleaseId: p.releaseId })
        .where(and(eq(projects.id, p.id), isNull(projects.activeReleaseId)))
        .run();

      const idxCode = String(projectIndex + 1).padStart(2, "0");
      const baseTime = Date.parse(p.createdAt);
      const steps: Array<{ n: number; step: string; message: string }> = [
        {
          n: 1,
          step: "validate",
          message: `Validated ${p.scenes.length} scenes and ${p.characters.length} character sheets for ${p.slug}.`,
        },
        {
          n: 2,
          step: "snapshot",
          message: `Built immutable release v1 bundle (${sizeBytes} bytes, sha256:${assetHash.slice(0, 12)}).`,
        },
        {
          n: 3,
          step: "activate",
          message: `Activated live hosted showcase at /s/${p.slug}.`,
        },
      ];

      for (const entry of steps) {
        deployLogCount += 1;
        tx.insert(deployLogs)
          .values({
            id: `dlog_seed_${idxCode}_${entry.n}`,
            releaseId: p.releaseId,
            projectId: p.id,
            level: "info",
            step: entry.step,
            message: entry.message,
            createdAt: new Date(baseTime + entry.n * 1000).toISOString(),
          })
          .onConflictDoNothing()
          .run();
      }

      for (let e = 1; e <= 16; e += 1) {
        analyticsEventCount += 1;
        const dayOffset = 6 - (e % 7);
        const eventTimestamp = new Date(
          baseNowMs - dayOffset * 24 * 60 * 60 * 1000 - e * 60_000,
        ).toISOString();
        const scene = p.scenes[(e - 1) % p.scenes.length];
        const visitorNum = ((e - 1) % 8) + 1;
        const visitorHash = crypto
          .createHash("sha256")
          .update(`seed-visitor-${idxCode}-${visitorNum}`)
          .digest("hex")
          .slice(0, 24);

        tx.insert(analyticsEvents)
          .values({
            id: `evt_seed_${idxCode}_${String(e).padStart(2, "0")}`,
            projectId: p.id,
            releaseId: p.releaseId,
            eventType: EVENT_TYPES[(e - 1) % EVENT_TYPES.length],
            sceneId: scene.id,
            visitorHash,
            referrer: REFERRERS[(e - 1) % REFERRERS.length],
            utmSource: UTM_SOURCES[(e - 1) % UTM_SOURCES.length],
            country: COUNTRIES[(projectIndex + e) % COUNTRIES.length],
            createdAt: eventTimestamp,
          })
          .onConflictDoNothing()
          .run();
      }

      for (const r of p.reactions) {
        reactionCount += 1;
        tx.insert(reactions)
          .values({
            id: r.id,
            projectId: p.id,
            visitorHash: r.visitorHash,
            kind: r.kind,
            comment: r.comment,
            createdAt: p.createdAt,
          })
          .onConflictDoNothing()
          .run();
      }
    });
  });

  return {
    users: SEED_USERS.length,
    workspaces: SEED_WORKSPACES.length,
    workspaceMembers: SEED_WORKSPACES.length,
    projects: SEED_PROJECTS.length,
    scenes: sceneCount,
    characters: characterCount,
    releases: SEED_PROJECTS.length,
    deployLogs: deployLogCount,
    analyticsEvents: analyticsEventCount,
    reactions: reactionCount,
  };
}

function isDirectExecution(): boolean {
  const entry = process.argv[1];
  if (!entry) {
    return false;
  }
  try {
    const resolvedEntry = fs.realpathSync(path.resolve(entry));
    return import.meta.url === pathToFileURL(resolvedEntry).href;
  } catch {
    return false;
  }
}

if (isDirectExecution()) {
  seedDatabase()
    .then((summary) => {
      console.log("[lyra] Database seeded cleanly:", JSON.stringify(summary));
    })
    .catch((err) => {
      console.error("[lyra] Seed failed:", err);
      process.exit(1);
    });
}
