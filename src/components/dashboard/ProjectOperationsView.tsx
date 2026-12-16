"use client";

import { useEffect, useRef, useState, type KeyboardEvent } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { ArrowLeft, ExternalLink } from "lucide-react";
import { STATUS_META, getFormatMeta } from "@/components/studio/types";
import { Badge } from "@/components/ui/Badge";
import { buttonClasses } from "@/components/ui/Button";
import type { WorkspaceRole } from "@/lib/types";
import { ProjectAnalyticsPanel } from "./ProjectAnalyticsPanel";
import { ProjectDomainsPanel } from "./ProjectDomainsPanel";
import { ProjectPublishPanel } from "./ProjectPublishPanel";
import {
  VISIBILITY_BADGE_META,
  normalizeProjectOperationsTab,
  type DashboardProjectItem,
  type ProjectOperationsTabId,
} from "./types";

export interface ProjectOperationsViewProps {
  project: DashboardProjectItem;
  workspaceName: string;
  role: WorkspaceRole;
  initialTab?: ProjectOperationsTabId;
}

const TABS: ReadonlyArray<{ id: ProjectOperationsTabId; label: string }> = [
  { id: "releases", label: "Releases & Rollback" },
  { id: "analytics", label: "Analytics & Leads" },
  { id: "domains", label: "Custom Domains" },
];

export function ProjectOperationsView({
  project,
  workspaceName,
  role,
  initialTab = "releases",
}: ProjectOperationsViewProps) {
  const searchParams = useSearchParams();
  const urlTabParam = searchParams ? searchParams.get("tab") : null;
  const resolvedUrlTab = searchParams
    ? normalizeProjectOperationsTab(urlTabParam ?? undefined)
    : initialTab;

  const [activeTab, setActiveTab] =
    useState<ProjectOperationsTabId>(resolvedUrlTab);
  const [projectStatus, setProjectStatus] = useState(project.status);
  const tabRefs = useRef<Array<HTMLButtonElement | null>>([]);

  useEffect(() => {
    setProjectStatus(project.status);
  }, [project.id, project.status]);

  useEffect(() => {
    const expectedPath = `/dashboard/projects/${encodeURIComponent(project.id)}`;
    if (
      typeof window !== "undefined" &&
      window.location.pathname === expectedPath
    ) {
      const windowTabParam = new URLSearchParams(window.location.search).get(
        "tab",
      );
      if (windowTabParam !== urlTabParam) {
        // Ignore stale low-priority startTransition from an earlier rapid tab change
        return;
      }
    }
    setActiveTab(resolvedUrlTab);
  }, [project.id, resolvedUrlTab, urlTabParam]);

  const formatMeta = getFormatMeta(project.format);
  const statusMeta = STATUS_META[projectStatus] ?? STATUS_META.draft;
  const visMeta =
    VISIBILITY_BADGE_META[project.visibility] ?? VISIBILITY_BADGE_META.public;

  function handleSelectTab(nextTab: ProjectOperationsTabId) {
    setActiveTab(nextTab);
    if (typeof window === "undefined") {
      return;
    }
    const expectedPath = `/dashboard/projects/${encodeURIComponent(project.id)}`;
    if (window.location.pathname !== expectedPath) {
      return;
    }
    const nextUrl =
      nextTab === "releases"
        ? expectedPath
        : `${expectedPath}?tab=${encodeURIComponent(nextTab)}`;
    const currentFull = `${window.location.pathname}${window.location.search}`;
    if (currentFull !== nextUrl) {
      window.history.replaceState(null, "", nextUrl);
    }
  }

  function handleTabKeyDown(event: KeyboardEvent<HTMLButtonElement>, idx: number) {
    let nextIdx: number | null = null;
    if (event.key === "ArrowRight") {
      nextIdx = (idx + 1) % TABS.length;
    } else if (event.key === "ArrowLeft") {
      nextIdx = (idx - 1 + TABS.length) % TABS.length;
    } else if (event.key === "Home") {
      nextIdx = 0;
    } else if (event.key === "End") {
      nextIdx = TABS.length - 1;
    }

    if (nextIdx !== null) {
      event.preventDefault();
      const target = TABS[nextIdx];
      if (target) {
        handleSelectTab(target.id);
        tabRefs.current[nextIdx]?.focus();
      }
    }
  }

  return (
    <div className="space-y-6">
      <div>
        <Link
          href={`/dashboard?workspace=${encodeURIComponent(project.workspaceId)}`}
          className="inline-flex min-h-10 items-center gap-1.5 text-sm font-medium text-aizome underline-offset-4 hover:text-aizome-hover hover:underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-aizome"
        >
          <ArrowLeft className="h-4 w-4 shrink-0" aria-hidden="true" />
          <span>Back to {workspaceName}</span>
        </Link>
      </div>

      <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
        <div className="min-w-0">
          <h1 className="min-w-0 break-words [overflow-wrap:anywhere] font-display text-2xl font-bold tracking-[-0.02em] text-ink-primary sm:text-3xl">
            {project.title}
          </h1>
          <div className="mt-2 flex flex-wrap items-center gap-2">
            <Badge tone={formatMeta.tone}>{formatMeta.label}</Badge>
            <Badge tone={statusMeta.tone}>{statusMeta.label}</Badge>
            <Badge tone={visMeta.tone}>{visMeta.label}</Badge>
            <span className="break-all font-mono text-xs text-ink-secondary">
              /s/{project.slug}
            </span>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <Link
            href={`/studio/${project.id}`}
            className={buttonClasses({ variant: "primary", size: "sm" })}
          >
            Open Studio
          </Link>
          {projectStatus === "published" ? (
            <a
              href={`/s/${project.slug}`}
              target="_blank"
              rel="noopener noreferrer"
              className={buttonClasses({ variant: "secondary", size: "sm" })}
            >
              <span>View Live</span>
              <ExternalLink
                className="h-3.5 w-3.5 shrink-0"
                aria-hidden="true"
              />
            </a>
          ) : null}
        </div>
      </div>

      {/* Horizontal WAI-ARIA Tabs directly on bg-paper-ground */}
      <div
        role="tablist"
        aria-label="Showcase operations"
        className="flex flex-wrap gap-1 border-b border-line-hairline"
      >
        {TABS.map((tab, idx) => {
          const selected = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              ref={(el) => {
                tabRefs.current[idx] = el;
              }}
              id={`project-op-tab-${tab.id}`}
              role="tab"
              type="button"
              aria-selected={selected}
              aria-controls={`project-op-panel-${tab.id}`}
              tabIndex={selected ? 0 : -1}
              onClick={() => handleSelectTab(tab.id)}
              onKeyDown={(event) => handleTabKeyDown(event, idx)}
              className={[
                "inline-flex min-h-11 items-center border-b-2 px-4 py-2.5 text-sm font-semibold transition-colors duration-150 ease-editorial focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-aizome",
                selected
                  ? "border-vermilion text-ink-primary"
                  : "border-transparent text-ink-secondary hover:text-ink-primary",
              ].join(" ")}
            >
              {tab.label}
            </button>
          );
        })}
      </div>

      <section
        id={`project-op-panel-${activeTab}`}
        role="tabpanel"
        aria-labelledby={`project-op-tab-${activeTab}`}
        className="rounded-lg border border-line-hairline bg-paper-elevated p-5 sm:p-6"
      >
        <h2 className="mb-5 font-display text-lg font-bold text-ink-primary">
          {TABS.find((t) => t.id === activeTab)?.label}
        </h2>
        {activeTab === "releases" ? (
          <ProjectPublishPanel
            projectId={project.id}
            workspaceId={project.workspaceId}
            role={role}
            onProjectMutated={() => setProjectStatus("published")}
          />
        ) : null}

        {activeTab === "analytics" ? (
          <ProjectAnalyticsPanel projectId={project.id} />
        ) : null}

        {activeTab === "domains" ? (
          <ProjectDomainsPanel
            projectId={project.id}
            workspaceId={project.workspaceId}
            role={role}
          />
        ) : null}
      </section>
    </div>
  );
}
