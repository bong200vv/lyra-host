"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Plus, RotateCcw, Search, Settings, Terminal } from "lucide-react";
import type { BillingSummaryPayload } from "@/app/api/billing/service";
import { setActiveWorkspaceAction } from "@/app/settings/actions";
import { FORMAT_OPTIONS } from "@/components/studio/types";
import { Badge } from "@/components/ui/Badge";
import { Button, buttonClasses } from "@/components/ui/Button";
import { getPlanConfig } from "@/lib/plans";
import type { WorkspaceSummary } from "@/lib/types";
import { DashboardSlideOverDrawer } from "./DashboardSlideOverDrawer";
import { DeleteProjectModal } from "./DeleteProjectModal";
import { NewShowcaseModal } from "./NewShowcaseModal";
import { ProjectAnalyticsPanel } from "./ProjectAnalyticsPanel";
import { ProjectCard } from "./ProjectCard";
import { ProjectDomainsPanel } from "./ProjectDomainsPanel";
import { ProjectPublishPanel } from "./ProjectPublishPanel";
import { QuotaUsageStrip } from "./QuotaUsageStrip";
import {
  DASHBOARD_CONTROL_CLASSES,
  DEFAULT_PROJECT_FILTERS,
  ROLE_LABELS,
  areProjectFiltersEqual,
  canEditWorkspace,
  isProjectFetchSatisfiedByInFlight,
  isStaleInitialWorkspaceForUrl,
  mergeWorkspaceSummaries,
  readApiError,
  type DashboardInFlightProjectRequest,
  type DashboardInitialData,
  type DashboardProjectFilters,
  type DashboardProjectItem,
} from "./types";

export interface DashboardClientProps {
  initialData: DashboardInitialData;
}

type DrawerKind = "releases" | "analytics" | "domains";

interface ActiveDrawerState {
  kind: DrawerKind;
  project: DashboardProjectItem;
}

export function DashboardClient({ initialData }: DashboardClientProps) {
  const searchParams = useSearchParams();
  const urlWorkspaceId = (searchParams.get("workspace") ?? "").trim();

  const newShowcaseBtnRef = useRef<HTMLButtonElement | null>(null);
  const deleteTriggerRef = useRef<HTMLButtonElement | null>(null);
  const fetchAbortRef = useRef<AbortController | null>(null);
  const workspaceLookupAbortRef = useRef<AbortController | null>(null);
  const inFlightRequestRef = useRef<DashboardInFlightProjectRequest | null>(
    null,
  );
  const lastProcessedUrlWorkspaceIdRef = useRef<string | null>(null);
  const urlWorkspaceIdRef = useRef(urlWorkspaceId);
  urlWorkspaceIdRef.current = urlWorkspaceId;
  const initialDataRef = useRef(initialData);
  initialDataRef.current = initialData;
  const didMountFiltersRef = useRef(false);
  const unmountedRef = useRef(false);
  const activeWorkspaceIdRef = useRef(initialData.activeWorkspace.id);
  const appliedWorkspaceIdRef = useRef(initialData.activeWorkspace.id);
  const billingWorkspaceIdRef = useRef(initialData.billing.workspace.id);
  const syncedInitialWorkspaceIdRef = useRef(initialData.activeWorkspace.id);
  const switchingWorkspaceRef = useRef(false);
  const workspaceSwitchSeqRef = useRef(0);
  const serverPropsCommitCountRef = useRef(0);
  const actionCommitResolverRef = useRef<(() => void) | null>(null);

  const [workspaces, setWorkspaces] = useState<WorkspaceSummary[]>(
    initialData.workspaces,
  );
  const workspacesRef = useRef<WorkspaceSummary[]>(workspaces);
  workspacesRef.current = workspaces;
  const [activeWorkspace, setActiveWorkspace] = useState(
    initialData.activeWorkspace,
  );
  const [billing, setBilling] = useState<BillingSummaryPayload>(
    initialData.billing,
  );
  const [projects, setProjects] = useState<DashboardProjectItem[]>(
    initialData.projects,
  );
  const [projectCount, setProjectCount] = useState(initialData.projectCount);

  const [search, setSearch] = useState(DEFAULT_PROJECT_FILTERS.search);
  const [formatFilter, setFormatFilter] = useState(
    DEFAULT_PROJECT_FILTERS.format,
  );
  const [statusFilter, setStatusFilter] = useState(
    DEFAULT_PROJECT_FILTERS.status,
  );
  const filtersRef = useRef<DashboardProjectFilters>({
    search,
    format: formatFilter,
    status: statusFilter,
  });
  filtersRef.current = {
    search,
    format: formatFilter,
    status: statusFilter,
  };
  const appliedFiltersRef = useRef<DashboardProjectFilters>({
    ...DEFAULT_PROJECT_FILTERS,
  });
  const [loadingProjects, setLoadingProjects] = useState(false);
  const [switchingWorkspace, setSwitchingWorkspace] = useState(false);
  const [duplicatingId, setDuplicatingId] = useState<string | null>(null);

  const [newModalOpen, setNewModalOpen] = useState(false);
  const [projectToDelete, setProjectToDelete] =
    useState<DashboardProjectItem | null>(null);
  const [activeDrawer, setActiveDrawer] = useState<ActiveDrawerState | null>(
    null,
  );

  const [notice, setNotice] = useState<{
    tone: "status" | "error";
    text: string;
    upgradeHref?: string;
  } | null>(null);

  const canEdit = canEditWorkspace(activeWorkspace.role);
  const activePlanConfig =
    billing.workspace.id === activeWorkspace.id
      ? billing.planConfig
      : getPlanConfig(activeWorkspace.plan);

  const fetchWorkspaceProjectsAndBilling = useCallback(
    async (
      workspaceId: string,
      opts: DashboardProjectFilters,
      refreshBilling: boolean,
    ) => {
      fetchAbortRef.current?.abort();
      const controller = new AbortController();
      fetchAbortRef.current = controller;
      inFlightRequestRef.current = {
        workspaceId,
        filters: { ...opts },
      };
      setLoadingProjects(true);

      try {
        const params = new URLSearchParams();
        params.set("workspaceId", workspaceId);
        if (opts.format !== "all") {
          params.set("format", opts.format);
        }
        if (opts.status !== "all") {
          params.set("status", opts.status);
        }
        if (opts.search.trim()) {
          params.set("search", opts.search.trim());
        }

        const requests: Promise<Response>[] = [
          fetch(`/api/projects?${params.toString()}`, {
            signal: controller.signal,
            cache: "no-store",
          }),
        ];

        const shouldRefreshBilling =
          refreshBilling || billingWorkspaceIdRef.current !== workspaceId;

        if (shouldRefreshBilling) {
          requests.push(
            fetch(
              `/api/billing?workspaceId=${encodeURIComponent(workspaceId)}`,
              {
                signal: controller.signal,
                cache: "no-store",
              },
            ),
          );
        }

        const [projectsRes, billingRes] = await Promise.all(requests);
        if (controller.signal.aborted) {
          return;
        }

        if (!projectsRes.ok) {
          const err = await readApiError(
            projectsRes,
            "Unable to load showcases for this workspace.",
          );
          if (controller.signal.aborted) {
            return;
          }
          setNotice({ tone: "error", text: err.message });
          return;
        }

        const projData = (await projectsRes.json()) as {
          projects: DashboardProjectItem[];
          projectCount: number;
        };
        if (controller.signal.aborted) {
          return;
        }
        appliedWorkspaceIdRef.current = workspaceId;
        appliedFiltersRef.current = { ...opts };
        setProjects(projData.projects);
        setProjectCount(projData.projectCount);

        if (billingRes && billingRes.ok) {
          const billData = (await billingRes.json()) as BillingSummaryPayload;
          if (controller.signal.aborted) {
            return;
          }
          billingWorkspaceIdRef.current = billData.workspace.id;
          activeWorkspaceIdRef.current = billData.workspace.id;
          setBilling(billData);
          setActiveWorkspace(billData.workspace);
          setWorkspaces((prev) =>
            prev.map((ws) =>
              ws.id === billData.workspace.id ? billData.workspace : ws,
            ),
          );
        }
      } catch (err) {
        if (
          !controller.signal.aborted &&
          (err as { name?: string })?.name !== "AbortError"
        ) {
          setNotice({
            tone: "error",
            text: "Network error while refreshing dashboard.",
          });
        }
      } finally {
        if (fetchAbortRef.current === controller) {
          fetchAbortRef.current = null;
          inFlightRequestRef.current = null;
        }
        if (!controller.signal.aborted) {
          setLoadingProjects(false);
        }
      }
    },
    [],
  );

  const applyInitialDataSnapshot = useCallback((data: DashboardInitialData) => {
    workspaceSwitchSeqRef.current += 1;
    switchingWorkspaceRef.current = false;
    setSwitchingWorkspace(false);
    workspaceLookupAbortRef.current?.abort();
    workspaceLookupAbortRef.current = null;
    fetchAbortRef.current?.abort();
    fetchAbortRef.current = null;
    inFlightRequestRef.current = null;
    setLoadingProjects(false);
    activeWorkspaceIdRef.current = data.activeWorkspace.id;
    appliedWorkspaceIdRef.current = data.activeWorkspace.id;
    billingWorkspaceIdRef.current = data.billing.workspace.id;
    filtersRef.current = { ...DEFAULT_PROJECT_FILTERS };
    appliedFiltersRef.current = { ...DEFAULT_PROJECT_FILTERS };
    setSearch(DEFAULT_PROJECT_FILTERS.search);
    setFormatFilter(DEFAULT_PROJECT_FILTERS.format);
    setStatusFilter(DEFAULT_PROJECT_FILTERS.status);
    setActiveWorkspace(data.activeWorkspace);
    setBilling(data.billing);
    setProjects(data.projects);
    setProjectCount(data.projectCount);
    setNotice(null);
    setActiveDrawer(null);
    setProjectToDelete(null);
    setNewModalOpen(false);
  }, []);

  const reconcileWorkspaceFromUrl = useCallback(
    (target: WorkspaceSummary) => {
      workspaceSwitchSeqRef.current += 1;
      switchingWorkspaceRef.current = false;
      setSwitchingWorkspace(false);
      workspaceLookupAbortRef.current?.abort();
      workspaceLookupAbortRef.current = null;
      activeWorkspaceIdRef.current = target.id;
      filtersRef.current = { ...DEFAULT_PROJECT_FILTERS };
      setSearch(DEFAULT_PROJECT_FILTERS.search);
      setFormatFilter(DEFAULT_PROJECT_FILTERS.format);
      setStatusFilter(DEFAULT_PROJECT_FILTERS.status);
      setActiveWorkspace(target);
      setNotice(null);
      setActiveDrawer(null);
      setProjectToDelete(null);
      setNewModalOpen(false);
      void fetchWorkspaceProjectsAndBilling(
        target.id,
        { ...DEFAULT_PROJECT_FILTERS },
        true,
      );
    },
    [fetchWorkspaceProjectsAndBilling],
  );

  // Effect 1: Mount/unmount & React 19 Strict Mode cleanup
  useEffect(() => {
    unmountedRef.current = false;
    return () => {
      unmountedRef.current = true;
      lastProcessedUrlWorkspaceIdRef.current = null;
      actionCommitResolverRef.current?.();
      actionCommitResolverRef.current = null;
      workspaceLookupAbortRef.current?.abort();
      workspaceLookupAbortRef.current = null;
      fetchAbortRef.current?.abort();
      fetchAbortRef.current = null;
      inFlightRequestRef.current = null;
    };
  }, []);

  // Track RSC Flight prop commits so replaceDashboardAddressBar only runs after
  // HistoryUpdater (useInsertionEffect) updates window.history.state.__PRIVATE_NEXTJS_INTERNALS_TREE.
  useEffect(() => {
    serverPropsCommitCountRef.current += 1;
    const resolve = actionCommitResolverRef.current;
    if (resolve) {
      actionCommitResolverRef.current = null;
      resolve();
    }
  }, [initialData]);

  // Effect 2: Sync activeWorkspaceIdRef on commit
  useEffect(() => {
    activeWorkspaceIdRef.current = activeWorkspace.id;
  }, [activeWorkspace.id]);

  // Effect 3: Server prop initialData sync (runs BEFORE Effect 4 to preserve R4
  // with 0 /api/projects requests and avoid stale flash on cached Back/Forward)
  useEffect(() => {
    const mergedWorkspaces = mergeWorkspaceSummaries(
      initialData.workspaces,
      workspacesRef.current,
      urlWorkspaceIdRef.current || activeWorkspaceIdRef.current,
    );
    const workspacesChanged =
      mergedWorkspaces.length !== workspacesRef.current.length ||
      mergedWorkspaces.some((ws, idx) => ws !== workspacesRef.current[idx]);
    if (workspacesChanged) {
      workspacesRef.current = mergedWorkspaces;
      setWorkspaces(mergedWorkspaces);
    }

    if (
      initialData.activeWorkspace.id === syncedInitialWorkspaceIdRef.current
    ) {
      return;
    }
    syncedInitialWorkspaceIdRef.current = initialData.activeWorkspace.id;

    if (switchingWorkspaceRef.current) {
      return;
    }

    if (
      isStaleInitialWorkspaceForUrl(
        initialData.activeWorkspace.id,
        urlWorkspaceIdRef.current,
        mergedWorkspaces,
      )
    ) {
      return;
    }

    if (initialData.activeWorkspace.id !== activeWorkspaceIdRef.current) {
      applyInitialDataSnapshot(initialData);
    }
  }, [initialData, applyInitialDataSnapshot]);

  // Effect 4: Reactive URL ?workspace= reconciliation (R6 Browser Back/Forward & external nav)
  useEffect(() => {
    const previousUrlWsId = lastProcessedUrlWorkspaceIdRef.current;
    if (previousUrlWsId === urlWorkspaceId) {
      return;
    }
    lastProcessedUrlWorkspaceIdRef.current = urlWorkspaceId;

    if (!urlWorkspaceId) {
      workspaceLookupAbortRef.current?.abort();
      workspaceLookupAbortRef.current = null;
      if (previousUrlWsId === null) {
        return;
      }
      const snapshot = initialDataRef.current;
      if (
        switchingWorkspaceRef.current ||
        snapshot.activeWorkspace.id !== activeWorkspaceIdRef.current ||
        appliedWorkspaceIdRef.current !== snapshot.activeWorkspace.id ||
        !areProjectFiltersEqual(filtersRef.current, DEFAULT_PROJECT_FILTERS)
      ) {
        applyInitialDataSnapshot(snapshot);
      }
      return;
    }

    if (
      switchingWorkspaceRef.current &&
      initialDataRef.current.activeWorkspace.id === urlWorkspaceId
    ) {
      applyInitialDataSnapshot(initialDataRef.current);
      return;
    }

    if (
      !switchingWorkspaceRef.current &&
      activeWorkspaceIdRef.current === urlWorkspaceId &&
      (appliedWorkspaceIdRef.current === urlWorkspaceId ||
        (fetchAbortRef.current !== null &&
          inFlightRequestRef.current?.workspaceId === urlWorkspaceId))
    ) {
      return;
    }

    const knownWorkspace = workspacesRef.current.find(
      (ws) => ws.id === urlWorkspaceId,
    );
    if (knownWorkspace) {
      reconcileWorkspaceFromUrl(knownWorkspace);
      return;
    }

    // Slow-path: unknown ?workspace= (newly created workspace missing from stale
    // cached initialData, OR bogus/unauthorized ID). Probe GET /api/workspaces
    // (200 OK for authenticated users -> 0 4xx/5xx on bogus IDs).
    workspaceLookupAbortRef.current?.abort();
    const lookupController = new AbortController();
    workspaceLookupAbortRef.current = lookupController;

    void (async () => {
      try {
        const res = await fetch("/api/workspaces", {
          signal: lookupController.signal,
          cache: "no-store",
        });
        if (lookupController.signal.aborted || !res.ok) {
          return;
        }
        const data = (await res.json()) as {
          workspaces: WorkspaceSummary[];
        };
        if (lookupController.signal.aborted || unmountedRef.current) {
          return;
        }
        if (Array.isArray(data.workspaces) && data.workspaces.length > 0) {
          workspacesRef.current = data.workspaces;
          setWorkspaces(data.workspaces);
        }
        if (
          lastProcessedUrlWorkspaceIdRef.current !== urlWorkspaceId ||
          switchingWorkspaceRef.current
        ) {
          return;
        }
        const discovered = data.workspaces.find(
          (ws) => ws.id === urlWorkspaceId,
        );
        if (discovered) {
          reconcileWorkspaceFromUrl(discovered);
        }
      } catch {
        // Silently preserve current valid workspace on abort or network error
      } finally {
        if (workspaceLookupAbortRef.current === lookupController) {
          workspaceLookupAbortRef.current = null;
        }
      }
    })();
  }, [urlWorkspaceId, applyInitialDataSnapshot, reconcileWorkspaceFromUrl]);

  // Effect 5: 200ms filter debounce with in-flight & already-applied guards
  useEffect(() => {
    if (!didMountFiltersRef.current) {
      didMountFiltersRef.current = true;
      return;
    }

    if (switchingWorkspaceRef.current) {
      return;
    }

    if (
      isProjectFetchSatisfiedByInFlight(
        fetchAbortRef.current !== null ? inFlightRequestRef.current : null,
        activeWorkspaceIdRef.current,
        filtersRef.current,
      ) ||
      (fetchAbortRef.current === null &&
        areProjectFiltersEqual(filtersRef.current, appliedFiltersRef.current) &&
        activeWorkspaceIdRef.current === appliedWorkspaceIdRef.current &&
        billingWorkspaceIdRef.current === activeWorkspaceIdRef.current)
    ) {
      return;
    }

    const timer = setTimeout(() => {
      if (switchingWorkspaceRef.current) {
        return;
      }
      if (
        isProjectFetchSatisfiedByInFlight(
          fetchAbortRef.current !== null ? inFlightRequestRef.current : null,
          activeWorkspaceIdRef.current,
          filtersRef.current,
        ) ||
        (fetchAbortRef.current === null &&
          areProjectFiltersEqual(
            filtersRef.current,
            appliedFiltersRef.current,
          ) &&
          activeWorkspaceIdRef.current === appliedWorkspaceIdRef.current &&
          billingWorkspaceIdRef.current === activeWorkspaceIdRef.current)
      ) {
        return;
      }
      void fetchWorkspaceProjectsAndBilling(
        activeWorkspaceIdRef.current,
        { ...filtersRef.current },
        false,
      );
    }, 200);

    return () => {
      clearTimeout(timer);
    };
  }, [
    search,
    formatFilter,
    statusFilter,
    fetchWorkspaceProjectsAndBilling,
  ]);

  function replaceDashboardAddressBar(workspaceId: string) {
    if (
      typeof window === "undefined" ||
      window.location.pathname !== "/dashboard"
    ) {
      return;
    }
    lastProcessedUrlWorkspaceIdRef.current = workspaceId;
    window.history.replaceState(
      null,
      "",
      `/dashboard?workspace=${encodeURIComponent(workspaceId)}`,
    );
  }

  async function handleWorkspaceChange(nextWorkspaceId: string) {
    if (
      nextWorkspaceId === activeWorkspace.id ||
      switchingWorkspace ||
      switchingWorkspaceRef.current
    ) {
      return;
    }

    const found = workspacesRef.current.find(
      (ws) => ws.id === nextWorkspaceId,
    );
    if (!found) {
      return;
    }

    const switchSeq = ++workspaceSwitchSeqRef.current;
    switchingWorkspaceRef.current = true;
    workspaceLookupAbortRef.current?.abort();
    workspaceLookupAbortRef.current = null;
    fetchAbortRef.current?.abort();
    fetchAbortRef.current = null;
    inFlightRequestRef.current = null;
    setLoadingProjects(false);
    setSwitchingWorkspace(true);
    setNotice(null);

    const reconcileActiveWorkspaceFilters = async () => {
      const latestFilters = { ...filtersRef.current };
      const currentWorkspaceId = activeWorkspaceIdRef.current;
      if (
        !areProjectFiltersEqual(latestFilters, appliedFiltersRef.current) ||
        appliedWorkspaceIdRef.current !== currentWorkspaceId
      ) {
        await fetchWorkspaceProjectsAndBilling(
          currentWorkspaceId,
          latestFilters,
          false,
        );
      }
    };

    const commitsBeforeAction = serverPropsCommitCountRef.current;

    try {
      const result = await setActiveWorkspaceAction(nextWorkspaceId);
      if (switchSeq !== workspaceSwitchSeqRef.current || unmountedRef.current) {
        return;
      }

      if (!result.ok) {
        switchingWorkspaceRef.current = false;
        setNotice({ tone: "error", text: result.error });
        await reconcileActiveWorkspaceFilters();
        return;
      }

      activeWorkspaceIdRef.current = found.id;
      setActiveWorkspace(found);

      // Wait until Next.js commits the cookie-revalidated RSC Flight response
      // (so HistoryUpdater's useInsertionEffect writes the new cache-matching
      // __PRIVATE_NEXTJS_INTERNALS_TREE into window.history.state) before
      // replaceState dispatches ACTION_RESTORE; prevents cache-miss lazyData
      // suspension on subsequent Browser Back.
      if (serverPropsCommitCountRef.current === commitsBeforeAction) {
        await new Promise<void>((resolve) => {
          let settled = false;
          const done = () => {
            if (settled) {
              return;
            }
            settled = true;
            clearTimeout(fallbackTimer);
            if (actionCommitResolverRef.current === done) {
              actionCommitResolverRef.current = null;
            }
            resolve();
          };
          const fallbackTimer = setTimeout(done, 150);
          actionCommitResolverRef.current = done;
        });
      }
      await new Promise<void>((resolve) => {
        setTimeout(resolve, 0);
      });
      if (switchSeq !== workspaceSwitchSeqRef.current || unmountedRef.current) {
        return;
      }
      replaceDashboardAddressBar(nextWorkspaceId);
      switchingWorkspaceRef.current = false;

      await fetchWorkspaceProjectsAndBilling(
        nextWorkspaceId,
        { ...filtersRef.current },
        true,
      );
    } catch {
      if (switchSeq !== workspaceSwitchSeqRef.current || unmountedRef.current) {
        return;
      }
      switchingWorkspaceRef.current = false;
      setNotice({
        tone: "error",
        text: "Network error while switching workspaces.",
      });
      await reconcileActiveWorkspaceFilters();
    } finally {
      if (switchSeq === workspaceSwitchSeqRef.current) {
        switchingWorkspaceRef.current = false;
        setSwitchingWorkspace(false);
      }
    }
  }

  async function handleDuplicate(project: DashboardProjectItem) {
    if (!canEdit || duplicatingId) {
      return;
    }

    setDuplicatingId(project.id);
    setNotice(null);

    try {
      const res = await fetch(
        `/api/projects/${encodeURIComponent(project.id)}/duplicate`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({}),
        },
      );

      if (!res.ok) {
        const err = await readApiError(
          res,
          "Unable to duplicate showcase right now.",
        );
        setNotice({
          tone: "error",
          text: err.message,
          upgradeHref:
            err.status === 402 || err.code === "PROJECT_QUOTA_EXCEEDED"
              ? `/settings?tab=billing&workspace=${encodeURIComponent(activeWorkspace.id)}`
              : undefined,
        });
        return;
      }

      const data = (await res.json()) as { project: { title: string } };
      setNotice({
        tone: "status",
        text: `Duplicated showcase as "${data.project.title}".`,
      });
      await fetchWorkspaceProjectsAndBilling(
        activeWorkspaceIdRef.current,
        { ...filtersRef.current },
        true,
      );
    } catch {
      setNotice({
        tone: "error",
        text: "Network error while duplicating showcase.",
      });
    } finally {
      setDuplicatingId(null);
    }
  }

  function handleProjectUpdated(updated: DashboardProjectItem) {
    setProjects((prev) =>
      prev.map((item) => (item.id === updated.id ? updated : item)),
    );
    setNotice({
      tone: "status",
      text: `Updated "${updated.title}".`,
    });
  }

  function handleProjectDeleted(
    projectId: string,
    title: string,
    workspaceId: string,
  ) {
    setProjectToDelete(null);
    if (workspaceId !== activeWorkspaceIdRef.current) {
      return;
    }
    setProjects((prev) => prev.filter((item) => item.id !== projectId));
    setProjectCount((prev) => Math.max(0, prev - 1));
    setBilling((prev) =>
      prev.workspace.id === workspaceId
        ? {
            ...prev,
            usage: {
              ...prev.usage,
              projectsCount: Math.max(0, prev.usage.projectsCount - 1),
            },
          }
        : prev,
    );
    setNotice({
      tone: "status",
      text: `Deleted showcase "${title}".`,
    });
  }

  const hasFilters =
    search.trim().length > 0 ||
    formatFilter !== "all" ||
    statusFilter !== "all";

  return (
    <div className="space-y-8">
      {/* Header Row */}
      <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2.5">
            <h1 className="font-display text-2xl font-bold tracking-[-0.02em] text-ink-primary sm:text-3xl">
              Creator Dashboard
            </h1>
            <Badge tone="aizome">{activePlanConfig.name} plan</Badge>
            <Badge tone="neutral">{ROLE_LABELS[activeWorkspace.role]}</Badge>
          </div>
          <p className="mt-2 max-w-[65ch] break-words [overflow-wrap:anywhere] text-sm text-ink-secondary tabular-nums">
            {activeWorkspace.name} · {projectCount}{" "}
            {projectCount === 1 ? "showcase" : "showcases"} total
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {workspaces.length > 1 ? (
            <div className="min-w-0">
              <label htmlFor="dashboard-workspace-select" className="sr-only">
                Active workspace
              </label>
              <select
                id="dashboard-workspace-select"
                value={activeWorkspace.id}
                disabled={switchingWorkspace}
                onChange={(event) =>
                  void handleWorkspaceChange(event.target.value)
                }
                className="min-h-10 max-w-[14rem] rounded-md border border-line-strong bg-paper-elevated px-3 py-2 text-sm font-medium text-ink-primary focus:border-aizome focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-aizome"
              >
                {workspaces.map((ws) => (
                  <option key={ws.id} value={ws.id}>
                    {ws.name} ({ROLE_LABELS[ws.role]})
                  </option>
                ))}
              </select>
            </div>
          ) : null}

          <Link
            href={`/settings?workspace=${encodeURIComponent(activeWorkspace.id)}`}
            className={buttonClasses({ variant: "secondary", size: "sm" })}
          >
            <Settings className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>Settings</span>
          </Link>

          {/* Plain <a> strictly required so Next.js never auto-prefetches M5 /dashboard/developers */}
          <a
            href="/dashboard/developers"
            className={buttonClasses({ variant: "secondary", size: "sm" })}
          >
            <Terminal className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>Developers</span>
          </a>

          <Button
            ref={newShowcaseBtnRef}
            variant="primary"
            size="sm"
            disabled={!canEdit || switchingWorkspace}
            onClick={() => setNewModalOpen(true)}
          >
            <Plus className="h-4 w-4 shrink-0" aria-hidden="true" />
            New showcase
          </Button>
        </div>
      </div>

      {/* Live 4-meter Quota Strip */}
      <QuotaUsageStrip billing={billing} showUpgradeLink={true} />

      {/* Dismissible Status / Alert Notice */}
      {notice ? (
        <div
          role={notice.tone === "error" ? "alert" : "status"}
          className={[
            "flex flex-wrap items-center justify-between gap-3 rounded-lg border px-4 py-3 text-sm font-medium",
            notice.tone === "error"
              ? "border-status-danger bg-status-danger-soft text-status-danger"
              : "border-status-success bg-status-success-soft text-status-success",
          ].join(" ")}
        >
          <p className="min-w-0 break-words [overflow-wrap:anywhere]">
            {notice.text}{" "}
            {notice.upgradeHref ? (
              <Link
                href={notice.upgradeHref}
                className="font-semibold underline underline-offset-4"
              >
                Upgrade plan
              </Link>
            ) : null}
          </p>
          <button
            type="button"
            onClick={() => setNotice(null)}
            className="text-xs font-semibold underline underline-offset-4"
          >
            Dismiss
          </button>
        </div>
      ) : null}

      {/* Showcases Section */}
      <section aria-labelledby="dashboard-showcases-heading" className="space-y-5">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h2
            id="dashboard-showcases-heading"
            className="font-display text-lg font-semibold text-ink-primary"
          >
            Workspace showcases
          </h2>
          <p className="text-xs font-medium tabular-nums text-ink-secondary">
            {loadingProjects
              ? "Refreshing..."
              : `Showing ${projects.length} of ${projectCount}`}
          </p>
        </div>

        {/* Flat Search & Filter Toolbar */}
        <div className="grid grid-cols-1 gap-3 border-y border-line-hairline py-4 md:grid-cols-12 md:items-end">
          <div className="min-w-0 md:col-span-5">
            <label
              htmlFor="dashboard-search"
              className="mb-1.5 block text-xs font-semibold text-ink-primary"
            >
              Search showcases
            </label>
            <div className="relative">
              <Search
                className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-secondary"
                aria-hidden="true"
              />
              <input
                id="dashboard-search"
                type="search"
                value={search}
                onChange={(event) => setSearch(event.target.value)}
                placeholder="Title, slug, genre, or tag..."
                maxLength={100}
                className={`${DASHBOARD_CONTROL_CLASSES} pl-9`}
              />
            </div>
          </div>

          <div className="min-w-0 md:col-span-3">
            <label
              htmlFor="dashboard-format-filter"
              className="mb-1.5 block text-xs font-semibold text-ink-primary"
            >
              Format
            </label>
            <select
              id="dashboard-format-filter"
              value={formatFilter}
              onChange={(event) => setFormatFilter(event.target.value)}
              className={DASHBOARD_CONTROL_CLASSES}
            >
              <option value="all">All formats</option>
              {FORMAT_OPTIONS.map((opt) => (
                <option key={opt.id} value={opt.id}>
                  {opt.label}
                </option>
              ))}
            </select>
          </div>

          <div className="min-w-0 md:col-span-2">
            <label
              htmlFor="dashboard-status-filter"
              className="mb-1.5 block text-xs font-semibold text-ink-primary"
            >
              Status
            </label>
            <select
              id="dashboard-status-filter"
              value={statusFilter}
              onChange={(event) => setStatusFilter(event.target.value)}
              className={DASHBOARD_CONTROL_CLASSES}
            >
              <option value="all">All statuses</option>
              <option value="published">Published</option>
              <option value="draft">Draft</option>
              <option value="paused">Paused</option>
            </select>
          </div>

          <div className="flex items-center md:col-span-2 md:justify-end">
            {hasFilters ? (
              <Button
                variant="secondary"
                size="md"
                onClick={() => {
                  setSearch("");
                  setFormatFilter("all");
                  setStatusFilter("all");
                }}
              >
                <RotateCcw className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                Clear filters
              </Button>
            ) : null}
          </div>
        </div>

        {/* Project Grid or Empty State */}
        {projects.length === 0 ? (
          <div className="rounded-lg border border-line-hairline bg-paper-elevated p-8 text-center">
            {hasFilters ? (
              <>
                <p className="font-display text-base font-semibold text-ink-primary">
                  No showcases match these filters
                </p>
                <p className="mx-auto mt-2 max-w-[52ch] text-sm text-ink-secondary">
                  Reset your search term or status and format filters to view
                  all workspace projects.
                </p>
                <div className="mt-5">
                  <Button
                    variant="secondary"
                    size="sm"
                    onClick={() => {
                      setSearch("");
                      setFormatFilter("all");
                      setStatusFilter("all");
                    }}
                  >
                    Reset filters
                  </Button>
                </div>
              </>
            ) : (
              <>
                <p className="font-display text-base font-semibold text-ink-primary">
                  {canEdit
                    ? "Create your first interactive anime showcase"
                    : "No showcases in this view-only workspace yet"}
                </p>
                <p className="mx-auto mt-2 max-w-[52ch] text-sm text-ink-secondary">
                  {canEdit
                    ? "Direct branching visual novels, character codices, kinetic storyboards, or illustrated world atlases with built-in cel artwork."
                    : "Ask a workspace editor, admin, or owner to create and publish the first showcase."}
                </p>
                {canEdit ? (
                  <div className="mt-5">
                    <Button
                      variant="primary"
                      size="md"
                      disabled={switchingWorkspace}
                      onClick={() => setNewModalOpen(true)}
                    >
                      <Plus className="h-4 w-4 shrink-0" aria-hidden="true" />
                      Create showcase
                    </Button>
                  </div>
                ) : null}
              </>
            )}
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-6 md:grid-cols-2 lg:grid-cols-3">
            {projects.map((project, idx) => (
              <ProjectCard
                key={project.id}
                project={project}
                cardIndex={idx}
                role={activeWorkspace.role}
                currentUserId={initialData.currentUser.id}
                planConfig={activePlanConfig}
                duplicating={duplicatingId === project.id}
                onUpdated={handleProjectUpdated}
                onOpenReleases={(item) =>
                  setActiveDrawer({ kind: "releases", project: item })
                }
                onOpenAnalytics={(item) =>
                  setActiveDrawer({ kind: "analytics", project: item })
                }
                onOpenDomains={(item) =>
                  setActiveDrawer({ kind: "domains", project: item })
                }
                onDuplicate={(item) => void handleDuplicate(item)}
                onRequestDelete={(item, triggerEl) => {
                  deleteTriggerRef.current = triggerEl;
                  setProjectToDelete(item);
                }}
              />
            ))}
          </div>
        )}
      </section>

      {/* Modals & Drawers */}
      <NewShowcaseModal
        open={newModalOpen}
        workspaceId={activeWorkspace.id}
        workspaceName={activeWorkspace.name}
        planConfig={activePlanConfig}
        hostBaseDomain={initialData.hostBaseDomain}
        returnFocusRef={newShowcaseBtnRef}
        onClose={() => setNewModalOpen(false)}
      />

      <DeleteProjectModal
        project={projectToDelete}
        returnFocusRef={deleteTriggerRef}
        onClose={() => setProjectToDelete(null)}
        onDeleted={handleProjectDeleted}
      />

      <DashboardSlideOverDrawer
        open={activeDrawer !== null}
        title={
          activeDrawer
            ? activeDrawer.kind === "releases"
              ? `Releases: ${activeDrawer.project.title}`
              : activeDrawer.kind === "analytics"
                ? `Analytics & Leads: ${activeDrawer.project.title}`
                : `Custom Domains: ${activeDrawer.project.title}`
            : ""
        }
        subtitle={activeDrawer ? `/s/${activeDrawer.project.slug}` : undefined}
        onClose={() => setActiveDrawer(null)}
      >
        {activeDrawer?.kind === "releases" ? (
          <ProjectPublishPanel
            projectId={activeDrawer.project.id}
            workspaceId={activeWorkspace.id}
            role={activeWorkspace.role}
            onProjectMutated={() => {
              void fetchWorkspaceProjectsAndBilling(
                activeWorkspaceIdRef.current,
                { ...filtersRef.current },
                true,
              );
            }}
          />
        ) : null}

        {activeDrawer?.kind === "analytics" ? (
          <ProjectAnalyticsPanel projectId={activeDrawer.project.id} />
        ) : null}

        {activeDrawer?.kind === "domains" ? (
          <ProjectDomainsPanel
            projectId={activeDrawer.project.id}
            workspaceId={activeWorkspace.id}
            role={activeWorkspace.role}
          />
        ) : null}
      </DashboardSlideOverDrawer>
    </div>
  );
}
