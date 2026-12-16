import { describe, expect, it } from "vitest";
import {
  PLANS,
  canAddTeamMember,
  canCreateProject,
  canUseCustomDomains,
  canUsePrivateVisibility,
  canUseStorage,
  canUseVisibility,
  formatBytes,
  getPlan,
  hasAiCreditsQuota,
  hasMonthlyVisitsQuota,
  shouldShowPlatformBadge,
} from "@/lib/plans";

describe("commercial plans and quotas", () => {
  it("matches canonical PROJECT.md plan contract exactly", () => {
    expect(PLANS.free).toMatchObject({
      priceMonthly: 0,
      maxProjects: 3,
      maxStorageBytes: 25 * 1024 * 1024,
      maxMonthlyVisits: 5_000,
      maxAiCredits: 30,
      customDomains: false,
      showBadge: true,
      privateVisibility: false,
      maxTeamMembers: 1,
    });
    expect(PLANS.creator).toMatchObject({
      priceMonthly: 12,
      maxProjects: 15,
      maxStorageBytes: 250 * 1024 * 1024,
      maxMonthlyVisits: 100_000,
      maxAiCredits: 300,
      customDomains: true,
      showBadge: false,
      privateVisibility: true,
      maxTeamMembers: 3,
    });
    expect(PLANS.studio).toMatchObject({
      priceMonthly: 39,
      maxProjects: 60,
      maxStorageBytes: 2 * 1024 * 1024 * 1024,
      maxMonthlyVisits: 500_000,
      maxAiCredits: 1500,
      customDomains: true,
      showBadge: false,
      privateVisibility: true,
      maxTeamMembers: 10,
    });
    expect(PLANS.team).toMatchObject({
      priceMonthly: 79,
      maxProjects: 250,
      maxStorageBytes: 10 * 1024 * 1024 * 1024,
      maxMonthlyVisits: 2_000_000,
      maxAiCredits: 5000,
      customDomains: true,
      showBadge: false,
      privateVisibility: true,
      maxTeamMembers: 50,
    });
  });

  it("enforces project, member, storage, visit, and AI credit boundaries", () => {
    expect(getPlan("unknown").id).toBe("free");

    expect(canCreateProject("free", 2)).toMatchObject({
      allowed: true,
      remaining: 1,
    });
    expect(canCreateProject("free", 3)).toMatchObject({
      allowed: false,
      remaining: 0,
    });

    expect(canAddTeamMember("free", 0).allowed).toBe(true);
    expect(canAddTeamMember("free", 1).allowed).toBe(false);
    expect(canAddTeamMember("studio", 9).allowed).toBe(true);
    expect(canAddTeamMember("studio", 10).allowed).toBe(false);

    expect(canUseStorage("free", 24 * 1024 * 1024, 1024 * 1024).allowed).toBe(
      true,
    );
    expect(canUseStorage("free", 25 * 1024 * 1024, 1).allowed).toBe(false);
    expect(canUseStorage("free", 0, -5).allowed).toBe(false);

    expect(hasMonthlyVisitsQuota("free", 4_999).allowed).toBe(true);
    expect(hasMonthlyVisitsQuota("free", 5_000).allowed).toBe(false);

    expect(hasAiCreditsQuota("free", 29, 1).allowed).toBe(true);
    expect(hasAiCreditsQuota("free", 30, 1).allowed).toBe(false);
    expect(hasAiCreditsQuota("free", 0, -1).allowed).toBe(false);
  });

  it("enforces feature flags and byte formatting", () => {
    expect(canUseCustomDomains("free")).toBe(false);
    expect(canUseCustomDomains("creator")).toBe(true);

    expect(canUsePrivateVisibility("free")).toBe(false);
    expect(canUsePrivateVisibility("creator")).toBe(true);

    expect(canUseVisibility("free", "public")).toBe(true);
    expect(canUseVisibility("free", "unlisted")).toBe(true);
    expect(canUseVisibility("free", "private")).toBe(false);
    expect(canUseVisibility("free", "password")).toBe(false);
    expect(canUseVisibility("free", "email_gate")).toBe(false);
    expect(canUseVisibility("studio", "password")).toBe(true);

    expect(shouldShowPlatformBadge("free")).toBe(true);
    expect(shouldShowPlatformBadge("creator")).toBe(false);

    expect(formatBytes(0)).toBe("0 B");
    expect(formatBytes(512)).toBe("512 B");
    expect(formatBytes(1536)).toBe("1.5 KB");
    expect(formatBytes(25 * 1024 * 1024)).toBe("25 MB");
    expect(formatBytes(2 * 1024 * 1024 * 1024)).toBe("2 GB");
  });
});
