import Link from "next/link";
import { Play } from "lucide-react";
import { FallbackArtworkImage } from "@/components/anime/FallbackArtworkImage";
import { Badge, type BadgeTone } from "@/components/ui/Badge";
import {
  getWorldPackLabel,
  renderWorldBackdropSvg,
  resolveProjectCoverUrl,
  svgToDataUri,
} from "@/lib/anime-art";
import type { ProjectFormat } from "@/lib/types";
import { ForkShowcaseButton } from "./ForkShowcaseButton";
import type { PublicShowcaseCardDto } from "./showcase-types";

export interface ShowcaseCardProps {
  item: PublicShowcaseCardDto;
  theme: "paper" | "stage";
  headingLevel: "h2" | "h3";
  isAuthenticated: boolean;
  returnPath: string;
  showAuthor?: boolean;
  showFork?: boolean;
  cardIndex?: number;
}

const FORMAT_LABELS: Readonly<
  Record<ProjectFormat, { label: string; tone: BadgeTone }>
> = {
  visual_novel: { label: "Visual novel", tone: "vermilion" },
  storyboard: { label: "Storyboard", tone: "aizome" },
  character_codex: { label: "Character codex", tone: "success" },
  world_atlas: { label: "World atlas", tone: "warning" },
};

export function ShowcaseCard({
  item,
  theme,
  headingLevel,
  isAuthenticated,
  returnPath,
  showAuthor = true,
  showFork = false,
  cardIndex = 0,
}: ShowcaseCardProps) {
  const isStage = theme === "stage";
  const formatMeta = FORMAT_LABELS[item.format] ?? FORMAT_LABELS.visual_novel;
  const worldLabel = getWorldPackLabel(item.coverWorldPack);

  const fallbackCoverUri = svgToDataUri(
    renderWorldBackdropSvg(
      item.coverWorldPack,
      item.coverTimeOfDay,
      item.coverAccent,
      { idPrefix: `sc${cardIndex}` },
    ),
  );
  const primaryCoverUrl = resolveProjectCoverUrl(
    item.slug,
    item.coverWorldPack,
    item.coverTimeOfDay,
  );

  const focusClass = isStage
    ? "focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-stage-ink"
    : "focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-aizome";

  const HeadingTag = headingLevel;

  return (
    <article
      className={[
        "flex min-w-0 flex-col overflow-hidden rounded-lg border",
        isStage
          ? "border-stage-border bg-stage-surface text-stage-ink"
          : "border-line-hairline bg-paper-elevated text-ink-primary",
      ].join(" ")}
    >
      <Link
        href={`/s/${item.slug}`}
        tabIndex={-1}
        aria-hidden="true"
        className="block aspect-[16/9] w-full overflow-hidden bg-stage-ground"
      >
        <FallbackArtworkImage
          primarySrc={primaryCoverUrl}
          fallbackSrc={fallbackCoverUri}
          alt={`${item.title} cel backdrop in ${worldLabel}`}
          width={960}
          height={540}
          className="h-full w-full object-cover"
        />
      </Link>

      <div className="flex min-w-0 flex-1 flex-col justify-between gap-4 p-5">
        <div className="min-w-0">
          <HeadingTag className="min-w-0 break-words [overflow-wrap:anywhere] font-display text-lg font-semibold leading-snug tracking-[-0.015em]">
            <Link
              href={`/s/${item.slug}`}
              className={[
                "rounded-sm underline-offset-4 hover:underline",
                isStage ? "text-stage-ink" : "text-ink-primary",
                focusClass,
              ].join(" ")}
            >
              {item.title}
            </Link>
          </HeadingTag>

          <div className="mt-2.5 flex min-w-0 flex-wrap items-center gap-2">
            {isStage ? (
              <span className="inline-flex items-center rounded-sm bg-stage-ground px-3 py-1.5 text-xs font-semibold leading-none text-stage-ink">
                {formatMeta.label}
              </span>
            ) : (
              <Badge tone={formatMeta.tone}>{formatMeta.label}</Badge>
            )}
            <span
              className={[
                "text-xs font-medium",
                isStage ? "text-stage-muted" : "text-ink-secondary",
              ].join(" ")}
            >
              {worldLabel}
            </span>
            <span
              aria-hidden="true"
              className={isStage ? "text-stage-muted" : "text-ink-secondary"}
            >
              ·
            </span>
            <span
              className={[
                "text-xs font-medium tabular-nums",
                isStage ? "text-stage-muted" : "text-ink-secondary",
              ].join(" ")}
            >
              {item.sceneCount} {item.sceneCount === 1 ? "scene" : "scenes"}
            </span>
          </div>

          {item.tagline ? (
            <p
              className={[
                "mt-3 min-w-0 max-w-[60ch] break-words [overflow-wrap:anywhere] text-sm leading-relaxed line-clamp-2",
                isStage ? "text-stage-muted" : "text-ink-secondary",
              ].join(" ")}
            >
              {item.tagline}
            </p>
          ) : null}
        </div>

        <div
          className={[
            "flex min-w-0 flex-wrap items-center justify-between gap-3 border-t pt-3.5",
            isStage ? "border-stage-border" : "border-line-hairline",
          ].join(" ")}
        >
          <div className="flex min-w-0 flex-wrap items-center gap-2 text-xs tabular-nums">
            {showAuthor ? (
              <Link
                href={`/@${encodeURIComponent(item.authorHandle)}`}
                className={[
                  "max-w-[11rem] truncate rounded-sm font-mono font-medium underline-offset-4 hover:underline",
                  isStage
                    ? "text-stage-ink"
                    : "text-ink-primary hover:text-aizome",
                  focusClass,
                ].join(" ")}
              >
                @{item.authorHandle}
              </Link>
            ) : null}
            <span
              className={isStage ? "text-stage-muted" : "text-ink-secondary"}
            >
              {item.viewCount.toLocaleString("en-US")} views
            </span>
          </div>

          <div className="flex shrink-0 flex-wrap items-center gap-2">
            <Link
              href={`/s/${item.slug}`}
              className={[
                "inline-flex min-h-10 items-center justify-center gap-1.5 rounded-md border border-transparent bg-vermilion px-3 py-2 text-xs font-semibold text-paper-elevated transition-colors duration-150 ease-editorial hover:bg-vermilion-hover",
                focusClass,
              ].join(" ")}
            >
              <Play className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              <span>Play</span>
            </Link>

            {showFork && item.allowFork ? (
              <ForkShowcaseButton
                projectId={item.id}
                projectTitle={item.title}
                isAuthenticated={isAuthenticated}
                returnPath={returnPath}
                theme={theme}
              />
            ) : null}
          </div>
        </div>
      </div>
    </article>
  );
}
