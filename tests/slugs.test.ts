import { describe, expect, it } from "vitest";
import {
  RESERVED_SLUGS,
  deriveHandleFromName,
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
});
