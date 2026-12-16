"use client";

import Link from "next/link";
import type { BillingSummaryPayload } from "@/app/api/billing/service";
import { formatBytes } from "@/lib/plans";

export interface QuotaUsageStripProps {
  billing: BillingSummaryPayload;
  showUpgradeLink?: boolean;
  loading?: boolean;
}

function getPercent(used: number, limit: number): number {
  if (limit <= 0) {
    return 100;
  }
  return Math.min(100, Math.round((used / limit) * 100));
}

function getBarColorClass(percent: number): string {
  if (percent >= 90) {
    return "bg-vermilion";
  }
  if (percent >= 75) {
    return "bg-status-warning";
  }
  return "bg-aizome";
}

/**
 * Single flat 4-meter workspace quota bar directly on bg-paper-ground (zero nested cards).
 */
export function QuotaUsageStrip({
  billing,
  showUpgradeLink = true,
  loading = false,
}: QuotaUsageStripProps) {
  const { planConfig, usage, workspace } = billing;

  const meters = [
    {
      label: "Showcases",
      valueText: `${usage.projectsCount.toLocaleString("en-US")} / ${planConfig.maxProjects.toLocaleString("en-US")}`,
      percent: getPercent(usage.projectsCount, planConfig.maxProjects),
      reached: usage.projectsCount >= planConfig.maxProjects,
    },
    {
      label: "Monthly visits",
      valueText: `${usage.monthlyVisitsUsed.toLocaleString("en-US")} / ${planConfig.maxMonthlyVisits.toLocaleString("en-US")}`,
      percent: getPercent(usage.monthlyVisitsUsed, planConfig.maxMonthlyVisits),
      reached: usage.monthlyVisitsUsed >= planConfig.maxMonthlyVisits,
    },
    {
      label: "Release storage",
      valueText: `${formatBytes(usage.storageBytesUsed)} / ${formatBytes(planConfig.maxStorageBytes)}`,
      percent: getPercent(usage.storageBytesUsed, planConfig.maxStorageBytes),
      reached: usage.storageBytesUsed >= planConfig.maxStorageBytes,
    },
    {
      label: "AI credits",
      valueText: `${usage.aiCreditsUsed.toLocaleString("en-US")} / ${planConfig.maxAiCredits.toLocaleString("en-US")}`,
      percent: getPercent(usage.aiCreditsUsed, planConfig.maxAiCredits),
      reached: usage.aiCreditsUsed >= planConfig.maxAiCredits,
    },
  ];

  const anyReached = meters.some((m) => m.reached);

  return (
    <section
      aria-label="Workspace quota usage"
      aria-busy={loading || undefined}
      className="overflow-hidden rounded-lg border border-line-hairline bg-paper-elevated"
    >
      {loading ? (
        <span role="status" className="sr-only">
          Syncing workspace quotas...
        </span>
      ) : null}

      <div className="grid grid-cols-1 divide-y divide-line-hairline sm:grid-cols-2 sm:divide-y-0 lg:grid-cols-4 lg:divide-x">
        {meters.map((meter) => (
          <div key={meter.label} className="min-w-0 p-4">
            <div className="flex items-baseline justify-between gap-2">
              <span className="text-xs font-semibold text-ink-secondary">
                {meter.label}
              </span>
              <span className="text-xs font-semibold tabular-nums text-ink-primary">
                {loading ? (
                  <span className="font-medium text-ink-secondary">
                    Syncing...
                  </span>
                ) : (
                  meter.valueText
                )}
              </span>
            </div>
            {loading ? (
              <div
                aria-hidden="true"
                className="mt-2.5 h-2 w-full overflow-hidden rounded-full bg-paper-subtle"
              />
            ) : (
              <div
                role="progressbar"
                aria-label={meter.label}
                aria-valuenow={meter.percent}
                aria-valuemin={0}
                aria-valuemax={100}
                className="mt-2.5 h-2 w-full overflow-hidden rounded-full bg-paper-subtle"
              >
                <div
                  className={`h-full rounded-full ${getBarColorClass(meter.percent)}`}
                  style={{ width: `${meter.percent}%` }}
                />
              </div>
            )}
          </div>
        ))}
      </div>

      {!loading && anyReached ? (
        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-line-hairline bg-status-warning-soft px-4 py-2.5 text-sm font-medium text-status-warning">
          <p className="min-w-0 break-words [overflow-wrap:anywhere]">
            One or more {planConfig.name} plan quotas have reached their limit
            in {workspace.name}.
          </p>
          {showUpgradeLink ? (
            <Link
              href={`/settings?tab=billing&workspace=${encodeURIComponent(workspace.id)}`}
              className="shrink-0 font-semibold text-status-warning underline underline-offset-4 hover:opacity-85 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-aizome"
            >
              Upgrade plan
            </Link>
          ) : null}
        </div>
      ) : null}
    </section>
  );
}
