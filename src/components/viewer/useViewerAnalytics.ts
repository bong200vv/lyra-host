"use client";

import { useCallback, useEffect, useRef } from "react";
import type { AnalyticsEventType } from "@/lib/types";

export interface UseViewerAnalyticsOptions {
  projectId: string;
  slug: string;
  releaseId: string;
  mode: "viewer" | "embed";
  initialSceneId: string | null;
}

function sendAnalyticsPayload(payload: {
  projectId: string;
  slug: string;
  eventType: AnalyticsEventType;
  sceneId: string | null;
  referrer?: string;
  utmSource?: string;
}): void {
  try {
    void fetch("/api/analytics", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
      keepalive: true,
    }).catch(() => undefined);
  } catch {
    // Ignore transient navigation/network failures silently
  }
}

export function useViewerAnalytics({
  projectId,
  slug,
  mode,
  initialSceneId,
}: UseViewerAnalyticsOptions) {
  const sentInitialRef = useRef(false);

  useEffect(() => {
    if (sentInitialRef.current) {
      return;
    }
    sentInitialRef.current = true;

    let referrer = "";
    let utmSource = "";
    try {
      referrer = document.referrer || "";
      const params = new URLSearchParams(window.location.search);
      utmSource = params.get("utm_source") || "";
    } catch {
      // ignore
    }

    sendAnalyticsPayload({
      projectId,
      slug,
      eventType: mode === "embed" ? "embed_view" : "pageview",
      sceneId: initialSceneId,
      referrer,
      utmSource,
    });
  }, [projectId, slug, mode, initialSceneId]);

  const trackSceneView = useCallback(
    (sceneId: string) => {
      sendAnalyticsPayload({
        projectId,
        slug,
        eventType: "scene_view",
        sceneId,
      });
    },
    [projectId, slug],
  );

  const trackChoiceClick = useCallback(
    (sceneId: string) => {
      sendAnalyticsPayload({
        projectId,
        slug,
        eventType: "choice_click",
        sceneId,
      });
    },
    [projectId, slug],
  );

  return { trackSceneView, trackChoiceClick };
}
