"use client";

import { useEffect, useMemo, useRef, useState, type RefObject } from "react";
import { Check, Copy, X } from "lucide-react";
import { buildQrSvgPath, encodeQrMatrix } from "@/lib/publishing/qr";

export interface ShareModalProps {
  open: boolean;
  title: string;
  slug: string;
  liveUrl: string;
  subdomainUrl: string;
  embedUrl: string;
  allowEmbed: boolean;
  returnFocusRef: RefObject<HTMLButtonElement | null>;
  onClose: () => void;
}

type CopyField = "live" | "subdomain" | "embed" | "iframe";

function escapeHtmlAttr(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/"/g, "&quot;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");
}

const FOCUSABLE_SELECTOR =
  'a[href], button:not([disabled]), input:not([disabled]), textarea:not([disabled]), select:not([disabled]), [tabindex]:not([tabindex="-1"])';

export function ShareModal({
  open,
  title,
  liveUrl,
  subdomainUrl,
  embedUrl,
  allowEmbed,
  returnFocusRef,
  onClose,
}: ShareModalProps) {
  const dialogRef = useRef<HTMLDivElement | null>(null);
  const closeButtonRef = useRef<HTMLButtonElement | null>(null);
  const wasOpenRef = useRef(false);
  const [copiedField, setCopiedField] = useState<CopyField | null>(null);
  const [statusMessage, setStatusMessage] = useState("");

  useEffect(() => {
    if (open) {
      wasOpenRef.current = true;
      setCopiedField(null);
      setStatusMessage("");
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

  const iframeCode = useMemo(() => {
    const safeTitle = escapeHtmlAttr(title || "Lyra showcase");
    return `<iframe src="${embedUrl}" title="${safeTitle}" width="960" height="540" style="border:0;width:100%;max-width:960px;aspect-ratio:16/9;" loading="lazy" allowfullscreen></iframe>`;
  }, [embedUrl, title]);

  const qrData = useMemo(() => {
    const matrix = encodeQrMatrix(liveUrl);
    const total = matrix.size + matrix.quietZone * 2;
    const pathData = buildQrSvgPath(matrix, matrix.quietZone);
    return { total, pathData };
  }, [liveUrl]);

  async function handleCopy(field: CopyField, value: string, label: string) {
    try {
      if (navigator.clipboard && typeof navigator.clipboard.writeText === "function") {
        await navigator.clipboard.writeText(value);
      }
      setCopiedField(field);
      setStatusMessage(`${label} copied to clipboard.`);
    } catch {
      setCopiedField(field);
      setStatusMessage(`Select and copy the ${label.toLowerCase()} field.`);
    }
  }

  if (!open) {
    return null;
  }

  return (
    <div
      className="fixed inset-0 z-40 flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="share-modal-heading"
    >
      <div
        className="fixed inset-0 bg-stage-ground opacity-75"
        aria-hidden="true"
        onClick={onClose}
      />

      <div
        ref={dialogRef}
        className="relative z-50 flex max-h-[90vh] w-full max-w-lg flex-col overflow-hidden rounded-lg border border-line-hairline bg-paper-elevated text-ink-primary shadow-lifted"
      >
        <div className="flex items-center justify-between gap-3 border-b border-line-hairline px-5 py-4">
          <h2
            id="share-modal-heading"
            className="min-w-0 truncate font-display text-lg font-semibold text-ink-primary"
          >
            Share &amp; Embed
          </h2>

          <button
            ref={closeButtonRef}
            type="button"
            onClick={onClose}
            aria-label="Close share dialog"
            className="inline-flex min-h-11 min-w-11 shrink-0 items-center justify-center rounded-md border border-line-strong bg-paper-elevated text-ink-primary transition-colors duration-150 ease-editorial hover:bg-paper-subtle focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-aizome"
          >
            <X className="h-5 w-5" aria-hidden="true" />
          </button>
        </div>

        <div className="flex-1 divide-y divide-line-hairline overflow-y-auto px-5 py-2">
          {/* Hosted URLs */}
          <div className="space-y-4 py-4">
            <div>
              <label
                htmlFor="share-live-url"
                className="mb-1.5 block text-sm font-semibold text-ink-primary"
              >
                Hosted URL
              </label>
              <div className="flex flex-col gap-2 sm:flex-row">
                <input
                  id="share-live-url"
                  type="text"
                  readOnly
                  value={liveUrl}
                  className="min-h-11 min-w-0 flex-1 rounded-md border border-line-strong bg-paper-subtle px-3 py-2 font-mono text-xs text-ink-primary focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-aizome"
                />
                <button
                  type="button"
                  onClick={() => handleCopy("live", liveUrl, "Hosted URL")}
                  className="inline-flex min-h-11 shrink-0 items-center justify-center gap-2 rounded-md border border-line-strong bg-paper-elevated px-3.5 py-2 text-sm font-semibold text-ink-primary transition-colors duration-150 ease-editorial hover:bg-paper-subtle focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-aizome"
                >
                  {copiedField === "live" ? (
                    <Check className="h-4 w-4 text-status-success" aria-hidden="true" />
                  ) : (
                    <Copy className="h-4 w-4" aria-hidden="true" />
                  )}
                  <span>Copy live link</span>
                </button>
              </div>
            </div>

            <div>
              <label
                htmlFor="share-subdomain-url"
                className="mb-1.5 block text-sm font-semibold text-ink-primary"
              >
                Canonical .host URL
              </label>
              <div className="flex flex-col gap-2 sm:flex-row">
                <input
                  id="share-subdomain-url"
                  type="text"
                  readOnly
                  value={subdomainUrl}
                  className="min-h-11 min-w-0 flex-1 rounded-md border border-line-strong bg-paper-subtle px-3 py-2 font-mono text-xs text-ink-primary focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-aizome"
                />
                <button
                  type="button"
                  onClick={() =>
                    handleCopy("subdomain", subdomainUrl, "Subdomain URL")
                  }
                  className="inline-flex min-h-11 shrink-0 items-center justify-center gap-2 rounded-md border border-line-strong bg-paper-elevated px-3.5 py-2 text-sm font-semibold text-ink-primary transition-colors duration-150 ease-editorial hover:bg-paper-subtle focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-aizome"
                >
                  {copiedField === "subdomain" ? (
                    <Check className="h-4 w-4 text-status-success" aria-hidden="true" />
                  ) : (
                    <Copy className="h-4 w-4" aria-hidden="true" />
                  )}
                  <span>Copy subdomain</span>
                </button>
              </div>
            </div>
          </div>

          {/* Embed Code */}
          <div className="space-y-4 py-4">
            <h3 className="font-display text-base font-semibold text-ink-primary">
              Embed in any site
            </h3>

            {allowEmbed ? (
              <>
                <div>
                  <label
                    htmlFor="share-embed-url"
                    className="mb-1.5 block text-sm font-semibold text-ink-primary"
                  >
                    Embed URL
                  </label>
                  <div className="flex flex-col gap-2 sm:flex-row">
                    <input
                      id="share-embed-url"
                      type="text"
                      readOnly
                      value={embedUrl}
                      className="min-h-11 min-w-0 flex-1 rounded-md border border-line-strong bg-paper-subtle px-3 py-2 font-mono text-xs text-ink-primary focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-aizome"
                    />
                    <button
                      type="button"
                      onClick={() =>
                        handleCopy("embed", embedUrl, "Embed URL")
                      }
                      className="inline-flex min-h-11 shrink-0 items-center justify-center gap-2 rounded-md border border-line-strong bg-paper-elevated px-3.5 py-2 text-sm font-semibold text-ink-primary transition-colors duration-150 ease-editorial hover:bg-paper-subtle focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-aizome"
                    >
                      {copiedField === "embed" ? (
                        <Check className="h-4 w-4 text-status-success" aria-hidden="true" />
                      ) : (
                        <Copy className="h-4 w-4" aria-hidden="true" />
                      )}
                      <span>Copy embed URL</span>
                    </button>
                  </div>
                </div>

                <div>
                  <label
                    htmlFor="share-iframe-code"
                    className="mb-1.5 block text-sm font-semibold text-ink-primary"
                  >
                    Iframe embed snippet
                  </label>
                  <textarea
                    id="share-iframe-code"
                    readOnly
                    rows={3}
                    value={iframeCode}
                    className="w-full min-w-0 rounded-md border border-line-strong bg-paper-subtle px-3 py-2 font-mono text-xs leading-relaxed text-ink-primary break-all focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-aizome"
                  />
                  <div className="mt-2 flex justify-end">
                    <button
                      type="button"
                      onClick={() =>
                        handleCopy("iframe", iframeCode, "Iframe embed code")
                      }
                      className="inline-flex min-h-11 items-center justify-center gap-2 rounded-md border border-transparent bg-vermilion px-4 py-2 text-sm font-semibold text-paper-elevated transition-colors duration-150 ease-editorial hover:bg-vermilion-hover focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-aizome"
                    >
                      {copiedField === "iframe" ? (
                        <Check className="h-4 w-4" aria-hidden="true" />
                      ) : (
                        <Copy className="h-4 w-4" aria-hidden="true" />
                      )}
                      <span>Copy iframe code</span>
                    </button>
                  </div>
                </div>
              </>
            ) : (
              <p className="max-w-[65ch] text-sm leading-relaxed text-ink-secondary">
                Iframe embedding is disabled for this showcase in Studio project
                settings.
              </p>
            )}
          </div>

          {/* Deterministic Inline Square QR Code */}
          <div className="py-4">
            <h3 className="font-display text-base font-semibold text-ink-primary">
              Mobile QR code
            </h3>
            <div className="mt-3 flex flex-col items-start gap-4 sm:flex-row sm:items-center">
              <svg
                xmlns="http://www.w3.org/2000/svg"
                width={168}
                height={168}
                viewBox={`0 0 ${qrData.total} ${qrData.total}`}
                role="img"
                aria-label={`QR code for ${liveUrl}`}
                shapeRendering="crispEdges"
                className="block h-[168px] w-[168px] shrink-0"
              >
                <rect
                  width={qrData.total}
                  height={qrData.total}
                  fill="#ffffff"
                />
                <path d={qrData.pathData} fill="#141824" />
              </svg>
              <div className="min-w-0 flex-1 space-y-1.5">
                <p className="text-sm font-semibold text-ink-primary">
                  Scan to open on mobile
                </p>
                <p className="max-w-[65ch] text-xs leading-relaxed text-ink-secondary">
                  Generated locally as a crisp vector QR code with zero external
                  trackers.
                </p>
                <p className="min-w-0 break-all font-mono text-xs text-ink-secondary">
                  {liveUrl}
                </p>
              </div>
            </div>
          </div>
        </div>

        <div
          aria-live="polite"
          className="border-t border-line-hairline bg-paper-subtle px-5 py-3 text-xs font-medium text-ink-secondary"
        >
          {statusMessage || "Ready to share this immutable release."}
        </div>
      </div>
    </div>
  );
}
