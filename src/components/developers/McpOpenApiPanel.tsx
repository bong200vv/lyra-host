"use client";

import { useEffect, useRef, useState } from "react";
import { Check, Copy, ExternalLink, Play } from "lucide-react";
import { DASHBOARD_CONTROL_CLASSES } from "@/components/dashboard/types";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { PROJECT_FORMATS, type ProjectFormat } from "@/lib/types";
import {
  buildMcpJsonRpcPayload,
  type DeveloperProjectOptionDto,
  type McpPlaygroundPresetId,
} from "./types";

export interface McpOpenApiPanelProps {
  workspaceId: string;
  workspaceName: string;
  appUrl: string;
  canRunWriteTools: boolean;
  projects: DeveloperProjectOptionDto[];
  switchingWorkspace: boolean;
  onRefreshProjects: () => Promise<void>;
}

const PRESET_OPTIONS: ReadonlyArray<{
  id: McpPlaygroundPresetId;
  label: string;
  needsProject: boolean;
  isWrite: boolean;
}> = [
  { id: "initialize", label: "initialize (handshake)", needsProject: false, isWrite: false },
  { id: "tools/list", label: "tools/list (discover tools)", needsProject: false, isWrite: false },
  { id: "list_projects", label: "tools/call: list_projects", needsProject: false, isWrite: false },
  { id: "create_project", label: "tools/call: create_project", needsProject: false, isWrite: true },
  { id: "publish_project", label: "tools/call: publish_project", needsProject: true, isWrite: true },
  { id: "get_project_analytics", label: "tools/call: get_project_analytics", needsProject: true, isWrite: false },
];

export function McpOpenApiPanel({
  workspaceId,
  workspaceName,
  appUrl,
  canRunWriteTools,
  projects,
  switchingWorkspace,
  onRefreshProjects,
}: McpOpenApiPanelProps) {
  const activeWorkspaceIdRef = useRef(workspaceId);
  const unmountedRef = useRef(false);

  const [requestId, setRequestId] = useState(1);
  const [preset, setPreset] = useState<McpPlaygroundPresetId>("tools/list");
  const [selectedProjectId, setSelectedProjectId] = useState<string>(
    projects[0]?.id ?? "",
  );
  const [createTitle, setCreateTitle] = useState("Sakura Signal Storyboard");
  const [createFormat, setCreateFormat] =
    useState<ProjectFormat>("visual_novel");
  const [commitMessage, setCommitMessage] = useState("Published via MCP Playground");
  const [analyticsDays, setAnalyticsDays] = useState("30");
  const [bearerOverride, setBearerOverride] = useState("");

  const [running, setRunning] = useState(false);
  const [responseStatus, setResponseStatus] = useState<number | null>(null);
  const [responseJsonRpcError, setResponseJsonRpcError] = useState(false);
  const [responseJson, setResponseJson] = useState<string | null>(null);
  const [runError, setRunError] = useState<string | null>(null);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  useEffect(() => {
    unmountedRef.current = false;
    return () => {
      unmountedRef.current = true;
    };
  }, []);

  // Wipe ephemeral playground state and bearer override whenever workspace changes
  useEffect(() => {
    activeWorkspaceIdRef.current = workspaceId;
    setResponseStatus(null);
    setResponseJsonRpcError(false);
    setResponseJson(null);
    setRunError(null);
    setBearerOverride("");
  }, [workspaceId]);

  useEffect(() => {
    if (
      projects.length > 0 &&
      !projects.some((project) => project.id === selectedProjectId)
    ) {
      setSelectedProjectId(projects[0]?.id ?? "");
    }
    if (projects.length === 0) {
      setSelectedProjectId("");
    }
  }, [projects, selectedProjectId]);

  const parsedDays = Number.parseInt(analyticsDays, 10);
  const sessionWorkspaceId = bearerOverride.trim() ? undefined : workspaceId;
  const previewPayload = buildMcpJsonRpcPayload({
    preset,
    requestId,
    workspaceId: sessionWorkspaceId,
    projectId: selectedProjectId,
    createTitle,
    createFormat,
    commitMessage,
    analyticsDays: Number.isFinite(parsedDays) ? parsedDays : 30,
  });
  const previewJson = JSON.stringify(previewPayload, null, 2);

  const curlOpenApiSnippet = `curl -X GET "${appUrl}/api/v1/projects" \\
  -H "Authorization: Bearer lyra_live_your_api_key"`;

  const mcpClientConfigSnippet = JSON.stringify(
    {
      mcpServers: {
        "lyra-host": {
          url: `${appUrl}/mcp`,
          headers: {
            Authorization: "Bearer lyra_live_your_api_key",
          },
        },
      },
    },
    null,
    2,
  );

  const skillCurlSnippet = `curl -fsSL "${appUrl}/skill/SKILL.md" -o SKILL.md`;

  async function handleCopySnippet(key: string, value: string) {
    try {
      await navigator.clipboard.writeText(value);
      if (!unmountedRef.current) {
        setCopiedKey(key);
        setTimeout(() => {
          if (!unmountedRef.current) {
            setCopiedKey((prev) => (prev === key ? null : prev));
          }
        }, 2200);
      }
    } catch {
      if (!unmountedRef.current) {
        setRunError("Clipboard access failed. Select and copy the snippet manually.");
      }
    }
  }

  async function handleExecuteMcp() {
    if (running || switchingWorkspace) {
      return;
    }

    const activePresetMeta = PRESET_OPTIONS.find((item) => item.id === preset);
    if (activePresetMeta?.needsProject && !selectedProjectId) {
      setRunError(
        "Select a workspace project first, or run create_project to scaffold one.",
      );
      return;
    }

    const targetWorkspaceId = workspaceId;
    const reqId = requestId;
    const trimmedBearer = bearerOverride.trim();

    const payload = buildMcpJsonRpcPayload({
      preset,
      requestId: reqId,
      workspaceId: trimmedBearer ? undefined : targetWorkspaceId,
      projectId: selectedProjectId,
      createTitle,
      createFormat,
      commitMessage,
      analyticsDays: Number.isFinite(parsedDays) ? parsedDays : 30,
    });

    const headers: Record<string, string> = {
      "Content-Type": "application/json",
    };
    if (trimmedBearer) {
      headers.Authorization = trimmedBearer.startsWith("Bearer ")
        ? trimmedBearer
        : `Bearer ${trimmedBearer}`;
    }

    setRunning(true);
    setRunError(null);

    try {
      const res = await fetch("/api/mcp", {
        method: "POST",
        headers,
        body: JSON.stringify(payload),
      });
      if (unmountedRef.current) {
        return;
      }

      const rawText = await res.text();
      if (
        unmountedRef.current ||
        targetWorkspaceId !== activeWorkspaceIdRef.current
      ) {
        return;
      }

      let pretty = rawText;
      let parsedBody: Record<string, unknown> | null = null;
      try {
        const parsed = JSON.parse(rawText) as Record<string, unknown>;
        parsedBody = parsed;
        pretty = JSON.stringify(parsed, null, 2);
      } catch {
        // Preserve raw response if non-JSON
      }

      const hasJsonRpcError = Boolean(
        parsedBody &&
          (parsedBody.error !== undefined ||
            (typeof parsedBody.result === "object" &&
              parsedBody.result !== null &&
              (parsedBody.result as { isError?: unknown }).isError === true)),
      );

      setResponseStatus(res.status);
      setResponseJsonRpcError(hasJsonRpcError);
      setResponseJson(pretty);

      if (
        res.ok &&
        parsedBody &&
        !hasJsonRpcError &&
        (preset === "create_project" || preset === "publish_project")
      ) {
        await onRefreshProjects();
      }
    } catch {
      if (
        !unmountedRef.current &&
        targetWorkspaceId === activeWorkspaceIdRef.current
      ) {
        setRunError("Network error while calling /api/mcp.");
      }
    } finally {
      if (!unmountedRef.current) {
        setRequestId((prev) => prev + 1);
        setRunning(false);
      }
    }
  }

  return (
    <div className="space-y-6">
      {/* Sheet 1: Interactive HTTP MCP JSON-RPC Playground */}
      <section className="rounded-lg border border-line-hairline bg-paper-elevated p-5 sm:p-6">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="font-display text-lg font-bold text-ink-primary">
            HTTP MCP JSON-RPC playground
          </h2>
          <Badge tone="aizome">POST /mcp · JSON-RPC 2.0</Badge>
        </div>
        <p className="mt-2 max-w-[65ch] text-sm text-ink-secondary">
          Test live JSON-RPC requests against{" "}
          <code className="bg-paper-subtle px-1.5 py-0.5 font-mono text-xs text-aizome">
            /api/mcp
          </code>{" "}
          for {workspaceName}. Leave the optional Bearer token empty to use your
          active signed-in session cookie, or paste a scoped{" "}
          <code className="bg-paper-subtle px-1.5 py-0.5 font-mono text-xs text-aizome">
            lyra_live_
          </code>{" "}
          API key to test token authentication.
        </p>

        {runError ? (
          <div
            role="alert"
            className="mt-4 border-y border-status-danger/40 py-3 text-sm font-medium text-status-danger"
          >
            {runError}
          </div>
        ) : null}

        <div className="mt-5 grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div className="min-w-0 space-y-1.5">
            <label
              htmlFor="mcp-preset-select"
              className="block text-sm font-semibold text-ink-primary"
            >
              JSON-RPC method or tool
            </label>
            <select
              id="mcp-preset-select"
              value={preset}
              disabled={running || switchingWorkspace}
              onChange={(event) =>
                setPreset(event.target.value as McpPlaygroundPresetId)
              }
              className={`${DASHBOARD_CONTROL_CLASSES} w-full`}
            >
              {PRESET_OPTIONS.map((option) => (
                <option key={option.id} value={option.id}>
                  {option.label}
                </option>
              ))}
            </select>
          </div>

          <div className="min-w-0">
            <Input
              label="Optional Bearer API key"
              type="password"
              autoComplete="off"
              disabled={running || switchingWorkspace}
              value={bearerOverride}
              onChange={(event) => setBearerOverride(event.target.value)}
              placeholder="lyra_live_... (optional)"
              helperText="Cleared automatically when you switch workspaces."
            />
          </div>
        </div>

        {preset === "create_project" ? (
          <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2">
            <Input
              label="New showcase title"
              value={createTitle}
              disabled={running || switchingWorkspace}
              onChange={(event) => setCreateTitle(event.target.value)}
              placeholder="Sakura Signal Storyboard"
            />
            <div className="min-w-0 space-y-1.5">
              <label
                htmlFor="mcp-create-format"
                className="block text-sm font-semibold text-ink-primary"
              >
                Project format
              </label>
              <select
                id="mcp-create-format"
                value={createFormat}
                disabled={running || switchingWorkspace}
                onChange={(event) =>
                  setCreateFormat(event.target.value as ProjectFormat)
                }
                className={`${DASHBOARD_CONTROL_CLASSES} w-full`}
              >
                {PROJECT_FORMATS.map((fmt) => (
                  <option key={fmt} value={fmt}>
                    {fmt}
                  </option>
                ))}
              </select>
            </div>
          </div>
        ) : null}

        {preset === "publish_project" || preset === "get_project_analytics" ? (
          <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div className="min-w-0 space-y-1.5">
              <label
                htmlFor="mcp-project-select"
                className="block text-sm font-semibold text-ink-primary"
              >
                Target project
              </label>
              <select
                id="mcp-project-select"
                value={selectedProjectId}
                disabled={
                  running || switchingWorkspace || projects.length === 0
                }
                onChange={(event) => setSelectedProjectId(event.target.value)}
                className={`${DASHBOARD_CONTROL_CLASSES} w-full`}
              >
                {projects.length === 0 ? (
                  <option value="">No projects in this workspace</option>
                ) : (
                  projects.map((project) => (
                    <option key={project.id} value={project.id}>
                      {project.title} (/s/{project.slug})
                    </option>
                  ))
                )}
              </select>
            </div>

            {preset === "publish_project" ? (
              <Input
                label="Release commit message"
                value={commitMessage}
                disabled={running || switchingWorkspace}
                onChange={(event) => setCommitMessage(event.target.value)}
                placeholder="Published via MCP Playground"
              />
            ) : (
              <Input
                label="Window (days, 1 to 365)"
                type="number"
                min={1}
                max={365}
                value={analyticsDays}
                disabled={running || switchingWorkspace}
                onChange={(event) => setAnalyticsDays(event.target.value)}
              />
            )}
          </div>
        ) : null}

        <div className="mt-5 grid grid-cols-1 gap-4 lg:grid-cols-2">
          <div className="min-w-0 space-y-2">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-semibold text-ink-secondary">
                Request payload
              </span>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={() => void handleCopySnippet("mcp-req", previewJson)}
              >
                {copiedKey === "mcp-req" ? (
                  <Check className="h-4 w-4 shrink-0" aria-hidden="true" />
                ) : (
                  <Copy className="h-4 w-4 shrink-0" aria-hidden="true" />
                )}
                <span>{copiedKey === "mcp-req" ? "Copied" : "Copy JSON"}</span>
              </Button>
            </div>
            <pre className="max-h-72 max-w-full overflow-auto bg-stage-ground p-4 font-mono text-xs leading-relaxed text-stage-ink">
              <code>{previewJson}</code>
            </pre>
          </div>

          <div className="min-w-0 space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-semibold text-ink-secondary">
                Live response
              </span>
              {responseStatus !== null ? (
                <Badge
                  tone={
                    responseStatus >= 200 &&
                    responseStatus < 300 &&
                    !responseJsonRpcError
                      ? "success"
                      : "danger"
                  }
                >
                  {responseStatus >= 200 &&
                  responseStatus < 300 &&
                  responseJsonRpcError
                    ? `HTTP ${responseStatus} · JSON-RPC error`
                    : `HTTP ${responseStatus}`}
                </Badge>
              ) : null}
            </div>
            <pre className="max-h-72 max-w-full overflow-auto bg-stage-ground p-4 font-mono text-xs leading-relaxed text-stage-ink">
              <code>
                {responseJson ??
                  "Click Send JSON-RPC request to inspect the live response from /api/mcp."}
              </code>
            </pre>
          </div>
        </div>

        <div className="mt-5 flex flex-wrap items-center gap-3">
          <Button
            type="button"
            variant="primary"
            size="md"
            loading={running}
            disabled={switchingWorkspace}
            onClick={() => void handleExecuteMcp()}
          >
            <Play className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>Send JSON-RPC request</span>
          </Button>
          {!canRunWriteTools && !bearerOverride.trim() ? (
            <span className="text-xs font-medium text-ink-secondary">
              Viewer sessions can execute handshake, tools/list, list_projects,
              and get_project_analytics. Write tools require Editor role or a
              scoped Bearer key.
            </span>
          ) : null}
        </div>
      </section>

      {/* Sheet 2: OpenAPI 3.1 & Agent Skill Discovery */}
      <section className="rounded-lg border border-line-hairline bg-paper-elevated p-5 sm:p-6">
        <h2 className="font-display text-lg font-bold text-ink-primary">
          OpenAPI 3.1 schema and installable Agent Skill
        </h2>
        <p className="mt-2 max-w-[65ch] text-sm text-ink-secondary">
          Connect code generators, CI pipelines, and autonomous coding agents
          using the versioned OpenAPI 3.1 specification and portable skill
          manifest.
        </p>

        <div className="mt-5 divide-y divide-line-hairline border-y border-line-hairline">
          <div className="space-y-3 py-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="min-w-0">
                <h3 className="font-display text-base font-semibold text-ink-primary">
                  OpenAPI 3.1 specification
                </h3>
                <p className="mt-0.5 break-all font-mono text-xs text-aizome">
                  {appUrl}/api/v1/openapi.json
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <a
                  href="/api/v1/openapi.json"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex min-h-10 items-center gap-1.5 rounded-md border border-line-strong bg-paper-elevated px-3 text-sm font-semibold text-ink-primary transition-colors duration-150 ease-editorial hover:bg-paper-subtle focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-aizome"
                >
                  <span>Open openapi.json</span>
                  <ExternalLink className="h-4 w-4 shrink-0" aria-hidden="true" />
                </a>
                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  onClick={() =>
                    void handleCopySnippet("curl-v1", curlOpenApiSnippet)
                  }
                >
                  {copiedKey === "curl-v1" ? (
                    <Check className="h-4 w-4 shrink-0" aria-hidden="true" />
                  ) : (
                    <Copy className="h-4 w-4 shrink-0" aria-hidden="true" />
                  )}
                  <span>
                    {copiedKey === "curl-v1" ? "Copied" : "Copy curl"}
                  </span>
                </Button>
              </div>
            </div>
            <pre className="max-w-full overflow-x-auto bg-stage-ground p-4 font-mono text-xs leading-relaxed text-stage-ink">
              <code>{curlOpenApiSnippet}</code>
            </pre>
          </div>

          <div className="space-y-3 py-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="min-w-0">
                <h3 className="font-display text-base font-semibold text-ink-primary">
                  Installable Lyra Agent Skill
                </h3>
                <p className="mt-0.5 break-all font-mono text-xs text-aizome">
                  {appUrl}/skill/SKILL.md
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <a
                  href="/skill/SKILL.md"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex min-h-10 items-center gap-1.5 rounded-md border border-line-strong bg-paper-elevated px-3 text-sm font-semibold text-ink-primary transition-colors duration-150 ease-editorial hover:bg-paper-subtle focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-aizome"
                >
                  <span>Open SKILL.md</span>
                  <ExternalLink className="h-4 w-4 shrink-0" aria-hidden="true" />
                </a>
                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  onClick={() =>
                    void handleCopySnippet("skill-dl", skillCurlSnippet)
                  }
                >
                  {copiedKey === "skill-dl" ? (
                    <Check className="h-4 w-4 shrink-0" aria-hidden="true" />
                  ) : (
                    <Copy className="h-4 w-4 shrink-0" aria-hidden="true" />
                  )}
                  <span>
                    {copiedKey === "skill-dl" ? "Copied" : "Copy install cmd"}
                  </span>
                </Button>
              </div>
            </div>
            <pre className="max-w-full overflow-x-auto bg-stage-ground p-4 font-mono text-xs leading-relaxed text-stage-ink">
              <code>{skillCurlSnippet}</code>
            </pre>
          </div>

          <div className="space-y-3 py-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="min-w-0">
                <h3 className="font-display text-base font-semibold text-ink-primary">
                  MCP client configuration
                </h3>
                <p className="mt-0.5 break-all font-mono text-xs text-ink-secondary">
                  Endpoint: {appUrl}/mcp
                </p>
              </div>
              <Button
                type="button"
                variant="secondary"
                size="sm"
                onClick={() =>
                  void handleCopySnippet("mcp-cfg", mcpClientConfigSnippet)
                }
              >
                {copiedKey === "mcp-cfg" ? (
                  <Check className="h-4 w-4 shrink-0" aria-hidden="true" />
                ) : (
                  <Copy className="h-4 w-4 shrink-0" aria-hidden="true" />
                )}
                <span>
                  {copiedKey === "mcp-cfg" ? "Copied" : "Copy MCP JSON"}
                </span>
              </Button>
            </div>
            <pre className="max-w-full overflow-x-auto bg-stage-ground p-4 font-mono text-xs leading-relaxed text-stage-ink">
              <code>{mcpClientConfigSnippet}</code>
            </pre>
          </div>
        </div>
      </section>
    </div>
  );
}
