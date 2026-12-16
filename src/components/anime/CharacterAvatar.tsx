import Image from "next/image";
import {
  renderCharacterPortraitSvg,
  svgToDataUri,
} from "@/lib/anime-art";
import type { CharacterAppearance, Emotion } from "@/lib/types";

export type CharacterAvatarSize = "sm" | "md" | "lg" | "xl";

export interface CharacterAvatarProps {
  character: CharacterAppearance;
  emotion?: Emotion;
  size?: CharacterAvatarSize;
  className?: string;
  decorative?: boolean;
}

const SIZE_CLASS_MAP: Readonly<Record<CharacterAvatarSize, string>> = {
  sm: "h-11 w-11",
  md: "h-14 w-14",
  lg: "h-20 w-20",
  xl: "h-28 w-28",
};

export function CharacterAvatar({
  character,
  emotion,
  size = "md",
  className = "",
  decorative = false,
}: CharacterAvatarProps) {
  const effectiveEmotion = emotion ?? character.defaultEmotion ?? "calm";
  const svg = renderCharacterPortraitSvg(character, effectiveEmotion, {
    withBackdropPlate: true,
    idPrefix: "ava",
  });
  const src = svgToDataUri(svg);

  return (
    <span
      className={[
        "relative inline-block shrink-0 overflow-hidden rounded-md border border-line-hairline bg-paper-subtle",
        SIZE_CLASS_MAP[size],
        className,
      ]
        .filter(Boolean)
        .join(" ")}
    >
      <Image
        src={src}
        alt={decorative ? "" : `${character.name} portrait`}
        aria-hidden={decorative || undefined}
        width={320}
        height={380}
        unoptimized
        className="h-full w-full object-cover object-top"
      />
    </span>
  );
}
