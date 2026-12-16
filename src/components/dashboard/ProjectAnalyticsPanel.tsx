"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Download } from "lucide-react";
import { buttonClasses } from "@/components/ui/Button";
import {
  formatUtcTimestamp,
  readApiError,
  type AnalyticsSummaryDto,
  type LeadsResponseDto,
} from "./types";

export interface ProjectAnalyticsPanelProps {
  projectId: string;
}

const DAY_WINDOWS = [7, 30, 90] as const;

export function ProjectAnalyticsPanel({
  projectId,
}: ProjectAnalyticsPanelProps) {
  const abortRef = useRef<AbortController | null>(null);
  const [days, setDays] = useState<(typeof DAY_WINDOWS)[number]>(30);
  const [analytics, setAnalytics] = useState<AnalyticsSummaryDto | null>(null);
  const [leads, setLeads] = useState<LeadsResponseDto | null>(null);
  const [loading, setLoading] = useState(true);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const loadData = useCallback(async () => {
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;

    setLoading(true);
    setErrorMessage(null);
    try {
      const [analyticsRes, leadsRes] = await Promise.all([
        fetch(
          `/api/analytics?projectId=${encodeURIComponent(projectId)}&days=${days}`,
          { signal: controller.signal, cache: "no-store" },
        ),
        fetch(
          `/api/publish/leads?projectId=${encodeURIComponent(projectId)}&format=json`,
          { signal: controller.signal, cache: "no-store" },
        ),
      ]);
      if (controller.signal.aborted) {
        return;
      }

      if (!analyticsRes.ok) {
        const err = await readApiError(
          analyticsRes,
          "Unable to load analytics summary.",
        );
        if (controller.signal.aborted) {
          return;
        }
        setErrorMessage(err.message);
        return;
      }

      const analyticsData = (await analyticsRes.json()) as AnalyticsSummaryDto;
      if (controller.signal.aborted) {
        return;
      }
      setAnalytics(analyticsData);

      if (leadsRes.ok) {
        const leadsData = (await leadsRes.json()) as LeadsResponseDto;
        if (controller.signal.aborted) {
          return;
        }
        setLeads(leadsData);
      }
    } catch (err) {
      if (
        !controller.signal.aborted &&
        (err as { name?: string })?.name !== "AbortError"
      ) {
        setErrorMessage("Network error while loading analytics.");
      }
    } finally {
      if (abortRef.current === controller) {
        abortRef.current = null;
      }
      if (!controller.signal.aborted) {
        setLoading(false);
      }
    }
  }, [projectId, days]);

  useEffect(() => {
    void loadData();
    return () => {
      abortRef.current?.abort();
      abortRef.current = null;
    };
  }, [loadData]);

  if (loading && !analytics) {
    return (
      <p role="status" className="text-sm text-ink-secondary">
        Loading privacy-first analytics and captured leads...
      </p>
    );
  }

  const recentDays = (analytics?.dailySeries ?? []).slice(-14);
  const maxDailyViews = Math.max(
    1,
    ...recentDays.map((bucket) => bucket.views + bucket.embedViews),
  );
  const maxSceneViews = Math.max(
    1,
    ...(analytics?.sceneFunnel ?? []).map((item) => item.views),
  );

  return (
    <div className="divide-y divide-line-hairline">
      {errorMessage ? (
        <div
          role="alert"
          className="mb-4 rounded-md border border-status-danger bg-status-danger-soft px-4 py-3 text-sm font-medium text-status-danger"
        >
          {errorMessage}
        </div>
      ) : null}

      {/* Window selector & KPI strip */}
      <section className="pb-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h3 className="font-display text-base font-semibold text-ink-primary">
            Traffic overview
          </h3>
          <div
            role="group"
            aria-label="Analytics time window"
            className="inline-flex items-center gap-1"
          >
            {DAY_WINDOWS.map((option) => {
              const selected = days === option;
              return (
                <button
                  key={option}
                  type="button"
                  aria-pressed={selected}
                  onClick={() => setDays(option)}
                  className={[
                    "min-h-10 rounded-md border px-3 py-1.5 text-xs font-semibold tabular-nums transition-colors duration-150 ease-editorial focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-aizome",
                    selected
                      ? "border-aizome bg-aizome text-paper-elevated"
                      : "border-line-hairline bg-paper-elevated text-ink-primary hover:bg-paper-subtle",
                  ].join(" ")}
                >
                  {option}d
                </button>
              );
            })}
          </div>
        </div>

        {analytics ? (
          <dl className="mt-4 grid grid-cols-2 gap-4 sm:grid-cols-3">
            <div className="min-w-0">
              <dt className="text-xs font-medium text-ink-secondary">
                Views ({days}d)
              </dt>
              <dd className="mt-1 font-display text-2xl font-bold tabular-nums text-ink-primary">
                {analytics.totalViews.toLocaleString("en-US")}
              </dd>
            </div>
            <div className="min-w-0">
              <dt className="text-xs font-medium text-ink-secondary">
                Unique visitors
              </dt>
              <dd className="mt-1 font-display text-2xl font-bold tabular-nums text-ink-primary">
                {analytics.uniqueVisitors.toLocaleString("en-US")}
              </dd>
            </div>
            <div className="min-w-0">
              <dt className="text-xs font-medium text-ink-secondary">
                Embed views
              </dt>
              <dd className="mt-1 font-display text-2xl font-bold tabular-nums text-ink-primary">
                {analytics.embedViews.toLocaleString("en-US")}
              </dd>
            </div>
            <div className="min-w-0">
              <dt className="text-xs font-medium text-ink-secondary">
                Lifetime views
              </dt>
              <dd className="mt-1 font-display text-xl font-bold tabular-nums text-ink-primary">
                {analytics.lifetimeViews.toLocaleString("en-US")}
              </dd>
            </div>
            <div className="min-w-0">
              <dt className="text-xs font-medium text-ink-secondary">
                Reactions
              </dt>
              <dd className="mt-1 font-display text-xl font-bold tabular-nums text-ink-primary">
                {analytics.reactionsCount.toLocaleString("en-US")}
              </dd>
            </div>
            <div className="min-w-0">
              <dt className="text-xs font-medium text-ink-secondary">
                Captured leads
              </dt>
              <dd className="mt-1 font-display text-xl font-bold tabular-nums text-ink-primary">
                {analytics.leadsCount.toLocaleString("en-US")}
              </dd>
            </div>
          </dl>
        ) : null}
      </section>

      {/* Daily Traffic Bars */}
      <section className="py-6">
        <h3 className="font-display text-base font-semibold text-ink-primary">
          Daily views (recent 14 days)
        </h3>
        {recentDays.every((d) => d.views + d.embedViews === 0) ? (
          <p className="mt-3 text-sm text-ink-secondary">
            No pageviews or embed views recorded during this window yet.
          </p>
        ) : (
          <ul className="mt-4 space-y-2">
            {recentDays.map((bucket) => {
              const combined = bucket.views + bucket.embedViews;
              const widthPct = Math.round((combined / maxDailyViews) * 100);
              return (
                <li
                  key={bucket.date}
                  className="grid grid-cols-12 items-center gap-2 text-xs tabular-nums"
                >
                  <span className="col-span-4 font-mono text-ink-secondary sm:col-span-3">
                    {bucket.date}
                  </span>
                  <div className="col-span-6 h-2.5 overflow-hidden rounded-full bg-paper-subtle sm:col-span-7">
                    <div
                      className="h-full rounded-full bg-aizome"
                      style={{ width: `${widthPct}%` }}
                    />
                  </div>
                  <span className="col-span-2 text-right font-semibold text-ink-primary">
                    {combined.toLocaleString("en-US")}
                  </span>
                </li>
              );
            })}
          </ul>
        )}
      </section>

      {/* Scene Funnel */}
      <section className="py-6">
        <h3 className="font-display text-base font-semibold text-ink-primary">
          Scene engagement funnel
        </h3>
        {!analytics || analytics.sceneFunnel.length === 0 ? (
          <p className="mt-3 text-sm text-ink-secondary">
            No scenes found for funnel tracking.
          </p>
        ) : (
          <ul className="mt-4 space-y-3">
            {analytics.sceneFunnel.map((scene) => {
              const pct = Math.round((scene.views / maxSceneViews) * 100);
              return (
                <li key={scene.sceneId} className="space-y-1.5">
                  <div className="flex flex-wrap items-baseline justify-between gap-2 text-xs">
                    <span className="min-w-0 break-words [overflow-wrap:anywhere] font-semibold text-ink-primary">
                      Scene {scene.orderIndex + 1}: {scene.title}
                    </span>
                    <span className="shrink-0 tabular-nums text-ink-secondary">
                      {scene.views.toLocaleString("en-US")} views ·{" "}
                      {scene.choiceClicks.toLocaleString("en-US")} choices
                    </span>
                  </div>
                  <div className="h-2 w-full overflow-hidden rounded-full bg-paper-subtle">
                    <div
                      className="h-full rounded-full bg-vermilion"
                      style={{ width: `${pct}%` }}
                    />
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </section>

      {/* Top Referrers & UTM Sources */}
      <section className="grid grid-cols-1 gap-6 py-6 sm:grid-cols-2">
        <div className="min-w-0">
          <h3 className="font-display text-base font-semibold text-ink-primary">
            Top referrers
          </h3>
          {!analytics || analytics.topReferrers.length === 0 ? (
            <p className="mt-2.5 text-sm text-ink-secondary">
              No external referrers recorded yet.
            </p>
          ) : (
            <ul className="mt-3 divide-y divide-line-hairline text-xs">
              {analytics.topReferrers.map((ref) => (
                <li
                  key={ref.referrer}
                  className="flex items-center justify-between gap-2 py-2"
                >
                  <span className="min-w-0 break-all font-mono text-ink-primary">
                    {ref.referrer}
                  </span>
                  <span className="shrink-0 font-semibold tabular-nums text-ink-secondary">
                    {ref.count.toLocaleString("en-US")}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </div>

        <div className="min-w-0">
          <h3 className="font-display text-base font-semibold text-ink-primary">
            Top UTM sources
          </h3>
          {!analytics || analytics.topUtmSources.length === 0 ? (
            <p className="mt-2.5 text-sm text-ink-secondary">
              No UTM campaign tags recorded yet.
            </p>
          ) : (
            <ul className="mt-3 divide-y divide-line-hairline text-xs">
              {analytics.topUtmSources.map((utm) => (
                <li
                  key={utm.utmSource}
                  className="flex items-center justify-between gap-2 py-2"
                >
                  <span className="min-w-0 break-all font-mono text-ink-primary">
                    {utm.utmSource}
                  </span>
                  <span className="shrink-0 font-semibold tabular-nums text-ink-secondary">
                    {utm.count.toLocaleString("en-US")}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </div>
      </section>

      {/* Captured Leads & CSV Export */}
      <section className="pt-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h3 className="font-display text-base font-semibold text-ink-primary">
            Captured email leads ({leads?.total ?? 0})
          </h3>
          <a
            href={`/api/publish/leads?projectId=${encodeURIComponent(projectId)}&format=csv`}
            download
            className={buttonClasses({ variant: "secondary", size: "sm" })}
          >
            <Download className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            Export CSV
          </a>
        </div>

        {!leads || leads.leads.length === 0 ? (
          <p className="mt-3 text-sm text-ink-secondary">
            No leads captured yet. Set visibility to Email gate to collect
            viewer emails before playback.
          </p>
        ) : (
          <ul className="mt-4 divide-y divide-line-hairline">
            {leads.leads.map((lead) => (
              <li key={lead.id} className="space-y-1 py-3">
                <div className="flex flex-wrap items-baseline justify-between gap-2">
                  <span className="min-w-0 break-all font-mono text-sm font-medium text-ink-primary">
                    {lead.email}
                  </span>
                  <span className="shrink-0 font-mono text-xs tabular-nums text-ink-secondary">
                    {formatUtcTimestamp(lead.createdAt)}
                  </span>
                </div>
                {lead.note ? (
                  <p className="min-w-0 break-words [overflow-wrap:anywhere] text-xs text-ink-secondary">
                    {lead.note}
                  </p>
                ) : null}
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
