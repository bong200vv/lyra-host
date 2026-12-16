"use client";

import { useRef, type ReactNode, type RefObject } from "react";
import { X } from "lucide-react";
import { useDialogFocusTrap } from "./useDialogFocusTrap";

export interface DashboardSlideOverDrawerProps {
  open: boolean;
  title: string;
  subtitle?: string;
  returnFocusRef?: RefObject<HTMLElement | null>;
  onClose: () => void;
  children: ReactNode;
}

export function DashboardSlideOverDrawer({
  open,
  title,
  subtitle,
  returnFocusRef,
  onClose,
  children,
}: DashboardSlideOverDrawerProps) {
  const dialogRef = useRef<HTMLDivElement | null>(null);
  const closeButtonRef = useRef<HTMLButtonElement | null>(null);

  useDialogFocusTrap({
    open,
    dialogRef,
    initialFocusRef: closeButtonRef,
    returnFocusRef,
    onClose,
  });

  if (!open) {
    return null;
  }

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end bg-ink-primary/50"
      onClick={(event) => {
        if (event.target === event.currentTarget) {
          onClose();
        }
      }}
    >
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="dashboard-drawer-heading"
        className="flex h-full w-full max-w-2xl flex-col border-l border-line-hairline bg-paper-elevated shadow-lifted"
      >
        <div className="flex items-start justify-between gap-4 border-b border-line-hairline px-5 py-4">
          <div className="min-w-0">
            <h2
              id="dashboard-drawer-heading"
              className="min-w-0 break-words [overflow-wrap:anywhere] font-display text-lg font-bold text-ink-primary"
            >
              {title}
            </h2>
            {subtitle ? (
              <p className="mt-1 min-w-0 break-all font-mono text-xs text-ink-secondary">
                {subtitle}
              </p>
            ) : null}
          </div>

          <button
            ref={closeButtonRef}
            type="button"
            onClick={onClose}
            aria-label="Close panel"
            className="inline-flex min-h-11 min-w-11 shrink-0 items-center justify-center rounded-md border border-line-hairline bg-paper-elevated text-ink-primary transition-colors duration-150 ease-editorial hover:bg-paper-subtle focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-aizome"
          >
            <X className="h-5 w-5" aria-hidden="true" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto px-5 py-5">{children}</div>
      </div>
    </div>
  );
}
