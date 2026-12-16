import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { hexColorSchema } from "@/app/api/projects/_helpers";
import {
  assertSafeExternalUrl,
  BedrockProvider,
  ByokProvider,
  generateCreativeAssist,
  GENERATION_MODES,
  getProviderStatuses,
  LyraCelEngineProvider,
  parseAndValidateDraft,
  ProviderError,
  type DnsLookupFn,
} from "@/lib/providers";

const ENV_KEYS = [
  "AWS_REGION",
  "AWS_ACCESS_KEY_ID",
  "AWS_SECRET_ACCESS_KEY",
  "BEDROCK_MODEL_ID",
  "BYOK_API_URL",
  "BYOK_ENDPOINT",
  "BYOK_API_KEY",
  "BYOK_MODEL",
] as const;

describe("F08 Pluggable AI Providers & SSRF Security", () => {
  const savedEnv: Record<string, string | undefined> = {};

  beforeEach(() => {
    for (const key of ENV_KEYS) {
      savedEnv[key] = process.env[key];
      delete process.env[key];
    }
  });

  afterEach(() => {
    for (const key of ENV_KEYS) {
      if (savedEnv[key] === undefined) {
        delete process.env[key];
      } else {
        process.env[key] = savedEnv[key];
      }
    }
  });

  it("blocks all private, loopback, metadata, mapped-IPv6, non-http, and private-DNS SSRF vectors", async () => {
    const blockedUrls = [
      "http://localhost/v1/chat/completions",
      "http://localhost./v1/chat/completions",
      "http://sub.localhost/v1",
      "http://api.local/v1",
      "http://service.internal/v1",
      "http://metadata.google.internal/computeMetadata/v1/",
      "http://127.0.0.1/v1",
      "http://127.1/v1",
      "http://0x7f000001/v1",
      "http://2130706433/v1",
      "http://0177.0.0.1/v1",
      "http://10.0.0.1/v1",
      "http://172.16.0.1/v1",
      "http://192.168.1.1/v1",
      "http://169.254.169.254/latest/meta-data/",
      "http://100.64.0.1/v1",
      "http://0.0.0.0/v1",
      "http://224.0.0.1/v1",
      "http://255.255.255.255/v1",
      "http://[::1]/v1",
      "http://[::]/v1",
      "http://[::ffff:127.0.0.1]/v1",
      "http://[::ffff:7f00:1]/v1",
      "http://[::ffff:169.254.169.254]/v1",
      "http://[::ffff:10.0.0.1]/v1",
      "http://[fc00::1]/v1",
      "http://[fe80::1]/v1",
      "http://[64:ff9b::169.254.169.254]/v1",
      "http://[2002:7f00:0001::1]/v1",
      "http://[2002:5db8:d822::1]/v1", // 6to4 blocked unconditionally
      "http://[::ffff:0:127.0.0.1]/v1", // RFC 2765 IPv4-translated loopback
      "http://[::ffff:0:169.254.169.254]/v1", // RFC 2765 IPv4-translated metadata
      "http://[2001:0:4136:e378:8000:63bf:3fff:fdd2]/v1", // Teredo (2001::/23)
      "http://[2001:2::1]/v1", // Benchmarking (2001::/23)
      "http://[2001:10::1]/v1", // ORCHID (2001::/23)
      "http://[2001:db8::1]/v1", // Documentation
      "http://[3fff::1]/v1", // RFC 9637 Documentation
      "http://[4000::1]/v1", // Non-global unallocated IPv6
      "file:///etc/passwd",
      "ftp://example.com/v1",
      "https://user:pass@api.example.com/v1",
    ];

    const publicLookup: DnsLookupFn = async () => [
      { address: "93.184.216.34", family: 4 },
    ];

    for (const url of blockedUrls) {
      await expect(
        assertSafeExternalUrl(url, { lookup: publicLookup }),
      ).rejects.toMatchObject({
        code: "SSRF_BLOCKED",
        status: 400,
      });
    }

    // DNS rebinding / private IP resolution checks (including mixed public + IPv4-translated IPv6)
    const privateDnsPayloads = [
      [{ address: "127.0.0.1", family: 4 }],
      [{ address: "169.254.169.254", family: 4 }],
      [{ address: "fe80::1", family: 6 }],
      [
        { address: "93.184.216.34", family: 4 },
        { address: "10.0.0.5", family: 4 },
      ],
      [
        { address: "93.184.216.34", family: 4 },
        { address: "::ffff:0:127.0.0.1", family: 6 },
      ],
      [
        { address: "93.184.216.34", family: 4 },
        { address: "2001:0:4136:e378:8000:63bf:3fff:fdd2", family: 6 },
      ],
    ];

    for (const records of privateDnsPayloads) {
      await expect(
        assertSafeExternalUrl("https://rebind.example.test/v1", {
          lookup: async () => records,
        }),
      ).rejects.toMatchObject({ code: "SSRF_BLOCKED" });
    }

    // Valid public IPv4 hostname, Global Unicast IPv6, and public IPv4-mapped IPv6 pass cleanly
    const safeUrl = await assertSafeExternalUrl(
      "https://api.example.com/v1/chat/completions",
      { lookup: publicLookup },
    );
    expect(safeUrl.hostname).toBe("api.example.com");

    const safeIpv6 = await assertSafeExternalUrl(
      "https://[2606:2800:220:1:248:1893:25c8:1946]/v1",
      { lookup: publicLookup },
    );
    expect(safeIpv6.protocol).toBe("https:");

    const safeMappedPublic = await assertSafeExternalUrl(
      "https://[::ffff:93.184.216.34]/v1",
      { lookup: publicLookup },
    );
    expect(safeMappedPublic.protocol).toBe("https:");
  });

  it("blocks HTTP 3xx redirects in ByokProvider and succeeds against mocked public endpoint", async () => {
    const publicLookup: DnsLookupFn = async () => [
      { address: "93.184.216.34", family: 4 },
    ];

    const redirectProvider = new ByokProvider({
      lookup: publicLookup,
      fetchFn: async () =>
        new Response(null, {
          status: 302,
          headers: { Location: "http://169.254.169.254/latest/meta-data/" },
        }),
    });

    await expect(
      redirectProvider.generate({
        mode: "scene_script",
        prompt: "Rainy Shibuya dusk",
        byok: {
          endpoint: "https://api.example.com/v1",
          apiKey: "sk-test-token",
        },
      }),
    ).rejects.toMatchObject({ code: "SSRF_BLOCKED", status: 400 });

    let lookupCount = 0;
    let capturedUrl = "";
    const okProvider = new ByokProvider({
      lookup: async (host) => {
        lookupCount += 1;
        return publicLookup(host);
      },
      fetchFn: async (input) => {
        capturedUrl = String(input);
        return new Response(
          JSON.stringify({
            choices: [
              {
                message: {
                  content: JSON.stringify({
                    mode: "art_direction",
                    worldPack: "shibuya_rain",
                    timeOfDay: "night",
                    atmosphere: "rain",
                    speakerEmotion: "pensive",
                    speakerPosition: "left",
                    coverAccent: "#1d4e89",
                    cameraNote: "35mm low tracking shot across crosswalk.",
                    lightingSummary: "Cool rain reflections against amber windows.",
                    paletteNotes: ["Key light: wet asphalt sheen."],
                  }),
                },
              },
            ],
          }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        );
      },
    });

    const result = await okProvider.generate({
      mode: "art_direction",
      prompt: "Rainy Shibuya night",
      byok: {
        endpoint: "https://api.example.com/v1",
        apiKey: "sk-test-token",
        model: "custom-anime-v1",
      },
    });

    expect(lookupCount).toBe(1);
    expect(capturedUrl).toBe("https://api.example.com/v1/chat/completions");
    expect(result.providerUsed).toBe("byok");
    expect(result.model).toBe("custom-anime-v1");
    expect(result.draft.mode).toBe("art_direction");
    if (result.draft.mode === "art_direction") {
      expect(result.draft.worldPack).toBe("shibuya_rain");
      expect(result.draft.coverAccent).toBe("#1d4e89");
    }
  });

  it("supports AWS Bedrock ConverseCommand via injected SDK runner and parses fenced JSON", async () => {
    process.env.AWS_REGION = "us-east-1";
    process.env.AWS_ACCESS_KEY_ID = "AKIA_TEST_KEY";
    process.env.AWS_SECRET_ACCESS_KEY = "test-secret";
    process.env.BEDROCK_MODEL_ID = "anthropic.claude-3-5-sonnet-20241022-v2:0";

    let capturedModelId = "";
    const bedrock = new BedrockProvider({
      sendCommand: async (input) => {
        capturedModelId = input.modelId ?? "";
        return {
          $metadata: { httpStatusCode: 200 },
          output: {
            message: {
              role: "assistant",
              content: [
                {
                  text: [
                    "```json",
                    JSON.stringify({
                      mode: "character_concept",
                      name: "Kaito Morimoto",
                      epithet: "Torii Bellkeeper",
                      japaneseName: "森本 海斗",
                      role: "Guardian",
                      bio: "Guards the hilltop lantern path above Kyoto.",
                      hairStyle: "short_spiky",
                      hairColor: 'javascript:alert(1)',
                      eyeColor: "#1d4e89",
                      accentColor: "#c50516",
                      outfitStyle: "shrine",
                      defaultEmotion: "determined",
                      stats: [{ label: "Resolve", value: 92 }],
                    }),
                    "```",
                  ].join("\n"),
                },
              ],
            },
          },
          stopReason: "end_turn",
          usage: { inputTokens: 100, outputTokens: 100, totalTokens: 200 },
          metrics: { latencyMs: 120 },
        };
      },
    });

    expect(bedrock.isConfigured()).toBe(true);
    const result = await bedrock.generate({
      mode: "character_concept",
      prompt: "Kyoto shrine guardian",
    });

    expect(capturedModelId).toBe("anthropic.claude-3-5-sonnet-20241022-v2:0");
    expect(result.providerUsed).toBe("bedrock");
    expect(result.draft.mode).toBe("character_concept");
    if (result.draft.mode === "character_concept") {
      expect(result.draft.name).toBe("Kaito Morimoto");
      // Malicious color from LLM output is sanitized to safe default
      expect(result.draft.hairColor).toBe("#1f2430");
    }
  });

  it("generates deterministic, prompt-aware drafts across all 4 modes with LyraCelEngineProvider", async () => {
    const engine = new LyraCelEngineProvider();
    expect(engine.isConfigured()).toBe(true);

    for (const mode of GENERATION_MODES) {
      const a = await engine.generate({
        mode,
        prompt: "A twilight duel beneath sakura rail crossing signals",
        context: {
          projectTitle: "Last Train to Sakuragaoka",
          existingCharacters: [{ id: "chr_1", name: "Mio Sakuragi" }],
          existingScenes: [
            { id: "scn_1", title: "Platform One" },
            { id: "scn_2", title: "Signal Bridge" },
          ],
        },
      });
      const b = await engine.generate({
        mode,
        prompt: "A twilight duel beneath sakura rail crossing signals",
        context: {
          projectTitle: "Last Train to Sakuragaoka",
          existingCharacters: [{ id: "chr_1", name: "Mio Sakuragi" }],
          existingScenes: [
            { id: "scn_1", title: "Platform One" },
            { id: "scn_2", title: "Signal Bridge" },
          ],
        },
      });

      expect(a).toEqual(b);
      expect(a.providerUsed).toBe("lyra_cel");
      expect(a.draft.mode).toBe(mode);
    }

    // Default statuses report lyra_cel active when no external keys are set
    const status = getProviderStatuses();
    expect(status.defaultProvider).toBe("lyra_cel");
    expect(status.providers.map((p) => p.id)).toEqual([
      "bedrock",
      "byok",
      "lyra_cel",
    ]);
  });

  it("falls back to Lyra Cel Engine on transient upstream error in auto mode, but never bypasses SSRF_BLOCKED", async () => {
    process.env.AWS_REGION = "us-east-1";
    process.env.AWS_ACCESS_KEY_ID = "AKIA_TEST";
    process.env.AWS_SECRET_ACCESS_KEY = "SECRET";
    process.env.BEDROCK_MODEL_ID = "test-model";

    const failingBedrock = new BedrockProvider({
      sendCommand: async () => {
        throw new Error("Simulated upstream 503");
      },
    });

    const fallbackRes = await generateCreativeAssist(
      { mode: "scene_script", prompt: "Kyoto dusk shrine scene", provider: "auto" },
      { bedrock: failingBedrock },
    );
    expect(fallbackRes.providerUsed).toBe("lyra_cel");
    expect(fallbackRes.fallbackUsed).toBe(true);
    expect(fallbackRes.fallbackReason).toContain("PROVIDER_UPSTREAM_ERROR");

    // SSRF error in auto mode MUST NOT fall back
    delete process.env.AWS_REGION;
    const ssrfByok = new ByokProvider();
    await expect(
      generateCreativeAssist(
        {
          mode: "scene_script",
          prompt: "Bypass attempt",
          provider: "auto",
          byok: {
            endpoint: "http://169.254.169.254/latest/meta-data/",
            apiKey: "sk-test",
          },
        },
        { byok: ssrfByok },
      ),
    ).rejects.toBeInstanceOf(ProviderError);
  });

  it("normalizes character_concept and art_direction colors strictly to lowercase #rrggbb compatible with CRUD hexColorSchema (FIX-5 regression)", () => {
    const charDraft = parseAndValidateDraft(
      "character_concept",
      JSON.stringify({
        mode: "character_concept",
        name: "Sora Hayashi",
        epithet: "Rain Courier",
        japaneseName: "林 空",
        role: "Scout",
        bio: "Carries sealed cel frames across Shibuya platforms before midnight.",
        hairStyle: "bob_cut",
        hairColor: "rgb(31, 36, 48)",
        eyeColor: "#AbC",
        accentColor: "oklch(0.52 0.21 27)",
        outfitStyle: "streetwear",
        defaultEmotion: "calm",
        stats: [{ label: "Agility", value: 86 }],
      }),
      "bedrock",
    );

    expect(charDraft.mode).toBe("character_concept");
    if (charDraft.mode === "character_concept") {
      expect(charDraft.hairColor).toBe("#1f2430");
      expect(charDraft.eyeColor).toBe("#aabbcc");
      expect(charDraft.accentColor).toBe("#c50516");
      // Every normalized color MUST pass F09's strict hexColorSchema
      expect(hexColorSchema.parse(charDraft.hairColor)).toBe("#1f2430");
      expect(hexColorSchema.parse(charDraft.eyeColor)).toBe("#aabbcc");
      expect(hexColorSchema.parse(charDraft.accentColor)).toBe("#c50516");
    }

    const alphaHexChar = parseAndValidateDraft(
      "character_concept",
      JSON.stringify({
        mode: "character_concept",
        name: "Ren Tachibana",
        bio: "Keeper of the brass compass.",
        hairColor: "#1f2430ff",
        eyeColor: "#1D4E89",
        accentColor: "rgba(197, 5, 22, 0.8)",
      }),
      "byok",
    );
    expect(alphaHexChar.mode).toBe("character_concept");
    if (alphaHexChar.mode === "character_concept") {
      expect(alphaHexChar.hairColor).toBe("#1f2430");
      expect(alphaHexChar.eyeColor).toBe("#1d4e89");
      expect(alphaHexChar.accentColor).toBe("#c50516");
      expect(hexColorSchema.parse(alphaHexChar.hairColor)).toBe("#1f2430");
      expect(hexColorSchema.parse(alphaHexChar.eyeColor)).toBe("#1d4e89");
      expect(hexColorSchema.parse(alphaHexChar.accentColor)).toBe("#c50516");
    }

    const artNonHex = parseAndValidateDraft(
      "art_direction",
      JSON.stringify({
        mode: "art_direction",
        worldPack: "kyoto_shrine",
        timeOfDay: "dusk",
        atmosphere: "sakura",
        speakerEmotion: "determined",
        speakerPosition: "center",
        coverAccent: "oklch(0.52 0.21 27)",
        cameraNote: "28mm low push-in.",
        lightingSummary: "Warm lantern rim against cool slate shadows.",
        paletteNotes: ["Key light: warm amber."],
      }),
      "byok",
    );
    expect(artNonHex.mode).toBe("art_direction");
    if (artNonHex.mode === "art_direction") {
      expect(artNonHex.coverAccent).toBe("#c50516");
      expect(hexColorSchema.parse(artNonHex.coverAccent)).toBe("#c50516");
    }

    const artShortHex = parseAndValidateDraft(
      "art_direction",
      JSON.stringify({
        mode: "art_direction",
        worldPack: "coastal_hilltown",
        timeOfDay: "day",
        atmosphere: "none",
        speakerEmotion: "smiling",
        speakerPosition: "right",
        coverAccent: "#2A8",
        cameraNote: "50mm harbor panorama.",
        lightingSummary: "Crisp coastal daylight.",
        paletteNotes: ["Sky: sunlit azure."],
      }),
      "bedrock",
    );
    expect(artShortHex.mode).toBe("art_direction");
    if (artShortHex.mode === "art_direction") {
      expect(artShortHex.coverAccent).toBe("#22aa88");
      expect(hexColorSchema.parse(artShortHex.coverAccent)).toBe("#22aa88");
    }
  });
});
