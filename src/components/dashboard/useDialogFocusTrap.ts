"use client";

import { useEffect, useRef, type RefObject } from "react";

const FOCUSABLE_SELECTOR =
  'a[href], button:not([disabled]), input:not([disabled]), textarea:not([disabled]), select:not([disabled]), [tabindex]:not([tabindex="-1"])';

export interface UseDialogFocusTrapOptions {
  open: boolean;
  dialogRef: RefObject<HTMLElement | null>;
  initialFocusRef?: RefObject<HTMLElement | null>;
  returnFocusRef?: RefObject<HTMLElement | null>;
  onClose: () => void;
}

/**
 * Accessible dialog keyboard manager: moves focus into the dialog on open,
 * traps Tab / Shift+Tab inside visible focusable controls, closes on Escape,
 * and restores focus to the trigger element on close.
 */
export function useDialogFocusTrap({
  open,
  dialogRef,
  initialFocusRef,
  returnFocusRef,
  onClose,
}: UseDialogFocusTrapOptions) {
  const wasOpenRef = useRef(false);
  const previousActiveRef = useRef<HTMLElement | null>(null);
  const onCloseRef = useRef(onClose);

  useEffect(() => {
    onCloseRef.current = onClose;
  }, [onClose]);

  useEffect(() => {
    if (open) {
      wasOpenRef.current = true;
      previousActiveRef.current =
        document.activeElement instanceof HTMLElement
          ? document.activeElement
          : null;

      const focusTarget =
        initialFocusRef?.current ??
        dialogRef.current?.querySelector<HTMLElement>(FOCUSABLE_SELECTOR) ??
        dialogRef.current;
      focusTarget?.focus();

      const handleKeyDown = (event: KeyboardEvent) => {
        if (event.key === "Escape") {
          event.preventDefault();
          onCloseRef.current();
          return;
        }

        if (event.key !== "Tab") {
          return;
        }

        const container = dialogRef.current;
        if (!container) {
          return;
        }

        const focusables = Array.from(
          container.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR),
        ).filter(
          (el) =>
            !el.hasAttribute("aria-hidden") &&
            !el.closest('[aria-hidden="true"]'),
        );

        if (focusables.length === 0) {
          event.preventDefault();
          return;
        }

        const first = focusables[0];
        const last = focusables[focusables.length - 1];
        const active = document.activeElement as HTMLElement | null;

        if (event.shiftKey) {
          if (!active || !container.contains(active) || active === first) {
            event.preventDefault();
            last?.focus();
          }
        } else if (!active || !container.contains(active) || active === last) {
          event.preventDefault();
          first?.focus();
        }
      };

      window.addEventListener("keydown", handleKeyDown);
      return () => {
        window.removeEventListener("keydown", handleKeyDown);
      };
    }

    if (wasOpenRef.current) {
      wasOpenRef.current = false;
      const restoreTarget =
        returnFocusRef?.current ?? previousActiveRef.current;
      restoreTarget?.focus();
      previousActiveRef.current = null;
    }

    return undefined;
  }, [open, dialogRef, initialFocusRef, returnFocusRef]);
}
