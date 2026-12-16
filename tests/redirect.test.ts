import { describe, expect, it } from "vitest";
import { resolveSafeRedirect } from "@/lib/auth/redirect";

describe("resolveSafeRedirect", () => {
  it("rejects empty, non-internal, protocol-relative, backslash, and control-char open redirects", () => {
    const unsafeTargets: Array<string | null | undefined> = [
      undefined,
      null,
      "",
      "   ",
      "//evil.example",
      "///evil.example",
      "//evil.example/path?a=1",
      "/\\evil.example",
      "\\\\evil.example",
      "/\\/evil.example",
      "/studio\\evil.example",
      "/\t/evil.example",
      "/\n/evil.example",
      "/\r/evil.example",
      "/studio\u0000/evil",
      "https://evil.example",
      "http://evil.example/dashboard",
      "javascript:alert(1)",
      "data:text/html,<script>alert(1)</script>",
      "studio/demo",
      " //evil.example",
    ];

    for (const target of unsafeTargets) {
      expect(resolveSafeRedirect(target)).toBe("/");
    }
  });

  it("accepts valid same-origin internal paths with query strings and hashes", () => {
    expect(resolveSafeRedirect("/")).toBe("/");
    expect(resolveSafeRedirect("/dashboard")).toBe("/dashboard");
    expect(resolveSafeRedirect("/studio/demo?tab=scenes#top")).toBe(
      "/studio/demo?tab=scenes#top",
    );
    expect(resolveSafeRedirect("/@akira")).toBe("/@akira");
    expect(resolveSafeRedirect("/s/vermilion-torii-oath?scene=2")).toBe(
      "/s/vermilion-torii-oath?scene=2",
    );
  });
});
