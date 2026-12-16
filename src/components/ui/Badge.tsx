import type { HTMLAttributes } from "react";

export type BadgeTone =
  | "neutral"
  | "vermilion"
  | "aizome"
  | "success"
  | "warning"
  | "danger";

export interface BadgeProps extends HTMLAttributes<HTMLSpanElement> {
  tone?: BadgeTone;
}

const TONE_CLASSES: Record<BadgeTone, string> = {
  neutral: "bg-paper-subtle text-ink-secondary",
  vermilion: "bg-vermilion-soft text-vermilion-hover",
  aizome: "bg-aizome-soft text-aizome",
  success: "bg-status-success-soft text-status-success",
  warning: "bg-status-warning-soft text-status-warning",
  danger: "bg-status-danger-soft text-status-danger",
};

/**
 * Hue-matched inline metadata badge (12px text, 12px horizontal padding).
 * Never render directly above a heading element.
 */
export function Badge({
  tone = "neutral",
  className = "",
  children,
  ...rest
}: BadgeProps) {
  return (
    <span
      className={[
        "inline-flex items-center rounded-sm px-3 py-1.5 text-xs font-semibold leading-none",
        TONE_CLASSES[tone],
        className,
      ]
        .filter(Boolean)
        .join(" ")}
      {...rest}
    >
      {children}
    </span>
  );
}
