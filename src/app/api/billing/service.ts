import { count, eq } from "drizzle-orm";
import { getDb } from "@/db";
import {
  customDomains,
  projects,
  workspaceMembers,
  type WorkspaceRow,
} from "@/db/schema";
import {
  PLANS,
  canAddTeamMember,
  canCreateProject,
  canUseStorage,
  getPlanConfig,
  hasAiCreditsQuota,
  hasMonthlyVisitsQuota,
} from "@/lib/plans";
import {
  PLAN_IDS,
  type PlanConfig,
  type PlanId,
  type QuotaCheckResult,
  type WorkspaceRole,
  type WorkspaceSummary,
} from "@/lib/types";

export interface BillingUsageSummary {
  projectsCount: number;
  storageBytesUsed: number;
  monthlyVisitsUsed: number;
  aiCreditsUsed: number;
  teamMembersCount: number;
  customDomainsCount: number;
}

export interface BillingQuotaMap {
  projects: QuotaCheckResult;
  storage: QuotaCheckResult;
  monthlyVisits: QuotaCheckResult;
  aiCredits: QuotaCheckResult;
  teamMembers: QuotaCheckResult;
}

export interface BillingSummaryPayload {
  workspace: WorkspaceSummary;
  plan: PlanId;
  planConfig: PlanConfig;
  limits: Omit<PlanConfig, "id" | "name" | "tagline">;
  usage: BillingUsageSummary;
  spendingCapCents: number;
  quotas: BillingQuotaMap;
  availablePlans: PlanConfig[];
}

export function getWorkspaceBillingSummary(
  workspace: WorkspaceRow,
  role: WorkspaceRole,
): BillingSummaryPayload {
  const db = getDb();

  const projectsRow = db
    .select({ value: count() })
    .from(projects)
    .where(eq(projects.workspaceId, workspace.id))
    .get();

  const membersRow = db
    .select({ value: count() })
    .from(workspaceMembers)
    .where(eq(workspaceMembers.workspaceId, workspace.id))
    .get();

  const domainsRow = db
    .select({ value: count() })
    .from(customDomains)
    .where(eq(customDomains.workspaceId, workspace.id))
    .get();

  const projectsCount = projectsRow?.value ?? 0;
  const teamMembersCount = membersRow?.value ?? 0;
  const customDomainsCount = domainsRow?.value ?? 0;

  const planConfig = getPlanConfig(workspace.plan);
  const {
    priceMonthly,
    maxProjects,
    maxStorageBytes,
    maxMonthlyVisits,
    maxAiCredits,
    customDomains: customDomainsAllowed,
    showBadge,
    privateVisibility,
    maxTeamMembers,
  } = planConfig;

  const usage: BillingUsageSummary = {
    projectsCount,
    storageBytesUsed: workspace.storageBytesUsed,
    monthlyVisitsUsed: workspace.monthlyVisitsUsed,
    aiCreditsUsed: workspace.aiCreditsUsed,
    teamMembersCount,
    customDomainsCount,
  };

  const quotas: BillingQuotaMap = {
    projects: canCreateProject(workspace.plan, projectsCount),
    storage: canUseStorage(workspace.plan, workspace.storageBytesUsed, 0),
    monthlyVisits: hasMonthlyVisitsQuota(
      workspace.plan,
      workspace.monthlyVisitsUsed,
    ),
    aiCredits: hasAiCreditsQuota(workspace.plan, workspace.aiCreditsUsed, 0),
    teamMembers: canAddTeamMember(workspace.plan, teamMembersCount),
  };

  const workspaceSummary: WorkspaceSummary = {
    ...workspace,
    role,
  };

  return {
    workspace: workspaceSummary,
    plan: workspace.plan,
    planConfig,
    limits: {
      priceMonthly,
      maxProjects,
      maxStorageBytes,
      maxMonthlyVisits,
      maxAiCredits,
      customDomains: customDomainsAllowed,
      showBadge,
      privateVisibility,
      maxTeamMembers,
    },
    usage,
    spendingCapCents: workspace.spendingCapCents,
    quotas,
    availablePlans: PLAN_IDS.map((id) => PLANS[id]),
  };
}
