"use client";

import { useEffect, useState } from "react";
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
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    setFailed(false);
  }, [primarySrc]);

  return (
    <Image
      src={failed ? fallbackSrc : primarySrc}
      alt={alt}
      width={width}
      height={height}
      unoptimized
      onError={() => {
        if (!failed) {
          setFailed(true);
        }
      }}
      className={className}
    />
  );
}
