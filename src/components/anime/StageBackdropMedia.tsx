"use client";

import { useState, useSyncExternalStore } from "react";
import Image from "next/image";
import { getWorldBackdropMediaUrls } from "@/lib/anime-art/media-urls";
import type { TimeOfDay, WorldPack } from "@/lib/types";

const REDUCED_MOTION_QUERY = "(prefers-reduced-motion: reduce)";

function subscribeReducedMotion(onStoreChange: () => void): () => void {
  if (
    typeof window === "undefined" ||
    typeof window.matchMedia !== "function"
  ) {
    return () => {};
  }
  const mq = window.matchMedia(REDUCED_MOTION_QUERY);
  if (typeof mq.addEventListener === "function") {
    mq.addEventListener("change", onStoreChange);
    return () => mq.removeEventListener("change", onStoreChange);
  }
  mq.addListener(onStoreChange);
  return () => mq.removeListener(onStoreChange);
}

function getReducedMotionSnapshot(): boolean {
  if (
    typeof window === "undefined" ||
    typeof window.matchMedia !== "function"
  ) {
    return true;
  }
  return window.matchMedia(REDUCED_MOTION_QUERY).matches;
}

function getReducedMotionServerSnapshot(): boolean {
  return true;
}

export interface StageBackdropMediaProps {
  worldPack: WorldPack;
  timeOfDay: TimeOfDay;
  fallbackSvgUri: string;
  alt: string;
  enableVideo?: boolean;
}

/**
 * Renders a 3-layer progressive-enhancement anime stage backdrop:
 * Layer 1 deterministic Lyra Cel Engine vector canvas (isolated SVG data URI),
 * Layer 2 painted Wave 1 WebP plate, and Layer 3 silent ambient MP4 loop
 * gated client-side on prefers-reduced-motion, falling back cleanly if an
 * asset fails to load or when reduced motion is active.
 */
export function StageBackdropMedia({
  worldPack,
  timeOfDay,
  fallbackSvgUri,
  alt,
  enableVideo = true,
}: StageBackdropMediaProps) {
  const { webpUrl, videoUrl } = getWorldBackdropMediaUrls(worldPack, timeOfDay);
  const prefersReducedMotion = useSyncExternalStore(
    subscribeReducedMotion,
    getReducedMotionSnapshot,
    getReducedMotionServerSnapshot,
  );
  const [failedImageUrl, setFailedImageUrl] = useState<string | null>(null);
  const [failedVideoUrl, setFailedVideoUrl] = useState<string | null>(null);

  const imageFailed = failedImageUrl === webpUrl;
  const videoFailed = failedVideoUrl === videoUrl;
  const showVideo =
    enableVideo && !prefersReducedMotion && !imageFailed && !videoFailed;

  return (
    <>
      <svg
        viewBox="0 0 960 540"
        preserveAspectRatio="xMidYMid slice"
        role={imageFailed ? "img" : undefined}
        aria-label={imageFailed ? alt : undefined}
        aria-hidden={!imageFailed || undefined}
        className="block h-full w-full"
      >
        <image
          href={fallbackSvgUri}
          width="960"
          height="540"
          preserveAspectRatio="xMidYMid slice"
        />
      </svg>

      {!imageFailed ? (
        <Image
          src={webpUrl}
          alt={alt}
          width={1920}
          height={1080}
          unoptimized
          onError={() => setFailedImageUrl(webpUrl)}
          className="absolute inset-0 h-full w-full object-cover"
        />
      ) : null}

      {showVideo ? (
        <video
          key={videoUrl}
          ref={(el) => {
            if (el) {
              el.defaultMuted = true;
              el.muted = true;
            }
          }}
          src={videoUrl}
          poster={webpUrl}
          width={1280}
          height={720}
          autoPlay
          loop
          muted
          playsInline
          preload="metadata"
          aria-hidden="true"
          onError={() => setFailedVideoUrl(videoUrl)}
          className="pointer-events-none absolute inset-0 h-full w-full object-cover motion-reduce:hidden"
        />
      ) : null}
    </>
  );
}
