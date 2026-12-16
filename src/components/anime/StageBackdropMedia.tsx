"use client";

import { useEffect, useState } from "react";
import Image from "next/image";
import { getWorldBackdropMediaUrls } from "@/lib/anime-art/media-urls";
import type { TimeOfDay, WorldPack } from "@/lib/types";

export interface StageBackdropMediaProps {
  worldPack: WorldPack;
  timeOfDay: TimeOfDay;
  fallbackSvgUri: string;
  alt: string;
  enableVideo?: boolean;
}

/**
 * Renders the painted Wave 1 WebP backdrop and silent ambient MP4 loop,
 * falling back seamlessly to the deterministic Lyra Cel Engine SVG if an asset
 * has not been uploaded or when reduced motion is active.
 */
export function StageBackdropMedia({
  worldPack,
  timeOfDay,
  fallbackSvgUri,
  alt,
  enableVideo = true,
}: StageBackdropMediaProps) {
  const { webpUrl, videoUrl } = getWorldBackdropMediaUrls(worldPack, timeOfDay);
  const [imageFailed, setImageFailed] = useState(false);
  const [videoFailed, setVideoFailed] = useState(false);

  useEffect(() => {
    setImageFailed(false);
    setVideoFailed(false);
  }, [webpUrl, videoUrl]);

  const activeImgSrc = imageFailed ? fallbackSvgUri : webpUrl;

  return (
    <>
      <Image
        src={activeImgSrc}
        alt={alt}
        width={1920}
        height={1080}
        unoptimized
        onError={() => {
          if (!imageFailed) {
            setImageFailed(true);
          }
        }}
        className="h-full w-full object-cover"
      />

      {enableVideo && !videoFailed && !imageFailed ? (
        <video
          key={videoUrl}
          src={videoUrl}
          poster={webpUrl}
          autoPlay
          loop
          muted
          playsInline
          preload="metadata"
          aria-hidden="true"
          onError={() => setVideoFailed(true)}
          className="pointer-events-none absolute inset-0 h-full w-full object-cover motion-reduce:hidden"
        />
      ) : null}
    </>
  );
}
