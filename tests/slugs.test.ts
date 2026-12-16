import { describe, expect, it } from "vitest";
import {
  HANDLE_MAX_LENGTH,
  RESERVED_SLUGS,
  deriveHandleFromName,
  generateUniqueHandle,
  generateUniqueSlug,
  normalizeSlug,
  validateHandle,
  validateSlug,
} from "@/lib/slugs";

const EXPECTED_RESERVED = [
  "www",
  "api",
  "app",
  "admin",
  "auth",
  "billing",
  "cdn",
  "docs",
  "explore",
  "login",
  "signup",
  "mail",
  "mcp",
  "play",
  "pricing",
  "privacy",
  "security",
  "settings",
  "s",
  "embed",
  "studio",
  "status",
  "static",
  "terms",
  "about",
  "u",
  "dashboard",
];

describe("slugs and creator handles", () => {
  it("blocks every single reserved slug from PROJECT.md", () => {
    expect([...RESERVED_SLUGS]).toEqual(EXPECTED_RESERVED);
    expect(RESERVED_SLUGS).toHaveLength(27);

    for (const slug of EXPECTED_RESERVED) {
      const result = validateSlug(slug);
      expect(result.valid).toBe(false);
      if (slug.length >= 3) {
        expect(result.code).toBe("RESERVED_SLUG");
      }
    }
  });

  it("validates format boundaries and rejects malformed slugs", () => {
    expect(validateSlug("sakura-express")).toEqual({
      valid: true,
      normalized: "sakura-express",
    });
    expect(validateSlug("a1b").valid).toBe(true);
    expect(validateSlug("a".repeat(48)).valid).toBe(true);

    expect(validateSlug("ab").valid).toBe(false);
    expect(validateSlug("a".repeat(49)).valid).toBe(false);
    expect(validateSlug("-leading").valid).toBe(false);
    expect(validateSlug("trailing-").valid).toBe(false);
    expect(validateSlug("double--hyphen").valid).toBe(false);
    expect(validateSlug("UpperCase").valid).toBe(false);
    expect(validateSlug("space slug").valid).toBe(false);
    expect(validateSlug("under_score").valid).toBe(false);
  });

  it("normalizes diacritics including Vietnamese đ and derives safe handles", () => {
    expect(normalizeSlug("Nguyễn Đình Akira!")).toBe("nguyen-dinh-akira");
    expect(deriveHandleFromName("Nguyễn Akira")).toBe("nguyen-akira");
    expect(deriveHandleFromName("admin")).toBe("admin-creator");
    expect(validateHandle("admin").code).toBe("RESERVED_SLUG");
    expect(validateHandle("@akira-studio")).toEqual({
      valid: true,
      normalized: "akira-studio",
    });
  });

  it("generates collision-free unique slugs for reserved and taken inputs", async () => {
    const taken = new Set(["sakura-rail", "sakura-rail-2", "admin-studio"]);

    const first = await generateUniqueSlug("Sakura Rail", (c) => taken.has(c));
    expect(first).toBe("sakura-rail-3");

    const second = await generateUniqueSlug("admin", (c) => taken.has(c));
    expect(second).toBe("admin-studio-2");
  });

  it("enforces HANDLE_MAX_LENGTH (32) across numeric and random-hex collisions without double hyphens", async () => {
    const taken = new Set<string>();
    const longBase = "Tokyo Cel Animation Production Workshop Alpha";

    // Allocate 22 colliding handles to exercise base, -2..-9, -10..-20, and random hex fallback
    for (let i = 0; i < 22; i += 1) {
      const allocated = await generateUniqueSlug(
        longBase,
        (c) => taken.has(c),
        "creator",
        HANDLE_MAX_LENGTH,
      );
      expect(allocated.length).toBeLessThanOrEqual(HANDLE_MAX_LENGTH);
      expect(allocated).not.toContain("--");
      expect(validateHandle(allocated).valid).toBe(true);
      expect(taken.has(allocated)).toBe(false);
      taken.add(allocated);
    }

    // Ensure slicing right before a hyphen never creates "--" or trailing "-"
    const hyphenBoundary = "tokyo-cel-animation-productio-ww";
    const boundaryTaken = new Set([hyphenBoundary]);
    const boundaryResolved = await generateUniqueHandle(
      hyphenBoundary,
      (c) => boundaryTaken.has(c),
    );
    expect(boundaryResolved).toBe("tokyo-cel-animation-productio-2");
    expect(boundaryResolved.length).toBeLessThanOrEqual(HANDLE_MAX_LENGTH);
    expect(validateHandle(boundaryResolved).valid).toBe(true);
  });
});
