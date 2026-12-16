"use client";

import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type KeyboardEvent,
} from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { ArrowLeft, Settings } from "lucide-react";
import { setActiveWorkspaceAction } from "@/app/settings/actions";
import {
  ROLE_LABELS,
  isHashOnlyUrlChange,
  isSameOriginNavigationClick,
  readApiError,
  resolveSettingsWorkspaceFromUrl,
  type WorkspaceWithCounts,
} from "@/components/dashboard/types";
import { Badge } from "@/components/ui/Badge";
import { buttonClasses } from "@/components/ui/Button";
import type { PublicUser } from "@/lib/types";
import { ApiKeysPanel, type NewlyCreatedKeyBanner } from "./ApiKeysPanel";
import { McpOpenApiPanel } from "./McpOpenApiPanel";
import { WebhooksPanel } from "./WebhooksPanel";
import {
  buildDevelopersSearchParams,
  canManageWorkspaceApiKeys,
  canManageWorkspaceWebhooks,
  canRunMcpWriteTools,
  getRoleCapabilitySummary,
  normalizeDevelopersTab,
  type ApiKeyDto,
  type DeveloperProjectOptionDto,
  type DevelopersTabId,
  type WebhookDeliveryDto,
  type WebhookDto,
} from "./types";

export interface DevelopersClientProps {
  initialUser: PublicUser;
  initialWorkspaces: WorkspaceWithCounts[];
  initialActiveWorkspaceId: string;
  initialApiKeys: ApiKeyDto[];
  initialWebhooks: WebhookDto[];
  initialDeliveries: WebhookDeliveryDto[];
  initialProjects: DeveloperProjectOptionDto[];
  initialTab: DevelopersTabId;
  appUrl: string;
}

const PORTAL_TABS: ReadonlyArray<{ id: DevelopersTabId; label: string }> = [
  { id: "keys", label: "API Keys" },
  { id: "webhooks", label: "Webhooks & Logs" },
  { id: "mcp", label: "MCP & OpenAPI" },
];

export function DevelopersClient({
  initialUser,
  initialWorkspaces,
  initialActiveWorkspaceId,
  initialApiKeys,
  initialWebhooks,
  initialDeliveries,
  initialProjects,
  initialTab,
  appUrl,
}: DevelopersClientProps) {
  const searchParams = useSearchParams();
  const searchParamsString = searchParams ? searchParams.toString() : "";
  const urlTab = searchParams
    ? normalizeDevelopersTab(searchParams.get("tab") ?? undefined)
    : initialTab;
  const urlWsId = searchParams
    ? searchParams.get("workspace")?.trim() || null
    : null;

  const initialUrlWorkspace = resolveSettingsWorkspaceFromUrl(
    urlWsId,
    initialWorkspaces,
    initialActiveWorkspaceId,
  );
  const hasPendingUrlWorkspaceMismatch =
    initialUrlWorkspace.workspaceId !== initialActiveWorkspaceId;

  const tabRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const syncedInitialWorkspaceIdRef = useRef(initialActiveWorkspaceId);
  const activeWorkspaceIdRef = useRef(initialUrlWorkspace.workspaceId);
  const syncedDetailsWorkspaceIdRef = useRef(initialActiveWorkspaceId);
  const workspacesRef = useRef<WorkspaceWithCounts[]>(initialWorkspaces);
  const attemptedUnknownUrlWsRef = useRef<string | null>(null);
  const activeTabRef = useRef<DevelopersTabId>(urlTab);
  const actionInFlightRef = useRef(false);
  const pendingTabSyncRef = useRef(false);
  const switchingWorkspaceRef = useRef(false);
  const workspaceSwitchSeqRef = useRef(0);
  const loadAbortRef = useRef<AbortController | null>(null);
  const unmountedRef = useRef(false);
  const ownReplaceSearchesRef = useRef<Set<string>>(new Set());
  const lastCommittedSearchRef = useRef(searchParamsString);
  const serverPropsCommitCountRef = useRef(0);
  const navigationIntentSeqRef = useRef(0);
  const lastWindowHrefRef = useRef("");
  const actionCommitResolverRef = useRef<(() => void) | null>(null);

  const [workspaces, setWorkspaces] =
    useState<WorkspaceWithCounts[]>(initialWorkspaces);
  const [activeWorkspaceId, setActiveWorkspaceId] = useState(
    initialUrlWorkspace.workspaceId,
  );
  const [apiKeys, setApiKeys] = useState<ApiKeyDto[]>(
    hasPendingUrlWorkspaceMismatch ? [] : initialApiKeys,
  );
  const [webhooks, setWebhooks] = useState<WebhookDto[]>(
    hasPendingUrlWorkspaceMismatch ? [] : initialWebhooks,
  );
  const [deliveries, setDeliveries] = useState<WebhookDeliveryDto[]>(
    hasPendingUrlWorkspaceMismatch ? [] : initialDeliveries,
  );
  const [projects, setProjects] = useState<DeveloperProjectOptionDto[]>(
    hasPendingUrlWorkspaceMismatch ? [] : initialProjects,
  );
  const [newlyCreatedKey, setNewlyCreatedKey] =
    useState<NewlyCreatedKeyBanner | null>(null);
  const [activeTab, setActiveTab] = useState<DevelopersTabId>(urlTab);
  const [loadingWorkspaceData, setLoadingWorkspaceData] = useState(
    hasPendingUrlWorkspaceMismatch,
  );
  const [switchingWorkspace, setSwitchingWorkspace] = useState(false);
  const [globalError, setGlobalError] = useState<string | null>(null);

  const replaceDevelopersAddressBar = useCallback(
    (tab: DevelopersTabId, workspaceId: string) => {
      if (
        typeof window === "undefined" ||
        window.location.pathname !== "/dashboard/developers"
      ) {
        return;
      }
      const nextSearch = buildDevelopersSearchParams(tab, workspaceId);
      const nextUrl = `/dashboard/developers?${nextSearch}`;
      if (`${window.location.pathname}${window.location.search}` === nextUrl) {
        return;
      }
      ownReplaceSearchesRef.current.add(nextSearch);
      window.history.replaceState(null, "", nextUrl);
      lastWindowHrefRef.current = window.location.href;
    },
    [],
  );

  const loadWorkspaceDeveloperData = useCallback(async (workspaceId: string) => {
    loadAbortRef.current?.abort();
    const controller = new AbortController();
    loadAbortRef.current = controller;
    setLoadingWorkspaceData(true);
    setGlobalError(null);

    try {
      const encodedWs = encodeURIComponent(workspaceId);
      const [wsListRes, keysRes, webhooksRes, projectsRes] = await Promise.all([
        fetch("/api/workspaces", {
          signal: controller.signal,
          cache: "no-store",
        }),
        fetch(`/api/v1/keys?workspaceId=${encodedWs}`, {
          signal: controller.signal,
          cache: "no-store",
        }),
        fetch(
          `/api/v1/webhooks?workspaceId=${encodedWs}&includeDeliveries=true&deliveryLimit=50`,
          {
            signal: controller.signal,
            cache: "no-store",
          },
        ),
        fetch(`/api/projects?workspaceId=${encodedWs}`, {
          signal: controller.signal,
          cache: "no-store",
        }),
      ]);
      if (controller.signal.aborted) {
        return;
      }

      if (wsListRes.ok) {
        const wsData = (await wsListRes.json()) as {
          workspaces: WorkspaceWithCounts[];
        };
        if (controller.signal.aborted) {
          return;
        }
        workspacesRef.current = wsData.workspaces;
        setWorkspaces(wsData.workspaces);
      }

      if (keysRes.ok) {
        const keyData = (await keysRes.json()) as { keys: ApiKeyDto[] };
        if (controller.signal.aborted) {
          return;
        }
        setApiKeys(keyData.keys);
      } else {
        const err = await readApiError(
          keysRes,
          "Unable to load workspace API keys.",
        );
        if (controller.signal.aborted) {
          return;
        }
        setGlobalError(err.message);
      }

      if (webhooksRes.ok) {
        const whData = (await webhooksRes.json()) as {
          webhooks: WebhookDto[];
          deliveries?: WebhookDeliveryDto[];
        };
        if (controller.signal.aborted) {
          return;
        }
        setWebhooks(whData.webhooks);
        setDeliveries(whData.deliveries ?? []);
      } else {
        const err = await readApiError(
          webhooksRes,
          "Unable to load workspace webhooks.",
        );
        if (controller.signal.aborted) {
          return;
        }
        setGlobalError(err.message);
      }

      if (projectsRes.ok) {
        const projData = (await projectsRes.json()) as {
          projects: DeveloperProjectOptionDto[];
        };
        if (controller.signal.aborted) {
          return;
        }
        setProjects(
          projData.projects.map((p) => ({
            id: p.id,
            title: p.title,
            slug: p.slug,
            status: p.status,
            format: p.format,
            visibility: p.visibility,
            activeReleaseId: p.activeReleaseId,
          })),
        );
      }
    } catch (err) {
      if (
        !controller.signal.aborted &&
        (err as { name?: string })?.name !== "AbortError"
      ) {
        setGlobalError("Network error while refreshing Developer Portal data.");
      }
    } finally {
      if (loadAbortRef.current === controller) {
        loadAbortRef.current = null;
      }
      if (!controller.signal.aborted) {
        syncedDetailsWorkspaceIdRef.current = workspaceId;
        setLoadingWorkspaceData(false);
      }
    }
  }, []);

  const reconcileUnknownUrlWorkspace = useCallback(
    async (candidateWorkspaceId: string) => {
      loadAbortRef.current?.abort();
      const controller = new AbortController();
      loadAbortRef.current = controller;
      setLoadingWorkspaceData(true);
      setGlobalError(null);
      let matchedWorkspaceId: string | null = null;

      try {
        const wsListRes = await fetch("/api/workspaces", {
          signal: controller.signal,
          cache: "no-store",
        });
        if (controller.signal.aborted || !wsListRes.ok) {
          return;
        }

        const wsData = (await wsListRes.json()) as {
          workspaces: WorkspaceWithCounts[];
        };
        if (controller.signal.aborted) {
          return;
        }
        workspacesRef.current = wsData.workspaces;
        setWorkspaces(wsData.workspaces);

        const matched = wsData.workspaces.find(
          (ws) => ws.id === candidateWorkspaceId,
        );
        if (!matched) {
          attemptedUnknownUrlWsRef.current = candidateWorkspaceId;
          return;
        }

        matchedWorkspaceId = matched.id;
        attemptedUnknownUrlWsRef.current = null;
        activeWorkspaceIdRef.current = matched.id;
        setActiveWorkspaceId(matched.id);
        setNewlyCreatedKey(null);
        if (syncedDetailsWorkspaceIdRef.current !== matched.id) {
          setApiKeys([]);
          setWebhooks([]);
          setDeliveries([]);
          setProjects([]);
        }

        const encodedWs = encodeURIComponent(matched.id);
        const [keysRes, webhooksRes, projectsRes] = await Promise.all([
          fetch(`/api/v1/keys?workspaceId=${encodedWs}`, {
            signal: controller.signal,
            cache: "no-store",
          }),
          fetch(
            `/api/v1/webhooks?workspaceId=${encodedWs}&includeDeliveries=true&deliveryLimit=50`,
            { signal: controller.signal, cache: "no-store" },
          ),
          fetch(`/api/projects?workspaceId=${encodedWs}`, {
            signal: controller.signal,
            cache: "no-store",
          }),
        ]);
        if (controller.signal.aborted) {
          return;
        }

        if (keysRes.ok) {
          const keyData = (await keysRes.json()) as { keys: ApiKeyDto[] };
          if (!controller.signal.aborted) {
            setApiKeys(keyData.keys);
          }
        }
        if (webhooksRes.ok) {
          const whData = (await webhooksRes.json()) as {
            webhooks: WebhookDto[];
            deliveries?: WebhookDeliveryDto[];
          };
          if (!controller.signal.aborted) {
            setWebhooks(whData.webhooks);
            setDeliveries(whData.deliveries ?? []);
          }
        }
        if (projectsRes.ok) {
          const projData = (await projectsRes.json()) as {
            projects: DeveloperProjectOptionDto[];
          };
          if (!controller.signal.aborted) {
            setProjects(
              projData.projects.map((p) => ({
                id: p.id,
                title: p.title,
                slug: p.slug,
                status: p.status,
                format: p.format,
                visibility: p.visibility,
                activeReleaseId: p.activeReleaseId,
              })),
            );
          }
        }
      } catch (err) {
        if (
          !controller.signal.aborted &&
          (err as { name?: string })?.name !== "AbortError"
        ) {
          setGlobalError("Network error while refreshing Developer Portal data.");
        }
      } finally {
        if (loadAbortRef.current === controller) {
          loadAbortRef.current = null;
        }
        if (!controller.signal.aborted) {
          if (matchedWorkspaceId) {
            syncedDetailsWorkspaceIdRef.current = matchedWorkspaceId;
          }
          setLoadingWorkspaceData(false);
        }
      }
    },
    [],
  );

  // Effect 0: Keep workspacesRef synced on commit
  useEffect(() => {
    workspacesRef.current = workspaces;
  }, [workspaces]);

  // Effect 1: Mount/unmount, Strict Mode cleanup, and capture-phase SPA navigation intent guard
  useEffect(() => {
    unmountedRef.current = false;
    lastWindowHrefRef.current = window.location.href;

    const markNavigationIntent = () => {
      navigationIntentSeqRef.current += 1;
      pendingTabSyncRef.current = false;
      const resolve = actionCommitResolverRef.current;
      if (resolve) {
        actionCommitResolverRef.current = null;
        resolve();
      }
    };

    const handleDocumentClickCapture = (event: MouseEvent) => {
      lastWindowHrefRef.current = window.location.href;
      if (event.defaultPrevented) {
        return;
      }
      const rawTarget = event.target;
      const targetEl =
        rawTarget instanceof Element
          ? rawTarget
          : rawTarget instanceof Node
            ? rawTarget.parentElement
            : null;
      const anchor = targetEl?.closest("a[href]") ?? null;
      if (!anchor) {
        return;
      }
      if (
        isSameOriginNavigationClick(
          {
            hrefAttr: anchor.getAttribute("href"),
            targetAttr: anchor.getAttribute("target"),
            hasDownload: anchor.hasAttribute("download"),
            button: event.button,
            metaKey: event.metaKey,
            ctrlKey: event.ctrlKey,
            shiftKey: event.shiftKey,
            altKey: event.altKey,
          },
          window.location.href,
        )
      ) {
        markNavigationIntent();
      }
    };

    const handlePopState = (event: PopStateEvent) => {
      const prevHref = lastWindowHrefRef.current;
      const nextHref = window.location.href;
      lastWindowHrefRef.current = nextHref;
      if (
        !event.state ||
        (prevHref && isHashOnlyUrlChange(prevHref, nextHref))
      ) {
        return;
      }
      markNavigationIntent();
    };

    document.addEventListener("click", handleDocumentClickCapture, true);
    window.addEventListener("popstate", handlePopState, true);

    return () => {
      unmountedRef.current = true;
      document.removeEventListener("click", handleDocumentClickCapture, true);
      window.removeEventListener("popstate", handlePopState, true);
      actionCommitResolverRef.current?.();
      actionCommitResolverRef.current = null;
      loadAbortRef.current?.abort();
      loadAbortRef.current = null;
    };
  }, []);

  // Effect 1b: Track RSC Flight prop commits so replaceState waits for HistoryUpdater
  useEffect(() => {
    serverPropsCommitCountRef.current += 1;
    const resolve = actionCommitResolverRef.current;
    if (resolve) {
      actionCommitResolverRef.current = null;
      resolve();
    }
  }, [
    initialActiveWorkspaceId,
    initialWorkspaces,
    initialApiKeys,
    initialWebhooks,
    initialDeliveries,
    initialProjects,
  ]);

  // Effect 2: Reactive URL -> Tab sync (popstate / external nav / rapid ArrowRight safe)
  useEffect(() => {
    if (typeof window !== "undefined") {
      lastWindowHrefRef.current = window.location.href;
    }
    const prevSearch = lastCommittedSearchRef.current;
    const isOwnEcho = ownReplaceSearchesRef.current.has(searchParamsString);
    if (isOwnEcho) {
      ownReplaceSearchesRef.current.delete(searchParamsString);
    }

    if (actionInFlightRef.current) {
      if (isOwnEcho || searchParamsString === prevSearch) {
        lastCommittedSearchRef.current = searchParamsString;
        return;
      }
      workspaceSwitchSeqRef.current += 1;
      actionInFlightRef.current = false;
      switchingWorkspaceRef.current = false;
      setSwitchingWorkspace(false);
      pendingTabSyncRef.current = false;
    } else {
      ownReplaceSearchesRef.current.clear();
    }

    lastCommittedSearchRef.current = searchParamsString;

    if (
      typeof window !== "undefined" &&
      window.location.pathname === "/dashboard/developers"
    ) {
      const windowTab = normalizeDevelopersTab(
        new URLSearchParams(window.location.search).get("tab") ?? undefined,
      );
      if (windowTab !== urlTab) {
        return;
      }
    }

    if (urlTab !== activeTabRef.current) {
      activeTabRef.current = urlTab;
      setActiveTab(urlTab);
    }
  }, [searchParamsString, urlTab]);

  // Effect 3: Server prop initialActiveWorkspaceId sync (guards against stale SA flight props)
  useEffect(() => {
    if (initialActiveWorkspaceId === syncedInitialWorkspaceIdRef.current) {
      return;
    }
    syncedInitialWorkspaceIdRef.current = initialActiveWorkspaceId;
    if (actionInFlightRef.current || switchingWorkspaceRef.current) {
      return;
    }
    if (urlWsId && urlWsId !== initialActiveWorkspaceId) {
      return;
    }
    if (initialActiveWorkspaceId !== activeWorkspaceIdRef.current) {
      workspaceSwitchSeqRef.current += 1;
      actionInFlightRef.current = false;
      pendingTabSyncRef.current = false;
      switchingWorkspaceRef.current = false;
      setSwitchingWorkspace(false);
      loadAbortRef.current?.abort();
      loadAbortRef.current = null;
      setLoadingWorkspaceData(false);
      activeWorkspaceIdRef.current = initialActiveWorkspaceId;
      syncedDetailsWorkspaceIdRef.current = initialActiveWorkspaceId;
      workspacesRef.current = initialWorkspaces;
      setActiveWorkspaceId(initialActiveWorkspaceId);
      setWorkspaces(initialWorkspaces);
      setApiKeys(initialApiKeys);
      setWebhooks(initialWebhooks);
      setDeliveries(initialDeliveries);
      setProjects(initialProjects);
      setNewlyCreatedKey(null);
    }
  }, [
    initialActiveWorkspaceId,
    initialWorkspaces,
    initialApiKeys,
    initialWebhooks,
    initialDeliveries,
    initialProjects,
    urlWsId,
  ]);

  // Effect 4: Reactive URL -> Workspace sync (Browser Back / popstate / unknown URL probe)
  useEffect(() => {
    if (actionInFlightRef.current || switchingWorkspaceRef.current) {
      return;
    }
    if (!urlWsId) {
      attemptedUnknownUrlWsRef.current = null;
      return;
    }
    if (
      typeof window !== "undefined" &&
      window.location.pathname === "/dashboard/developers"
    ) {
      const windowWsId =
        new URLSearchParams(window.location.search).get("workspace")?.trim() ||
        null;
      if (windowWsId !== urlWsId) {
        return;
      }
    }

    const resolved = resolveSettingsWorkspaceFromUrl(
      urlWsId,
      workspacesRef.current,
      activeWorkspaceIdRef.current,
    );

    if (resolved.status === "known") {
      attemptedUnknownUrlWsRef.current = null;
      if (
        resolved.workspaceId !== activeWorkspaceIdRef.current ||
        syncedDetailsWorkspaceIdRef.current !== resolved.workspaceId
      ) {
        activeWorkspaceIdRef.current = resolved.workspaceId;
        setActiveWorkspaceId(resolved.workspaceId);
        setNewlyCreatedKey(null);
        if (syncedDetailsWorkspaceIdRef.current !== resolved.workspaceId) {
          setApiKeys([]);
          setWebhooks([]);
          setDeliveries([]);
          setProjects([]);
          setLoadingWorkspaceData(true);
        }
        void loadWorkspaceDeveloperData(resolved.workspaceId);
      }
      return;
    }

    if (
      resolved.status === "unknown" &&
      resolved.requestedWorkspaceId &&
      attemptedUnknownUrlWsRef.current !== resolved.requestedWorkspaceId
    ) {
      void reconcileUnknownUrlWorkspace(resolved.requestedWorkspaceId);
    }
  }, [urlWsId, loadWorkspaceDeveloperData, reconcileUnknownUrlWorkspace]);

  const activeWorkspace =
    workspaces.find((ws) => ws.id === activeWorkspaceId) ?? workspaces[0];

  async function handleSwitchWorkspace(
    nextWorkspaceId: string,
  ): Promise<boolean> {
    if (
      nextWorkspaceId === activeWorkspaceIdRef.current ||
      switchingWorkspace ||
      switchingWorkspaceRef.current
    ) {
      return false;
    }

    const switchSeq = ++workspaceSwitchSeqRef.current;
    actionInFlightRef.current = true;
    pendingTabSyncRef.current = false;
    switchingWorkspaceRef.current = true;
    loadAbortRef.current?.abort();
    loadAbortRef.current = null;
    setLoadingWorkspaceData(false);
    setSwitchingWorkspace(true);
    setGlobalError(null);

    const commitsBeforeAction = serverPropsCommitCountRef.current;
    const navIntentBeforeAction = navigationIntentSeqRef.current;

    const flushPendingTabAfterFailedAction = async () => {
      await new Promise<void>((resolve) => {
        setTimeout(resolve, 0);
      });
      if (
        switchSeq !== workspaceSwitchSeqRef.current ||
        unmountedRef.current ||
        navigationIntentSeqRef.current !== navIntentBeforeAction
      ) {
        pendingTabSyncRef.current = false;
        return;
      }
      actionInFlightRef.current = false;
      if (pendingTabSyncRef.current) {
        pendingTabSyncRef.current = false;
        replaceDevelopersAddressBar(
          activeTabRef.current,
          activeWorkspaceIdRef.current,
        );
      }
    };

    try {
      const result = await setActiveWorkspaceAction(nextWorkspaceId);
      if (
        switchSeq !== workspaceSwitchSeqRef.current ||
        unmountedRef.current ||
        navigationIntentSeqRef.current !== navIntentBeforeAction
      ) {
        pendingTabSyncRef.current = false;
        return false;
      }

      if (!result.ok) {
        setGlobalError(result.error);
        await flushPendingTabAfterFailedAction();
        return false;
      }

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
          const fallbackTimer = setTimeout(done, 350);
          actionCommitResolverRef.current = done;
        });
      }
      if (
        switchSeq !== workspaceSwitchSeqRef.current ||
        unmountedRef.current ||
        navigationIntentSeqRef.current !== navIntentBeforeAction ||
        serverPropsCommitCountRef.current === commitsBeforeAction
      ) {
        pendingTabSyncRef.current = false;
        return false;
      }

      await new Promise<void>((resolve) => {
        setTimeout(resolve, 0);
      });
      if (
        switchSeq !== workspaceSwitchSeqRef.current ||
        unmountedRef.current ||
        navigationIntentSeqRef.current !== navIntentBeforeAction ||
        serverPropsCommitCountRef.current === commitsBeforeAction
      ) {
        pendingTabSyncRef.current = false;
        return false;
      }

      activeWorkspaceIdRef.current = nextWorkspaceId;
      setActiveWorkspaceId(nextWorkspaceId);
      setNewlyCreatedKey(null);
      if (syncedDetailsWorkspaceIdRef.current !== nextWorkspaceId) {
        setApiKeys([]);
        setWebhooks([]);
        setDeliveries([]);
        setProjects([]);
        setLoadingWorkspaceData(true);
      }

      actionInFlightRef.current = false;
      pendingTabSyncRef.current = false;
      replaceDevelopersAddressBar(activeTabRef.current, nextWorkspaceId);

      await loadWorkspaceDeveloperData(nextWorkspaceId);
      return (
        switchSeq === workspaceSwitchSeqRef.current &&
        !unmountedRef.current &&
        navigationIntentSeqRef.current === navIntentBeforeAction
      );
    } catch {
      if (
        switchSeq !== workspaceSwitchSeqRef.current ||
        unmountedRef.current ||
        navigationIntentSeqRef.current !== navIntentBeforeAction
      ) {
        pendingTabSyncRef.current = false;
        return false;
      }
      setGlobalError("Network error while switching workspaces.");
      await flushPendingTabAfterFailedAction();
      return false;
    } finally {
      if (switchSeq === workspaceSwitchSeqRef.current) {
        actionInFlightRef.current = false;
        switchingWorkspaceRef.current = false;
        if (!unmountedRef.current) {
          setSwitchingWorkspace(false);
        }
      }
    }
  }

  function handleSelectTab(nextTab: DevelopersTabId) {
    if (nextTab === activeTabRef.current) {
      return;
    }
    activeTabRef.current = nextTab;
    setActiveTab(nextTab);
    if (actionInFlightRef.current) {
      pendingTabSyncRef.current = true;
    } else {
      pendingTabSyncRef.current = false;
      replaceDevelopersAddressBar(nextTab, activeWorkspaceIdRef.current);
    }
  }

  function handleTabKeyDown(
    event: KeyboardEvent<HTMLButtonElement>,
    idx: number,
  ) {
    let nextIdx: number | null = null;
    if (event.key === "ArrowRight") {
      nextIdx = (idx + 1) % PORTAL_TABS.length;
    } else if (event.key === "ArrowLeft") {
      nextIdx = (idx - 1 + PORTAL_TABS.length) % PORTAL_TABS.length;
    } else if (event.key === "Home") {
      nextIdx = 0;
    } else if (event.key === "End") {
      nextIdx = PORTAL_TABS.length - 1;
    }

    if (nextIdx !== null) {
      event.preventDefault();
      const target = PORTAL_TABS[nextIdx];
      if (target) {
        handleSelectTab(target.id);
        tabRefs.current[nextIdx]?.focus();
      }
    }
  }

  const handleRefreshDeliveries = useCallback(async () => {
    const wsId = activeWorkspaceIdRef.current;
    try {
      const res = await fetch(
        `/api/v1/webhooks?workspaceId=${encodeURIComponent(wsId)}&includeDeliveries=true&deliveryLimit=50`,
        { cache: "no-store" },
      );
      if (!res.ok || unmountedRef.current || wsId !== activeWorkspaceIdRef.current) {
        return;
      }
      const data = (await res.json()) as {
        webhooks: WebhookDto[];
        deliveries?: WebhookDeliveryDto[];
      };
      if (!unmountedRef.current && wsId === activeWorkspaceIdRef.current) {
        setWebhooks(data.webhooks);
        setDeliveries(data.deliveries ?? []);
      }
    } catch {
      // Keep existing logs intact on transient network failure
    }
  }, []);

  const handleRefreshProjects = useCallback(async () => {
    const wsId = activeWorkspaceIdRef.current;
    try {
      const res = await fetch(
        `/api/projects?workspaceId=${encodeURIComponent(wsId)}`,
        { cache: "no-store" },
      );
      if (!res.ok || unmountedRef.current || wsId !== activeWorkspaceIdRef.current) {
        return;
      }
      const data = (await res.json()) as {
        projects: DeveloperProjectOptionDto[];
      };
      if (!unmountedRef.current && wsId === activeWorkspaceIdRef.current) {
        setProjects(
          data.projects.map((p) => ({
            id: p.id,
            title: p.title,
            slug: p.slug,
            status: p.status,
            format: p.format,
            visibility: p.visibility,
            activeReleaseId: p.activeReleaseId,
          })),
        );
      }
    } catch {
      // Non-fatal
    }
  }, []);

  if (!activeWorkspace) {
    return null;
  }

  const canManageKeys = canManageWorkspaceApiKeys(activeWorkspace.role);
  const canManageWebhooks = canManageWorkspaceWebhooks(activeWorkspace.role);
  const canRunWriteTools = canRunMcpWriteTools(activeWorkspace.role);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Link
          href={`/dashboard?workspace=${encodeURIComponent(activeWorkspace.id)}`}
          className="inline-flex min-h-10 items-center gap-1.5 text-sm font-medium text-aizome underline-offset-4 hover:text-aizome-hover hover:underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-aizome"
        >
          <ArrowLeft className="h-4 w-4 shrink-0" aria-hidden="true" />
          <span>Back to Creator Dashboard</span>
        </Link>

        <Link
          href={`/settings?workspace=${encodeURIComponent(activeWorkspace.id)}`}
          className={buttonClasses({ variant: "secondary", size: "sm" })}
        >
          <Settings className="h-4 w-4 shrink-0" aria-hidden="true" />
          <span>Workspace Settings</span>
        </Link>
      </div>

      <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2.5">
            <h1 className="font-display text-2xl font-bold tracking-[-0.02em] text-ink-primary sm:text-3xl">
              Developer Portal
            </h1>
            <Badge tone="aizome">{activeWorkspace.planLimits.name} plan</Badge>
            <Badge tone="neutral">{ROLE_LABELS[activeWorkspace.role]}</Badge>
          </div>
          <p className="mt-2 max-w-[65ch] break-words [overflow-wrap:anywhere] text-sm text-ink-secondary">
            Manage scoped REST API v1 keys, HMAC-SHA256 webhooks, and HTTP MCP
            agent tooling for {activeWorkspace.name} (@{initialUser.handle}).
          </p>
        </div>

        {workspaces.length > 1 ? (
          <div className="min-w-0 shrink-0">
            <label htmlFor="developers-workspace-select" className="sr-only">
              Active workspace
            </label>
            <select
              id="developers-workspace-select"
              value={activeWorkspace.id}
              disabled={switchingWorkspace}
              onChange={(event) =>
                void handleSwitchWorkspace(event.target.value)
              }
              className="min-h-11 max-w-[16rem] rounded-md border border-line-strong bg-paper-elevated px-3 py-2 text-sm font-medium text-ink-primary focus:border-aizome focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-aizome disabled:cursor-not-allowed disabled:opacity-60"
            >
              {workspaces.map((ws) => (
                <option key={ws.id} value={ws.id}>
                  {ws.name} ({ROLE_LABELS[ws.role]})
                </option>
              ))}
            </select>
          </div>
        ) : null}
      </div>

      {/* Top-level role capability banner directly on bg-paper-ground */}
      <div className="rounded-lg border border-aizome/30 bg-aizome-soft px-4 py-3 text-sm font-medium text-aizome">
        {getRoleCapabilitySummary(activeWorkspace.role)}
      </div>

      {globalError ? (
        <div
          role="alert"
          className="rounded-lg border border-status-danger bg-status-danger-soft px-4 py-3 text-sm font-medium text-status-danger"
        >
          {globalError}
        </div>
      ) : null}

      {/* Horizontal WAI-ARIA Tabs directly on bg-paper-ground (ZERO nested cards) */}
      <div
        role="tablist"
        aria-label="Developer Portal sections"
        className="flex flex-wrap gap-1 border-b border-line-hairline"
      >
        {PORTAL_TABS.map((tab, idx) => {
          const selected = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              ref={(el) => {
                tabRefs.current[idx] = el;
              }}
              id={`developers-tab-${tab.id}`}
              role="tab"
              type="button"
              aria-selected={selected}
              aria-controls={`developers-panel-${tab.id}`}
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

      <div
        id={`developers-panel-${activeTab}`}
        role="tabpanel"
        aria-labelledby={`developers-tab-${activeTab}`}
      >
        {activeTab === "keys" ? (
          <ApiKeysPanel
            workspaceId={activeWorkspace.id}
            workspaceName={activeWorkspace.name}
            canManageKeys={canManageKeys}
            keys={apiKeys}
            loading={loadingWorkspaceData}
            switchingWorkspace={switchingWorkspace}
            newlyCreatedKey={newlyCreatedKey}
            onKeyCreated={(created, rawKey) => {
              if (created.workspaceId !== activeWorkspaceIdRef.current) {
                return;
              }
              setApiKeys((prev) => [created, ...prev]);
              setNewlyCreatedKey({
                id: created.id,
                name: created.name,
                rawKey,
                scopes: created.scopes,
              });
            }}
            onDismissCreatedKey={() => setNewlyCreatedKey(null)}
            onKeyRevoked={(updatedKey) => {
              if (updatedKey.workspaceId !== activeWorkspaceIdRef.current) {
                return;
              }
              setApiKeys((prev) =>
                prev.map((item) =>
                  item.id === updatedKey.id ? updatedKey : item,
                ),
              );
              setNewlyCreatedKey((prev) =>
                prev && prev.id === updatedKey.id ? null : prev,
              );
            }}
          />
        ) : null}

        {activeTab === "webhooks" ? (
          <WebhooksPanel
            workspaceId={activeWorkspace.id}
            workspaceName={activeWorkspace.name}
            canManageWebhooks={canManageWebhooks}
            webhooks={webhooks}
            deliveries={deliveries}
            loading={loadingWorkspaceData}
            switchingWorkspace={switchingWorkspace}
            onWebhookCreated={(created) => {
              if (created.workspaceId !== activeWorkspaceIdRef.current) {
                return;
              }
              setWebhooks((prev) => [created, ...prev]);
            }}
            onWebhookUpdated={(updated) => {
              if (updated.workspaceId !== activeWorkspaceIdRef.current) {
                return;
              }
              setWebhooks((prev) =>
                prev.map((item) => (item.id === updated.id ? updated : item)),
              );
            }}
            onWebhookDeleted={(deletedId, targetWorkspaceId) => {
              if (targetWorkspaceId !== activeWorkspaceIdRef.current) {
                return;
              }
              setWebhooks((prev) =>
                prev.filter((item) => item.id !== deletedId),
              );
              setDeliveries((prev) =>
                prev.filter((entry) => entry.webhookId !== deletedId),
              );
            }}
            onDeliveryRecorded={(delivery) => {
              setDeliveries((prev) => [delivery, ...prev].slice(0, 100));
            }}
            onRefreshDeliveries={handleRefreshDeliveries}
          />
        ) : null}

        {activeTab === "mcp" ? (
          <McpOpenApiPanel
            workspaceId={activeWorkspace.id}
            workspaceName={activeWorkspace.name}
            appUrl={appUrl}
            canRunWriteTools={canRunWriteTools}
            projects={projects}
            switchingWorkspace={switchingWorkspace}
            onRefreshProjects={handleRefreshProjects}
          />
        ) : null}
      </div>
    </div>
  );
}
