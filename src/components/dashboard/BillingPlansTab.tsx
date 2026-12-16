"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import { Check } from "lucide-react";
import type { BillingSummaryPayload } from "@/app/api/billing/service";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { formatBytes } from "@/lib/plans";
import type { PlanId } from "@/lib/types";
import { QuotaUsageStrip } from "./QuotaUsageStrip";
import { recordWorkspaceBillingUpdate } from "./billing-sync";
import { canAdminWorkspace, readApiError } from "./types";

export interface BillingPlansTabProps {
  billing: BillingSummaryPayload;
  workspaceName?: string;
  loadingBilling?: boolean;
  billingLoadFailed?: boolean;
  switchingWorkspace?: boolean;
  onBillingUpdated: (nextBilling: BillingSummaryPayload) => void;
}

const PLAN_ORDER: Readonly<Record<PlanId, number>> = {
  free: 0,
  creator: 1,
  studio: 2,
  team: 3,
};

export function BillingPlansTab({
  billing,
  workspaceName,
  loadingBilling = false,
  billingLoadFailed = false,
  switchingWorkspace = false,
  onBillingUpdated,
}: BillingPlansTabProps) {
  const billingWorkspaceIdRef = useRef(billing.workspace.id);
  const unmountedRef = useRef(false);
  const [updatingPlan, setUpdatingPlan] = useState<PlanId | null>(null);
  const [capDollars, setCapDollars] = useState(
    (billing.spendingCapCents / 100).toFixed(2),
  );
  const [savingCap, setSavingCap] = useState(false);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const canAdmin = canAdminWorkspace(billing.workspace.role);

  useEffect(() => {
    unmountedRef.current = false;
    return () => {
      unmountedRef.current = true;
    };
  }, []);

  useEffect(() => {
    billingWorkspaceIdRef.current = billing.workspace.id;
    setStatusMessage(null);
    setErrorMessage(null);
  }, [billing.workspace.id]);

  useEffect(() => {
    setCapDollars((billing.spendingCapCents / 100).toFixed(2));
  }, [billing.workspace.id, billing.spendingCapCents]);

  async function handlePlanSwitch(targetPlan: PlanId) {
    if (
      !canAdmin ||
      updatingPlan ||
      switchingWorkspace ||
      targetPlan === billing.plan
    ) {
      return;
    }

    const targetWorkspaceId = billing.workspace.id;
    setUpdatingPlan(targetPlan);
    setStatusMessage(null);
    setErrorMessage(null);

    try {
      const res = await fetch("/api/billing", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          workspaceId: targetWorkspaceId,
          plan: targetPlan,
        }),
      });

      if (!res.ok) {
        if (unmountedRef.current) {
          return;
        }
        const err = await readApiError(res, "Unable to update workspace plan.");
        if (
          !unmountedRef.current &&
          targetWorkspaceId === billingWorkspaceIdRef.current
        ) {
          setErrorMessage(err.message);
        }
        return;
      }

      const nextBilling = (await res.json()) as BillingSummaryPayload;
      recordWorkspaceBillingUpdate(nextBilling);
      if (unmountedRef.current) {
        return;
      }
      onBillingUpdated(nextBilling);

      if (targetWorkspaceId === billingWorkspaceIdRef.current) {
        const effectNote = nextBilling.planConfig.showBadge
          ? "Hosted showcases now display the lyra.host attribution badge."
          : "Custom domains, private gates, and badge-free hosting are now active.";

        setStatusMessage(
          `Workspace switched to ${nextBilling.planConfig.name} ($${nextBilling.planConfig.priceMonthly}/mo). ${effectNote}`,
        );
      }
    } catch {
      if (
        !unmountedRef.current &&
        targetWorkspaceId === billingWorkspaceIdRef.current
      ) {
        setErrorMessage("Network error while switching plan.");
      }
    } finally {
      if (!unmountedRef.current) {
        setUpdatingPlan(null);
      }
    }
  }

  async function handleSpendingCapSave(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!canAdmin || savingCap || switchingWorkspace) {
      return;
    }

    const parsedDollars = Number(capDollars);
    if (!Number.isFinite(parsedDollars) || parsedDollars < 0) {
      setErrorMessage("Enter a valid non-negative USD spending cap.");
      return;
    }

    const cents = Math.round(parsedDollars * 100);
    if (cents > 10_000_000) {
      setErrorMessage("Spending cap cannot exceed $100,000.00.");
      return;
    }

    const targetWorkspaceId = billing.workspace.id;
    setSavingCap(true);
    setStatusMessage(null);
    setErrorMessage(null);

    try {
      const res = await fetch("/api/billing", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          workspaceId: targetWorkspaceId,
          spendingCapCents: cents,
        }),
      });

      if (!res.ok) {
        if (unmountedRef.current) {
          return;
        }
        const err = await readApiError(res, "Unable to update spending cap.");
        if (
          !unmountedRef.current &&
          targetWorkspaceId === billingWorkspaceIdRef.current
        ) {
          setErrorMessage(err.message);
        }
        return;
      }

      const nextBilling = (await res.json()) as BillingSummaryPayload;
      recordWorkspaceBillingUpdate(nextBilling);
      if (unmountedRef.current) {
        return;
      }
      onBillingUpdated(nextBilling);
      if (targetWorkspaceId === billingWorkspaceIdRef.current) {
        setCapDollars((nextBilling.spendingCapCents / 100).toFixed(2));
        setStatusMessage(
          `Monthly spending cap updated to $${(nextBilling.spendingCapCents / 100).toFixed(2)}.`,
        );
      }
    } catch {
      if (
        !unmountedRef.current &&
        targetWorkspaceId === billingWorkspaceIdRef.current
      ) {
        setErrorMessage("Network error while saving spending cap.");
      }
    } finally {
      if (!unmountedRef.current) {
        setSavingCap(false);
      }
    }
  }

  if (loadingBilling) {
    const targetName = workspaceName ?? "this workspace";
    return (
      <div className="space-y-8">
        <section className="space-y-4">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <h2 className="font-display text-lg font-bold text-ink-primary">
              Current plan and usage
            </h2>
            <p className="text-xs font-medium text-ink-secondary">
              {billingLoadFailed
                ? "Billing sync interrupted"
                : "Syncing workspace billing..."}
            </p>
          </div>

          <QuotaUsageStrip
            billing={billing}
            showUpgradeLink={false}
            loading={true}
          />
        </section>

        {billingLoadFailed ? (
          <div
            role="alert"
            className="rounded-lg border border-status-danger bg-status-danger-soft p-6 text-sm font-medium text-status-danger"
          >
            Unable to load billing details for {targetName}. Switch tabs or
            reload to try again.
          </div>
        ) : (
          <div
            role="status"
            aria-live="polite"
            aria-busy="true"
            className="rounded-lg border border-line-hairline bg-paper-elevated p-8 text-center"
          >
            <p className="font-display text-base font-semibold text-ink-primary">
              Loading billing and plan details...
            </p>
            <p className="mx-auto mt-2 max-w-[52ch] break-words [overflow-wrap:anywhere] text-sm text-ink-secondary">
              Syncing active plan, quotas, and spending cap for {targetName}.
            </p>
          </div>
        )}
      </div>
    );
  }

  return (
    <div className="space-y-8">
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

      {!canAdmin ? (
        <div className="rounded-lg border border-aizome bg-aizome-soft px-4 py-3 text-sm font-medium text-aizome">
          Only workspace Admins and Owners can change plans or spending caps.
        </div>
      ) : null}

      {/* Current Usage & Quotas */}
      <section className="space-y-4">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h2 className="font-display text-lg font-bold text-ink-primary">
            Current plan and usage
          </h2>
          <p className="text-xs font-medium tabular-nums text-ink-secondary">
            {billing.planConfig.name} (${billing.planConfig.priceMonthly}/mo) ·{" "}
            {billing.usage.teamMembersCount} /{" "}
            {billing.planConfig.maxTeamMembers} seats ·{" "}
            {billing.usage.customDomainsCount} custom{" "}
            {billing.usage.customDomainsCount === 1 ? "domain" : "domains"}
          </p>
        </div>

        <QuotaUsageStrip billing={billing} showUpgradeLink={false} />

        <dl className="grid grid-cols-1 gap-4 rounded-lg border border-line-hairline bg-paper-elevated p-4 text-sm sm:grid-cols-3">
          <div className="min-w-0">
            <dt className="text-xs font-semibold text-ink-secondary">
              Custom domains
            </dt>
            <dd className="mt-1 font-medium text-ink-primary">
              {billing.planConfig.customDomains
                ? "Included (CNAME/TXT/CAA)"
                : "Requires Creator or higher"}
            </dd>
          </div>
          <div className="min-w-0">
            <dt className="text-xs font-semibold text-ink-secondary">
              Hosted platform badge
            </dt>
            <dd className="mt-1 font-medium text-ink-primary">
              {billing.planConfig.showBadge
                ? "Displayed on hosted viewer"
                : "Hidden on hosted viewer"}
            </dd>
          </div>
          <div className="min-w-0">
            <dt className="text-xs font-semibold text-ink-secondary">
              Private &amp; gated showcases
            </dt>
            <dd className="mt-1 font-medium text-ink-primary">
              {billing.planConfig.privateVisibility
                ? "Private, password, and email gates enabled"
                : "Public and unlisted only"}
            </dd>
          </div>
        </dl>
      </section>

      {/* 4-Tier Plan Switcher (flat top-level cards on bg-paper-ground — ZERO nested cards) */}
      <section className="space-y-4">
        <h2 className="font-display text-lg font-bold text-ink-primary">
          Workspace plans
        </h2>
        <div className="grid grid-cols-1 gap-5 md:grid-cols-2 xl:grid-cols-4">
          {billing.availablePlans.map((tier) => {
            const isCurrent = tier.id === billing.plan;
            const isUpgrade = PLAN_ORDER[tier.id] > PLAN_ORDER[billing.plan];

            const specs = [
              `${tier.maxProjects} showcases`,
              `${formatBytes(tier.maxStorageBytes)} storage`,
              `${tier.maxMonthlyVisits.toLocaleString("en-US")} monthly visits`,
              `${tier.maxAiCredits.toLocaleString("en-US")} AI credits/mo`,
              `${tier.maxTeamMembers} workspace ${tier.maxTeamMembers === 1 ? "seat" : "seats"}`,
              tier.customDomains
                ? "Custom domains & private gates"
                : "Instant .host URLs with badge",
            ];

            return (
              <article
                key={tier.id}
                className="flex min-w-0 flex-col justify-between rounded-lg border border-line-hairline bg-paper-elevated p-5"
              >
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h3 className="font-display text-base font-bold text-ink-primary">
                      {tier.name}
                    </h3>
                    {isCurrent ? (
                      <Badge tone="success">Current plan</Badge>
                    ) : null}
                  </div>

                  <p className="mt-2.5 flex items-baseline gap-1">
                    <span className="font-display text-3xl font-extrabold tabular-nums text-ink-primary">
                      ${tier.priceMonthly}
                    </span>
                    <span className="text-xs font-medium text-ink-secondary">
                      /month
                    </span>
                  </p>

                  <ul className="mt-4 space-y-2 border-t border-line-hairline pt-4 text-xs text-ink-primary">
                    {specs.map((line) => (
                      <li key={line} className="flex items-start gap-2">
                        <Check
                          className="mt-0.5 h-3.5 w-3.5 shrink-0 text-aizome"
                          aria-hidden="true"
                        />
                        <span>{line}</span>
                      </li>
                    ))}
                  </ul>
                </div>

                <div className="mt-5 border-t border-line-hairline pt-4">
                  {isCurrent ? (
                    <Button variant="secondary" size="sm" fullWidth disabled>
                      Current plan
                    </Button>
                  ) : (
                    <Button
                      variant={isUpgrade ? "primary" : "secondary"}
                      size="sm"
                      fullWidth
                      disabled={
                        !canAdmin || updatingPlan !== null || switchingWorkspace
                      }
                      loading={updatingPlan === tier.id}
                      onClick={() => void handlePlanSwitch(tier.id)}
                    >
                      {isUpgrade
                        ? `Upgrade to ${tier.name}`
                        : `Switch to ${tier.name}`}
                    </Button>
                  )}
                </div>
              </article>
            );
          })}
        </div>
      </section>

      {/* Monthly Spending Cap Sheet */}
      <section className="rounded-lg border border-line-hairline bg-paper-elevated p-5 sm:p-6">
        <h2 className="font-display text-lg font-bold text-ink-primary">
          Monthly spending cap
        </h2>
        <p className="mt-2 max-w-[65ch] text-sm text-ink-secondary">
          Set a hard monthly ceiling in USD for optional overage billing. A cap
          of $0.00 enforces strict plan quota pauses with zero surprise charges.
        </p>

        <form
          onSubmit={handleSpendingCapSave}
          className="mt-5 flex flex-col gap-3 sm:flex-row sm:items-end"
        >
          <div className="min-w-0 max-w-xs flex-1">
            <Input
              label="Monthly spending cap (USD)"
              type="number"
              min="0"
              max="100000"
              step="0.01"
              prefix="$"
              disabled={!canAdmin || savingCap || switchingWorkspace}
              value={capDollars}
              onChange={(event) => setCapDollars(event.target.value)}
            />
          </div>
          <Button
            type="submit"
            variant="secondary"
            size="md"
            disabled={!canAdmin || switchingWorkspace}
            loading={savingCap}
          >
            Save spending cap
          </Button>
        </form>
      </section>
    </div>
  );
}
