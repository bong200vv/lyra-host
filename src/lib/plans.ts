import {
  PLAN_IDS,
  type PlanConfig,
  type PlanId,
  type QuotaCheckResult,
  type Visibility,
} from "./types";

export const PLANS: Readonly<Record<PlanId, PlanConfig>> = {
  free: {
    id: "free",
    name: "Free",
    tagline: "Publish interactive anime prototypes on lyra.host with zero setup.",
    priceMonthly: 0,
    maxProjects: 3,
    maxStorageBytes: 25 * 1024 * 1024,
    maxMonthlyVisits: 5_000,
    maxAiCredits: 30,
    customDomains: false,
    showBadge: true,
    privateVisibility: false,
    maxTeamMembers: 1,
  },
  creator: {
    id: "creator",
    name: "Creator",
    tagline:
      "Custom domains, badge-free embeds, and private access gates for indie authors.",
    priceMonthly: 12,
    maxProjects: 15,
    maxStorageBytes: 250 * 1024 * 1024,
    maxMonthlyVisits: 100_000,
    maxAiCredits: 300,
    customDomains: true,
    showBadge: false,
    privateVisibility: true,
    maxTeamMembers: 3,
  },
  studio: {
    id: "studio",
    name: "Studio",
    tagline:
      "Multi-project anime production rooms with team collaboration and deep analytics.",
    priceMonthly: 39,
    maxProjects: 60,
    maxStorageBytes: 2 * 1024 * 1024 * 1024,
    maxMonthlyVisits: 500_000,
    maxAiCredits: 1500,
    customDomains: true,
    showBadge: false,
    privateVisibility: true,
    maxTeamMembers: 10,
  },
  team: {
    id: "team",
    name: "Team",
    tagline:
      "High-volume publishing, 50 seats, and programmatic API/MCP studio automation.",
    priceMonthly: 79,
    maxProjects: 250,
    maxStorageBytes: 10 * 1024 * 1024 * 1024,
    maxMonthlyVisits: 2_000_000,
    maxAiCredits: 5000,
    customDomains: true,
    showBadge: false,
    privateVisibility: true,
    maxTeamMembers: 50,
  },
};

export function isPlanId(value: string): value is PlanId {
  return (PLAN_IDS as readonly string[]).includes(value);
}

export function getPlan(planId: PlanId | string): PlanConfig {
  return isPlanId(planId) ? PLANS[planId] : PLANS.free;
}

export function getPlanConfig(planId: PlanId | string): PlanConfig {
  return getPlan(planId);
}

export function formatBytes(bytes: number, decimals = 1): string {
  if (!Number.isFinite(bytes) || bytes <= 0) {
    return "0 B";
  }
  const units = ["B", "KB", "MB", "GB", "TB"] as const;
  const k = 1024;
  const rawIdx = Math.floor(Math.log(bytes) / Math.log(k));
  const idx = Math.min(Math.max(rawIdx, 0), units.length - 1);
  if (idx === 0) {
    return `${Math.round(bytes)} B`;
  }
  const value = bytes / k ** idx;
  const fixed = value.toFixed(Math.max(0, decimals));
  const cleaned = fixed.endsWith(".0") ? fixed.slice(0, -2) : fixed;
  return `${cleaned} ${units[idx]}`;
}

export function formatStorageBytes(bytes: number, decimals = 1): string {
  return formatBytes(bytes, decimals);
}

export function canCreateProject(
  planId: PlanId,
  currentProjectCount: number,
): QuotaCheckResult {
  const plan = getPlan(planId);
  const used = Math.max(0, Math.floor(currentProjectCount));
  const allowed = used < plan.maxProjects;
  const remaining = Math.max(0, plan.maxProjects - used);
  return {
    allowed,
    limit: plan.maxProjects,
    used,
    remaining,
    ...(allowed
      ? {}
      : {
          reason: `${plan.name} plan allows up to ${plan.maxProjects} projects. Upgrade to create more.`,
        }),
  };
}

export function canUseStorage(
  planId: PlanId,
  currentStorageBytes: number,
  additionalBytes = 0,
): QuotaCheckResult {
  const plan = getPlan(planId);
  const used = Math.max(0, currentStorageBytes);
  const remaining = Math.max(0, plan.maxStorageBytes - used);

  if (!Number.isFinite(additionalBytes) || additionalBytes < 0) {
    return {
      allowed: false,
      limit: plan.maxStorageBytes,
      used,
      remaining,
      reason: "Invalid storage size.",
    };
  }

  const projected = used + additionalBytes;
  const allowed = projected <= plan.maxStorageBytes;
  return {
    allowed,
    limit: plan.maxStorageBytes,
    used,
    remaining,
    ...(allowed
      ? {}
      : {
          reason: `Storage limit of ${formatBytes(plan.maxStorageBytes)} exceeded on the ${plan.name} plan.`,
        }),
  };
}

export function canUseCustomDomains(planId: PlanId): boolean {
  return getPlan(planId).customDomains;
}

export function canUsePrivateVisibility(planId: PlanId): boolean {
  return getPlan(planId).privateVisibility;
}

export function canUseVisibility(planId: PlanId, visibility: Visibility): boolean {
  if (visibility === "public" || visibility === "unlisted") {
    return true;
  }
  return canUsePrivateVisibility(planId);
}

export function canAddTeamMember(
  planId: PlanId,
  currentMemberCount: number,
): QuotaCheckResult {
  const plan = getPlan(planId);
  const used = Math.max(0, Math.floor(currentMemberCount));
  const allowed = used < plan.maxTeamMembers;
  const remaining = Math.max(0, plan.maxTeamMembers - used);
  return {
    allowed,
    limit: plan.maxTeamMembers,
    used,
    remaining,
    ...(allowed
      ? {}
      : {
          reason: `${plan.name} plan supports up to ${plan.maxTeamMembers} workspace member${plan.maxTeamMembers === 1 ? "" : "s"}.`,
        }),
  };
}

export function hasMonthlyVisitsQuota(
  planId: PlanId,
  monthlyVisitsUsed: number,
): QuotaCheckResult {
  const plan = getPlan(planId);
  const used = Math.max(0, Math.floor(monthlyVisitsUsed));
  const allowed = used < plan.maxMonthlyVisits;
  const remaining = Math.max(0, plan.maxMonthlyVisits - used);
  return {
    allowed,
    limit: plan.maxMonthlyVisits,
    used,
    remaining,
    ...(allowed
      ? {}
      : {
          reason: `Monthly visit quota (${plan.maxMonthlyVisits.toLocaleString("en-US")}) reached on the ${plan.name} plan.`,
        }),
  };
}

export function hasAiCreditsQuota(
  planId: PlanId,
  aiCreditsUsed: number,
  cost = 1,
): QuotaCheckResult {
  const plan = getPlan(planId);
  const used = Math.max(0, Math.floor(aiCreditsUsed));
  const remaining = Math.max(0, plan.maxAiCredits - used);

  if (!Number.isFinite(cost) || cost < 0) {
    return {
      allowed: false,
      limit: plan.maxAiCredits,
      used,
      remaining,
      reason: "Invalid AI credit cost.",
    };
  }

  const allowed = used + cost <= plan.maxAiCredits;
  return {
    allowed,
    limit: plan.maxAiCredits,
    used,
    remaining,
    ...(allowed
      ? {}
      : {
          reason: `AI credit quota (${plan.maxAiCredits}) reached on the ${plan.name} plan.`,
        }),
  };
}

export function shouldShowPlatformBadge(planId: PlanId): boolean {
  return getPlan(planId).showBadge;
}

export type { PlanConfig, PlanId, QuotaCheckResult };
