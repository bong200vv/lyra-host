import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import {
  escapeXml,
  getMediaCdnBaseUrl,
  getWorldBackdropMediaUrls,
  KEY_VISUAL_COVER_SLUGS,
  makeDeterministicId,
  renderCharacterPortraitSvg,
  renderWorldBackdropSvg,
  resolveProjectCoverUrl,
  sanitizeColor,
  svgToDataUri,
  WORLD_PACK_HERO_TIME,
} from "@/lib/anime-art";
import {
  EMOTIONS,
  HAIR_STYLES,
  OUTFIT_STYLES,
  TIME_OF_DAYS,
  WORLD_PACKS,
  type CharacterAppearance,
  type TimeOfDay,
  type WorldPack,
} from "@/lib/types";

describe("F07 Lyra Anime Cel Art Engine", () => {
  it("renders all 6 world packs x 4 times of day as crisp, self-contained, distinct SVGs", () => {
    const rendered = new Set<string>();

    for (const pack of WORLD_PACKS) {
      for (const timeOfDay of TIME_OF_DAYS) {
        const svg = renderWorldBackdropSvg(pack, timeOfDay);
        expect(svg.startsWith("<svg ")).toBe(true);
        expect(svg.endsWith("</svg>")).toBe(true);
        expect(svg).toContain('width="960"');
        expect(svg).toContain('height="540"');
        expect(svg).toContain('viewBox="0 0 960 540"');

        // Zero external subresources (excluding standard W3C SVG xmlns), zero executable markup, zero radialGradient
        const withoutXmlns = svg.replace('xmlns="http://www.w3.org/2000/svg"', "");
        expect(withoutXmlns).not.toMatch(/https?:\/\//i);
        expect(svg).not.toMatch(/<script/i);
        expect(svg).not.toMatch(/on(?:load|error|click)\s*=/i);
        expect(svg).not.toMatch(/javascript:/i);
        expect(svg).not.toMatch(/<foreignObject/i);
        expect(svg).not.toMatch(/xlink:href/i);
        expect(svg).not.toMatch(/<radialGradient/i);

        rendered.add(svg);
      }
    }

    expect(rendered.size).toBe(WORLD_PACKS.length * TIME_OF_DAYS.length);
  });

  it("renders all 5 hairstyles x 5 outfits x 5 emotions as distinct, valid portraits", () => {
    const rendered = new Set<string>();

    for (const hairStyle of HAIR_STYLES) {
      for (const outfitStyle of OUTFIT_STYLES) {
        for (const emotion of EMOTIONS) {
          const character: CharacterAppearance = {
            name: "黒澤 蓮司",
            hairStyle,
            hairColor: "#243045",
            eyeColor: "#1d4e89",
            accentColor: "#c50516",
            outfitStyle,
            defaultEmotion: emotion,
          };
          const svg = renderCharacterPortraitSvg(character, emotion);
          expect(svg.startsWith("<svg ")).toBe(true);
          expect(svg.endsWith("</svg>")).toBe(true);
          expect(svg).toContain('viewBox="0 0 320 380"');
          expect(svg).toContain("#243045");
          expect(svg).toContain("#1d4e89");
          expect(svg).toContain("#c50516");
          expect(svg).not.toMatch(/<script|onload=|javascript:|<foreignObject|<radialGradient/i);
          rendered.add(svg);
        }
      }
    }

    expect(rendered.size).toBe(
      HAIR_STYLES.length * OUTFIT_STYLES.length * EMOTIONS.length,
    );
  });

  it("sanitizes colors strictly and blocks XSS / CSS injection payloads", () => {
    expect(sanitizeColor("#abc")).toBe("#abc");
    expect(sanitizeColor("#c50516")).toBe("#c50516");
    expect(sanitizeColor("#c50516cc")).toBe("#c50516cc");
    expect(sanitizeColor("rgb(20, 40, 60)")).toBe("rgb(20, 40, 60)");
    expect(sanitizeColor("rgba(20, 40, 60, 0.5)")).toBe("rgba(20, 40, 60, 0.5)");
    expect(sanitizeColor("oklch(0.52 0.21 27)")).toBe("oklch(0.52 0.21 27)");
    expect(sanitizeColor("oklch(0.52 0.21 27 / 0.8)")).toBe(
      "oklch(0.52 0.21 27 / 0.8)",
    );

    const malicious = [
      'url(javascript:alert(1))',
      'red; background:url(https://evil.test/x)',
      'oklch(0.5 0.2 27)" onclick="alert(1)',
      '" onload="alert(1)" /><script>alert(1)</script>',
      "rgb(20, 40, 60, 0.5)", // wrong arg count for rgb()
      "rgba(20, 40, 60)", // wrong arg count for rgba()
      "rgb(999, 0, 0)",
      `#${"a".repeat(60)}`,
    ];

    for (const bad of malicious) {
      expect(sanitizeColor(bad, "#1d4e89")).toBe("#1d4e89");
    }
  });

  it("neutralizes XSS attempts in accent color and character name across SVG renderers", () => {
    const payload = '" onload="alert(1)" /><script>alert(1)</script>';

    const backdrop = renderWorldBackdropSvg("kyoto_shrine", "dusk", payload);
    expect(backdrop).not.toContain("<script>");
    expect(backdrop).not.toContain('onload="alert');

    const portrait = renderCharacterPortraitSvg(
      {
        name: payload,
        hairStyle: "short_spiky",
        hairColor: payload,
        eyeColor: payload,
        accentColor: payload,
        outfitStyle: "shrine",
      },
      "determined",
    );
    expect(portrait).not.toContain("<script>");
    expect(portrait).not.toContain('onload="alert');
    expect(portrait).toContain("&lt;script&gt;");
    expect(escapeXml(payload)).toContain("&quot;");
  });

  it("produces deterministic, collision-free <defs> IDs and UTF-8 safe data URIs", () => {
    const idA = makeDeterministicId("bg", "kyoto_shrine:dusk:#c50516");
    const idB = makeDeterministicId("bg", "kyoto_shrine:dusk:#c50516");
    const idC = makeDeterministicId("bg", "shibuya_rain:night:#1d4e89");
    expect(idA).toBe(idB);
    expect(idA).not.toBe(idC);

    const svg1 = renderWorldBackdropSvg("sakura_rail", "day", "#c94b6c", {
      idPrefix: "thumb-1",
    });
    const svg2 = renderWorldBackdropSvg("sakura_rail", "day", "#c94b6c", {
      idPrefix: "stage-main",
    });
    expect(svg1).not.toBe(svg2);
    expect(svg1).toContain("thumb-1-");
    expect(svg2).toContain("stage-main-");

    // UTF-8 Japanese character portrait data URI must encode without throwing
    const jpPortrait = renderCharacterPortraitSvg(
      {
        name: "黒澤 蓮",
        hairStyle: "long_flowing",
        hairColor: "#1f2430",
        eyeColor: "#c50516",
        accentColor: "#c50516",
        outfitStyle: "shrine",
      },
      "smiling",
      { withBackdropPlate: true },
    );
    const dataUri = svgToDataUri(jpPortrait);
    expect(dataUri.startsWith("data:image/svg+xml;charset=utf-8,")).toBe(true);
    expect(decodeURIComponent(dataUri.split(",")[1] ?? "")).toContain("黒澤 蓮");
  });

  it("prevents UTF-16 surrogate splitting, strips lone surrogates/XML non-chars, and guards non-string names (FIX-3 regression)", () => {
    const hasUnpairedSurrogate = (text: string): boolean => {
      for (let i = 0; i < text.length; i += 1) {
        const code = text.charCodeAt(i);
        if (code >= 0xd800 && code <= 0xdbff) {
          const next = i + 1 < text.length ? text.charCodeAt(i + 1) : 0;
          if (next < 0xdc00 || next > 0xdfff) {
            return true;
          }
          i += 1;
        } else if (code >= 0xdc00 && code <= 0xdfff) {
          return true;
        }
      }
      return false;
    };

    const trickyNames: Array<string> = [
      `A${"🌸".repeat(50)}`, // 101 UTF-16 code units: previously split emoji at index 79/80
      `A${"🌸".repeat(100)}`, // exceeds 80 Unicode code points
      "LoneHigh\uD83DTest",
      "LoneLow\uDC00Test",
      "TrailingHigh\uD83D",
      "NonChar\uFFFE\uFFFFEnd",
      "\uD83D\uFFFE\uFFFF", // collapses cleanly to fallback "Character"
      42 as unknown as string, // non-string runtime value
    ];

    for (const name of trickyNames) {
      const svg = renderCharacterPortraitSvg(
        {
          name,
          hairStyle: "ponytail",
          hairColor: "#223344",
          eyeColor: "#c50516",
          accentColor: "#1d4e89",
          outfitStyle: "cyber_coat",
        },
        "determined",
      );

      expect(hasUnpairedSurrogate(svg)).toBe(false);
      expect(svg).not.toMatch(/[\uFFFE\uFFFF\u0000-\u0008\u000B\u000C\u000E-\u001F]/);
      expect(() => svgToDataUri(svg)).not.toThrow();
    }

    // escapeXml code-point truncation, lone surrogate stripping, valid pair preservation, and non-string guard
    const escapedEmoji = escapeXml(`A${"🌸".repeat(100)}`, 160);
    expect(hasUnpairedSurrogate(escapedEmoji)).toBe(false);
    expect(() => encodeURIComponent(escapedEmoji)).not.toThrow();
    expect(escapeXml("Test\uD83D_\uDC00\uFFFE\uFFFFOk")).toBe("Test_Ok");
    expect(escapeXml("Valid🌸Pair")).toBe("Valid🌸Pair");
    expect(escapeXml(42 as unknown as string)).toBe("");
  });

  it("rejects XML 1.0 control characters and non-ASCII Unicode spaces inside sanitizeColor (FIX-4 regression)", () => {
    const illegalColors = [
      "rgb(\x0b10,20,30)",
      "oklch(0.5\x0c0.2 27)",
      "rgb(10,\u00a020,30)",
      "oklch(0.5\u20280.2 27)",
      "rgba(10, 20, 30,\u20290.5)",
      "rgb(\t10, 20, 30)",
    ];

    for (const bad of illegalColors) {
      expect(sanitizeColor(bad, "#1d4e89")).toBe("#1d4e89");

      const backdrop = renderWorldBackdropSvg("kyoto_shrine", "dusk", bad);
      expect(backdrop).not.toMatch(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F-\u009F\u2028\u2029]/);
      expect(backdrop).not.toContain(bad);
      expect(backdrop).toContain("#c50516");

      const portrait = renderCharacterPortraitSvg(
        {
          name: "Safe Name",
          hairStyle: "bob_cut",
          hairColor: bad,
          eyeColor: bad,
          accentColor: bad,
          outfitStyle: "academy",
        },
        "calm",
      );
      expect(portrait).not.toMatch(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F-\u009F\u2028\u2029]/);
    }
  });

  it("resolves Wave 1 WebP backdrop, video loop, and key-visual cover URLs with optional CDN prefix", () => {
    const prev = process.env.NEXT_PUBLIC_MEDIA_CDN_URL;
    try {
      delete process.env.NEXT_PUBLIC_MEDIA_CDN_URL;
      const localUrls = getWorldBackdropMediaUrls("kyoto_shrine", "dusk");
      expect(localUrls.webpUrl).toBe("/media/backdrops/kyoto_shrine/dusk.webp");
      expect(localUrls.thumbUrl).toBe("/media/backdrops/kyoto_shrine/dusk_thumb.webp");
      expect(localUrls.videoUrl).toBe("/media/backdrops/kyoto_shrine/dusk.mp4");

      expect(KEY_VISUAL_COVER_SLUGS.size).toBe(6);
      expect(resolveProjectCoverUrl("vermilion-torii-oath", "kyoto_shrine", "dusk")).toBe(
        "/media/covers/vermilion-torii-oath.webp",
      );
      expect(resolveProjectCoverUrl("custom-user-story", "shibuya_rain")).toBe(
        `/media/backdrops/shibuya_rain/${WORLD_PACK_HERO_TIME.shibuya_rain}.webp`,
      );

      process.env.NEXT_PUBLIC_MEDIA_CDN_URL = "https://cdn.lyra.host/";
      expect(getWorldBackdropMediaUrls("sakura_rail", "dusk").videoUrl).toBe(
        "https://cdn.lyra.host/media/backdrops/sakura_rail/dusk.mp4",
      );
      expect(
        resolveProjectCoverUrl("last-train-to-sakuragaoka", "sakura_rail", "dusk"),
      ).toBe("https://cdn.lyra.host/media/covers/last-train-to-sakuragaoka.webp");
    } finally {
      if (prev === undefined) {
        delete process.env.NEXT_PUBLIC_MEDIA_CDN_URL;
      } else {
        process.env.NEXT_PUBLIC_MEDIA_CDN_URL = prev;
      }
    }
  });

  it("hardens getMediaCdnBaseUrl against unsafe protocols/credentials and guards invalid runtime pack/time inputs", () => {
    const prev = process.env.NEXT_PUBLIC_MEDIA_CDN_URL;
    try {
      delete process.env.NEXT_PUBLIC_MEDIA_CDN_URL;
      expect(getMediaCdnBaseUrl()).toBe("");

      process.env.NEXT_PUBLIC_MEDIA_CDN_URL = "   ";
      expect(getMediaCdnBaseUrl()).toBe("");

      process.env.NEXT_PUBLIC_MEDIA_CDN_URL = "https://cdn.lyra.host///";
      expect(getMediaCdnBaseUrl()).toBe("https://cdn.lyra.host");

      process.env.NEXT_PUBLIC_MEDIA_CDN_URL = "https://cdn.lyra.host/assets/?v=1#top";
      expect(getMediaCdnBaseUrl()).toBe("https://cdn.lyra.host/assets");

      process.env.NEXT_PUBLIC_MEDIA_CDN_URL = "http://127.0.0.1:8080/media-root/";
      expect(getMediaCdnBaseUrl()).toBe("http://127.0.0.1:8080/media-root");

      const unsafeUrls = [
        "javascript:alert(1)",
        "data:text/html,<script>alert(1)</script>",
        "//evil.example.com",
        "cdn.lyra.host",
        "ftp://cdn.lyra.host/assets",
        "https://user:pass@cdn.lyra.host",
        "https://user@cdn.lyra.host",
        "https://:pass@cdn.lyra.host",
      ];
      for (const bad of unsafeUrls) {
        process.env.NEXT_PUBLIC_MEDIA_CDN_URL = bad;
        expect(getMediaCdnBaseUrl()).toBe("");
        expect(getWorldBackdropMediaUrls("kyoto_shrine", "dusk").webpUrl).toBe(
          "/media/backdrops/kyoto_shrine/dusk.webp",
        );
      }

      delete process.env.NEXT_PUBLIC_MEDIA_CDN_URL;
      const unsafePack = "../etc/passwd" as unknown as WorldPack;
      const unsafeTime = "midnight" as unknown as TimeOfDay;
      expect(getWorldBackdropMediaUrls(unsafePack, unsafeTime)).toEqual({
        webpUrl: "/media/backdrops/kyoto_shrine/dusk.webp",
        thumbUrl: "/media/backdrops/kyoto_shrine/dusk_thumb.webp",
        videoUrl: "/media/backdrops/kyoto_shrine/dusk.mp4",
      });
      expect(resolveProjectCoverUrl("unmapped-story", unsafePack)).toBe(
        "/media/backdrops/kyoto_shrine/dusk.webp",
      );
      expect(resolveProjectCoverUrl("unmapped-story", "shibuya_rain", unsafeTime)).toBe(
        "/media/backdrops/shibuya_rain/dusk.webp",
      );
    } finally {
      if (prev === undefined) {
        delete process.env.NEXT_PUBLIC_MEDIA_CDN_URL;
      } else {
        process.env.NEXT_PUBLIC_MEDIA_CDN_URL = prev;
      }
    }
  });

  it("ships all 78/78 Wave 1 media files under public/media/** as non-empty assets on disk", () => {
    const publicDir = path.join(process.cwd(), "public");
    const verifiedPaths = new Set<string>();

    for (const pack of WORLD_PACKS) {
      for (const timeOfDay of TIME_OF_DAYS) {
        const urls = getWorldBackdropMediaUrls(pack, timeOfDay);
        for (const relUrl of [urls.webpUrl, urls.thumbUrl, urls.videoUrl]) {
          const absPath = path.join(publicDir, relUrl.replace(/^\/+/, ""));
          expect(fs.existsSync(absPath), `Missing backdrop asset: ${relUrl}`).toBe(
            true,
          );
          const stat = fs.statSync(absPath);
          expect(stat.isFile()).toBe(true);
          expect(stat.size).toBeGreaterThan(0);
          verifiedPaths.add(absPath);
        }
      }
    }

    for (const slug of KEY_VISUAL_COVER_SLUGS) {
      const relUrl = resolveProjectCoverUrl(slug, "kyoto_shrine");
      expect(relUrl).toBe(`/media/covers/${slug}.webp`);
      const absPath = path.join(publicDir, relUrl.replace(/^\/+/, ""));
      expect(fs.existsSync(absPath), `Missing cover asset: ${relUrl}`).toBe(true);
      const stat = fs.statSync(absPath);
      expect(stat.isFile()).toBe(true);
      expect(stat.size).toBeGreaterThan(0);
      verifiedPaths.add(absPath);
    }

    expect(verifiedPaths.size).toBe(78);

    const diskFiles: string[] = [];
    const walk = (dir: string) => {
      for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
        const full = path.join(dir, entry.name);
        if (entry.isDirectory()) {
          walk(full);
        } else if (entry.isFile()) {
          diskFiles.push(full);
        }
      }
    };
    walk(path.join(publicDir, "media"));
    expect(diskFiles.length).toBe(78);
    for (const file of diskFiles) {
      expect(verifiedPaths.has(file)).toBe(true);
    }
  });
});
