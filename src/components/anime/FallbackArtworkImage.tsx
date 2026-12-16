"use client";

import { useState } from "react";
import Image from "next/image";

export interface FallbackArtworkImageProps {
  primarySrc: string;
  fallbackSrc: string;
  alt: string;
  width: number;
  height: number;
  className?: string;
}

export function FallbackArtworkImage({
  primarySrc,
  fallbackSrc,
  alt,
  width,
  height,
  className = "h-full w-full object-cover",
}: FallbackArtworkImageProps) {
  const [failedPrimarySrc, setFailedPrimarySrc] = useState<string | null>(null);
  const failed = failedPrimarySrc === primarySrc;

  return (
    <Image
      src={failed ? fallbackSrc : primarySrc}
      alt={alt}
      width={width}
      height={height}
      unoptimized
      onError={() => {
        if (!failed) {
          setFailedPrimarySrc(primarySrc);
        }
      }}
      className={className}
    />
  );
}
