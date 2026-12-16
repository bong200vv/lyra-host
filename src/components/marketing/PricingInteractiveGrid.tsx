"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Check } from "lucide-react";
import type {
  BillingSummaryPayload,
  BillingUsageSummary,
} from "@/app/api/billing/service";
import {
  getRecentWorkspaceBillingUpdate,
  isTimestampStrictlyNewer,
  recordWorkspaceBillingUpdate,
  subscribeWorkspaceBillingUpdates,
} from "@/components/dashboard/billing-sync";
import { Badge } from "@/components/ui/Badge";
import { Button, buttonClasses } from "@/components/ui/Button";
import { formatBytes } from "@/lib/plans";
import type { PlanConfig, PlanId } from "@/lib/types";

export interface PricingInteractiveGridProps {
  plans: PlanConfig[];
  workspace: {
    id: string;
    name: string;
    plan: PlanId;
    updatedAt?: string;
  } | null;
  canManageBilling: boolean;
  initialUsage?: BillingUsageSummary | null;
}

const PLAN_ORDER: Readonly<Record<PlanId, number>> = {
  free: 0,
  creator: 1,
  studio: 2,
  team: 3,
};

export function PricingInteractiveGrid({
  plans,
  workspace,
  canManageBilling,
  initialUsage = null,
}: PricingInteractiveGridProps) {
  const router = useRouter();
  const unmountedRef = useRef(false);
  const workspaceId = workspace?.id ?? null;
  const workspacePlan = workspace?.plan ?? null;
  const workspaceUpdatedAt = workspace?.updatedAt ?? null;
  const currentUpdatedAtRef = useRef<string | null>(workspaceUpdatedAt);
  const [currentPlan, setCurrentPlan] = useState<PlanId | null>(workspacePlan);
  const [updatingPlan, setUpdatingPlan] = useState<PlanId | null>(null);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  useEffect(() => {
    unmountedRef.current = false;
    return () => {
      unmountedRef.current = true;
    };
  }, []);

  useEffect(() => {
    if (!workspaceId || !workspacePlan) {
      currentUpdatedAtRef.current = null;
      setCurrentPlan(null);
      return;
    }

    const cached = getRecentWorkspaceBillingUpdate(workspaceId);
    if (
      cached &&
      (!workspaceUpdatedAt ||
        isTimestampStrictlyNewer(
          cached.workspace.updatedAt,
          workspaceUpdatedAt,
        ))
    ) {
      currentUpdatedAtRef.current = cached.workspace.updatedAt;
      setCurrentPlan(cached.plan);
    } else {
      currentUpdatedAtRef.current = workspaceUpdatedAt;
      setCurrentPlan(workspacePlan);
    }
  }, [workspaceId, workspacePlan, workspaceUpdatedAt]);

  useEffect(() => {
    if (!workspaceId) {
      return;
    }
    return subscribeWorkspaceBillingUpdates((updatedBilling) => {
      if (
        unmountedRef.current ||
        updatedBilling.workspace.id !== workspaceId
      ) {
        return;
      }
      const baseline = currentUpdatedAtRef.current;
      if (
        !baseline ||
        isTimestampStrictlyNewer(updatedBilling.workspace.updatedAt, baseline)
      ) {
        currentUpdatedAtRef.current = updatedBilling.workspace.updatedAt;
        setCurrentPlan(updatedBilling.plan);
      }
    });
  }, [workspaceId]);

  async function handlePlanChange(targetPlan: PlanId) {
    if (!workspace || !canManageBilling || updatingPlan) {
      return;
    }

    setUpdatingPlan(targetPlan);
    setStatusMessage(null);
    setErrorMessage(null);

    try {
      const res = await fetch("/api/billing", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          workspaceId: workspace.id,
          plan: targetPlan,
        }),
      });

      const data = (await res.json().catch(() => null)) as
        | (Partial<BillingSummaryPayload> & {
            previousPlan?: PlanId;
            error?: string;
          })
        | null;

      if (
        res.ok &&
        data?.workspace?.id &&
        data.plan &&
        data.planConfig &&
        data.limits &&
        data.usage &&
        data.quotas &&
        Array.isArray(data.availablePlans) &&
        typeof data.spendingCapCents === "number"
      ) {
        recordWorkspaceBillingUpdate(data as BillingSummaryPayload);
      }

      if (unmountedRef.current) {
        return;
      }

      if (!res.ok || !data?.plan || !data.planConfig) {
        setErrorMessage(
          data?.error ?? "Unable to update workspace plan right now.",
        );
        return;
      }

      if (data.workspace?.updatedAt) {
        currentUpdatedAtRef.current = data.workspace.updatedAt;
      }
      setCurrentPlan(data.plan);
      const projectsCount =
        data.usage?.projectsCount ?? initialUsage?.projectsCount ?? 0;
      const downgradeNote =
        projectsCount > data.planConfig.maxProjects
          ? ` Your ${projectsCount} existing showcases stay intact; upgrade or archive projects before creating new ones.`
          : "";

      const effectNote = data.planConfig.showBadge
        ? "Hosted showcases now display the lyra.host attribution badge."
        : "Custom domains, private access gates, and badge-free hosting are now active.";

      setStatusMessage(
        `Switched ${workspace.name} to ${data.planConfig.name} ($${data.planConfig.priceMonthly}/mo). ${effectNote}${downgradeNote}`,
      );
      router.refresh();
    } catch {
      if (!unmountedRef.current) {
        setErrorMessage("Network error while switching plan. Please retry.");
      }
    } finally {
      if (!unmountedRef.current) {
        setUpdatingPlan(null);
      }
    }
  }

  return (
    <div className="space-y-6">
      {statusMessage ? (
        <div
          role="status"
          className="rounded-lg border border-status-success bg-status-success-soft px-4 py-3 text-sm font-medium text-status-success"
        >
          {statusMessage}
        </div>
      ) : null}

      {errorMessage ? (
        <div
          role="alert"
          className="rounded-lg border border-status-danger bg-status-danger-soft px-4 py-3 text-sm font-medium text-status-danger"
        >
          {errorMessage}
        </div>
      ) : null}

      {workspace && !canManageBilling ? (
        <div className="rounded-lg border border-aizome bg-aizome-soft px-4 py-3 text-sm font-medium text-aizome">
          You are viewing plans for {workspace.name}. Only workspace admins and
          owners can switch billing tiers.
        </div>
      ) : null}

      <div className="grid grid-cols-1 gap-6 md:grid-cols-2 xl:grid-cols-4">
        {plans.map((plan) => {
          const isPopular = plan.id === "creator";
          const isCurrent = currentPlan === plan.id;
          const isUpgrade =
            currentPlan !== null &&
            PLAN_ORDER[plan.id] > PLAN_ORDER[currentPlan];

          const features = [
            `Up to ${plan.maxProjects} interactive showcases`,
            `${formatBytes(plan.maxStorageBytes)} release bundle storage`,
            `${plan.maxMonthlyVisits.toLocaleString("en-US")} monthly hosted visits`,
            `${plan.maxAiCredits.toLocaleString("en-US")} monthly AI assist credits`,
            `Up to ${plan.maxTeamMembers} workspace ${plan.maxTeamMembers === 1 ? "seat" : "seats"}`,
            plan.customDomains
              ? "Custom domains with CNAME/TXT/CAA DNS verification"
              : "Instant .host slug and subdomain routing",
            plan.showBadge
              ? "Displays Hosted on lyra.host attribution badge"
              : "Badge-free hosted viewer and iframe embeds",
            plan.privateVisibility
              ? "Private, password, and email-capture access gates"
              : "Public and unlisted showcase visibility",
          ];

          return (
            <article
              key={plan.id}
              className={[
                "flex min-w-0 flex-col justify-between rounded-lg border bg-paper-elevated p-6",
                isPopular ? "border-vermilion" : "border-line-hairline",
              ].join(" ")}
            >
              <div className="min-w-0">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3 className="font-display text-lg font-bold text-ink-primary">
                    {plan.name}
                  </h3>
                  {isCurrent ? (
                    <Badge tone="success">Current plan</Badge>
                  ) : isPopular ? (
                    <Badge tone="vermilion">Popular</Badge>
                  ) : null}
                </div>

                <p className="mt-3 flex items-baseline gap-1">
                  <span className="font-display text-4xl font-extrabold tabular-nums tracking-[-0.03em] text-ink-primary">
                    ${plan.priceMonthly}
                  </span>
                  <span className="text-sm font-medium text-ink-secondary">
                    /month
                  </span>
                </p>

                <p className="mt-3 text-sm leading-relaxed text-ink-secondary">
                  {plan.tagline}
                </p>

                <ul className="mt-6 space-y-2.5 border-t border-line-hairline pt-5 text-sm text-ink-primary">
                  {features.map((line) => (
                    <li key={line} className="flex items-start gap-2.5">
                      <Check
                        className="mt-0.5 h-4 w-4 shrink-0 text-aizome"
                        aria-hidden="true"
                      />
                      <span className="min-w-0 break-words [overflow-wrap:anywhere]">
                        {line}
                      </span>
                    </li>
                  ))}
                </ul>
              </div>

              <div className="mt-6 border-t border-line-hairline pt-5">
                {!workspace ? (
                  <Link
                    href="/signup"
                    className={buttonClasses({
                      variant: isPopular ? "primary" : "secondary",
                      size: "md",
                      fullWidth: true,
                    })}
                  >
                    {plan.priceMonthly === 0
                      ? "Start free"
                      : `Choose ${plan.name}`}
                  </Link>
                ) : isCurrent ? (
                  <Button variant="secondary" size="md" fullWidth disabled>
                    Current plan
                  </Button>
                ) : canManageBilling ? (
                  <Button
                    variant={isUpgrade || isPopular ? "primary" : "secondary"}
                    size="md"
                    fullWidth
                    loading={updatingPlan === plan.id}
                    disabled={updatingPlan !== null}
                    onClick={() => handlePlanChange(plan.id)}
                  >
                    {isUpgrade
                      ? `Upgrade to ${plan.name}`
                      : `Switch to ${plan.name}`}
                  </Button>
                ) : (
                  <Button variant="secondary" size="md" fullWidth disabled>
                    Admin role required
                  </Button>
                )}
              </div>
            </article>
          );
        })}
      </div>
    </div>
  );
}
