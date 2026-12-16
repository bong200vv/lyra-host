import { describe, expect, it } from "vitest";
import {
  escapeXml,
  makeDeterministicId,
  renderCharacterPortraitSvg,
  renderWorldBackdropSvg,
  sanitizeColor,
  svgToDataUri,
} from "@/lib/anime-art";
import {
  EMOTIONS,
  HAIR_STYLES,
  OUTFIT_STYLES,
  TIME_OF_DAYS,
  WORLD_PACKS,
  type CharacterAppearance,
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
});
