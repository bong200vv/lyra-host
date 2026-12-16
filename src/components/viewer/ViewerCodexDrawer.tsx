"use client";

import { useEffect, useRef, type RefObject } from "react";
import { X } from "lucide-react";
import { CharacterAvatar } from "@/components/anime";
import { Badge } from "@/components/ui/Badge";
import type { SnapshotCharacter } from "@/lib/types";

export interface ViewerCodexDrawerProps {
  open: boolean;
  characters: SnapshotCharacter[];
  returnFocusRef: RefObject<HTMLButtonElement | null>;
  onClose: () => void;
}

const FOCUSABLE_SELECTOR =
  'a[href], button:not([disabled]), input:not([disabled]), textarea:not([disabled]), select:not([disabled]), [tabindex]:not([tabindex="-1"])';

export function ViewerCodexDrawer({
  open,
  characters,
  returnFocusRef,
  onClose,
}: ViewerCodexDrawerProps) {
  const dialogRef = useRef<HTMLDivElement | null>(null);
  const closeButtonRef = useRef<HTMLButtonElement | null>(null);
  const wasOpenRef = useRef(false);

  useEffect(() => {
    if (open) {
      wasOpenRef.current = true;
      closeButtonRef.current?.focus();

      const handleKeyDown = (event: KeyboardEvent) => {
        if (event.key === "Escape") {
          event.preventDefault();
          onClose();
          return;
        }

        if (event.key === "Tab") {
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
              last.focus();
            }
          } else if (!active || !container.contains(active) || active === last) {
            event.preventDefault();
            first.focus();
          }
        }
      };
      window.addEventListener("keydown", handleKeyDown);
      return () => {
        window.removeEventListener("keydown", handleKeyDown);
      };
    }

    if (wasOpenRef.current) {
      wasOpenRef.current = false;
      returnFocusRef.current?.focus();
    }
    return undefined;
  }, [open, onClose, returnFocusRef]);

  if (!open) {
    return null;
  }

  return (
    <div
      className="fixed inset-0 z-40"
      role="dialog"
      aria-modal="true"
      aria-labelledby="viewer-codex-heading"
    >
      <div
        className="fixed inset-0 bg-stage-ground opacity-75"
        aria-hidden="true"
        onClick={onClose}
      />

      <div
        ref={dialogRef}
        className="fixed inset-y-0 right-0 z-50 flex w-full max-w-md flex-col border-l border-line-hairline bg-paper-elevated text-ink-primary shadow-lifted"
      >
        <div className="flex items-center justify-between gap-3 border-b border-line-hairline px-5 py-4">
          <h2
            id="viewer-codex-heading"
            className="font-display text-lg font-semibold text-ink-primary"
          >
            Character Codex{" "}
            <span className="font-sans text-xs font-semibold tabular-nums text-ink-secondary">
              ({characters.length})
            </span>
          </h2>

          <button
            ref={closeButtonRef}
            type="button"
            onClick={onClose}
            aria-label="Close Character Codex"
            className="inline-flex min-h-11 min-w-11 items-center justify-center rounded-md border border-line-strong bg-paper-elevated text-ink-primary transition-colors duration-150 ease-editorial hover:bg-paper-subtle focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-aizome"
          >
            <X className="h-5 w-5" aria-hidden="true" />
          </button>
        </div>

        <div className="flex-1 divide-y divide-line-hairline overflow-y-auto px-5">
          {characters.length === 0 ? (
            <p className="py-8 text-sm leading-relaxed text-ink-secondary">
              This showcase does not include character codex entries yet.
            </p>
          ) : (
            characters.map((character) => (
              <article key={character.id} className="min-w-0 py-5">
                <div className="flex min-w-0 items-start gap-4">
                  <CharacterAvatar
                    character={character}
                    emotion={character.defaultEmotion}
                    size="lg"
                  />
                  <div className="min-w-0 flex-1">
                    <h3 className="min-w-0 break-words [overflow-wrap:anywhere] font-display text-base font-semibold text-ink-primary">
                      {character.name}
                    </h3>
                    {character.japaneseName ? (
                      <p className="min-w-0 break-words [overflow-wrap:anywhere] text-sm text-ink-secondary">
                        {character.japaneseName}
                      </p>
                    ) : null}
                    <div className="mt-2 flex min-w-0 flex-wrap items-center gap-2">
                      {character.epithet ? (
                        <Badge
                          tone="aizome"
                          className="min-w-0 max-w-full whitespace-normal break-words [overflow-wrap:anywhere] leading-snug"
                        >
                          <span className="min-w-0 break-words [overflow-wrap:anywhere]">
                            {character.epithet}
                          </span>
                        </Badge>
                      ) : null}
                      {character.role ? (
                        <span className="min-w-0 max-w-full break-words [overflow-wrap:anywhere] text-xs font-medium text-ink-secondary">
                          {character.role}
                        </span>
                      ) : null}
                    </div>
                  </div>
                </div>

                {character.bio ? (
                  <p className="mt-3 min-w-0 max-w-[65ch] break-words [overflow-wrap:anywhere] text-sm leading-relaxed text-ink-secondary">
                    {character.bio}
                  </p>
                ) : null}

                {character.stats.length > 0 ? (
                  <div className="mt-3 space-y-2">
                    {character.stats.map((stat, idx) => (
                      <div key={`${character.id}-stat-${idx}`}>
                        <div className="mb-1 flex min-w-0 items-center justify-between gap-2 text-xs">
                          <span className="min-w-0 break-words [overflow-wrap:anywhere] font-medium text-ink-secondary">
                            {stat.label}
                          </span>
                          <span className="shrink-0 font-semibold tabular-nums text-ink-primary">
                            {stat.value}
                          </span>
                        </div>
                        <div className="h-2 w-full overflow-hidden rounded-full bg-paper-subtle">
                          <div
                            className="h-full rounded-full bg-aizome"
                            style={{
                              width: `${Math.max(0, Math.min(100, stat.value))}%`,
                            }}
                          />
                        </div>
                      </div>
                    ))}
                  </div>
                ) : null}
              </article>
            ))
          )}
        </div>
      </div>
    </div>
  );
}
