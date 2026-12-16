"use client";

import { useEffect, useRef, useState, type RefObject } from "react";
import { X } from "lucide-react";
import { readApiError } from "@/components/dashboard/types";
import { useDialogFocusTrap } from "@/components/dashboard/useDialogFocusTrap";
import { Button } from "@/components/ui/Button";
import type { WebhookDto } from "./types";

export interface DeleteWebhookModalProps {
  webhook: WebhookDto | null;
  returnFocusRef?: RefObject<HTMLElement | null>;
  onClose: () => void;
  onDeleted: (webhookId: string, workspaceId: string) => void;
}

/**
 * Explicit accessible confirmation modal required before DELETE /api/v1/webhooks/[webhookId].
 * Focuses Cancel first so accidental Enter presses never remove a live endpoint.
 */
export function DeleteWebhookModal({
  webhook,
  returnFocusRef,
  onClose,
  onDeleted,
}: DeleteWebhookModalProps) {
  const dialogRef = useRef<HTMLDivElement | null>(null);
  const cancelButtonRef = useRef<HTMLButtonElement | null>(null);
  const unmountedRef = useRef(false);
  const [deleting, setDeleting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const open = webhook !== null;

  useEffect(() => {
    unmountedRef.current = false;
    return () => {
      unmountedRef.current = true;
    };
  }, []);

  useDialogFocusTrap({
    open,
    dialogRef,
    initialFocusRef: cancelButtonRef,
    returnFocusRef,
    onClose: () => {
      if (!deleting) {
        onClose();
      }
    },
  });

  useEffect(() => {
    if (open) {
      setErrorMessage(null);
      setDeleting(false);
    }
  }, [open, webhook?.id]);

  if (!webhook) {
    return null;
  }

  async function handleConfirmDelete() {
    if (!webhook || deleting) {
      return;
    }

    const target = webhook;
    setDeleting(true);
    setErrorMessage(null);

    try {
      const res = await fetch(
        `/api/v1/webhooks/${encodeURIComponent(target.id)}`,
        {
          method: "DELETE",
        },
      );
      if (unmountedRef.current) {
        return;
      }

      if (!res.ok) {
        const err = await readApiError(
          res,
          "Unable to delete this webhook endpoint right now.",
        );
        if (unmountedRef.current) {
          return;
        }
        setErrorMessage(err.message);
        return;
      }

      onDeleted(target.id, target.workspaceId);
    } catch {
      if (!unmountedRef.current) {
        setErrorMessage(
          "Network error while deleting webhook endpoint. Please retry.",
        );
      }
    } finally {
      if (!unmountedRef.current) {
        setDeleting(false);
      }
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-ink-primary/50 p-4"
      onClick={(event) => {
        if (event.target === event.currentTarget && !deleting) {
          onClose();
        }
      }}
    >
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="delete-webhook-heading"
        aria-describedby="delete-webhook-warning"
        className="w-full max-w-md overflow-hidden rounded-lg border border-line-hairline bg-paper-elevated shadow-lifted"
      >
        <div className="flex items-start justify-between gap-4 border-b border-line-hairline px-5 py-4">
          <h2
            id="delete-webhook-heading"
            className="font-display text-lg font-bold text-ink-primary"
          >
            Delete webhook endpoint
          </h2>
          <button
            type="button"
            disabled={deleting}
            onClick={onClose}
            aria-label="Close delete webhook confirmation"
            className="inline-flex min-h-11 min-w-11 shrink-0 items-center justify-center rounded-md border border-line-hairline bg-paper-elevated text-ink-primary transition-colors duration-150 ease-editorial hover:bg-paper-subtle focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-aizome"
          >
            <X className="h-5 w-5" aria-hidden="true" />
          </button>
        </div>

        <div className="space-y-4 px-5 py-5">
          {errorMessage ? (
            <div
              role="alert"
              className="border-y border-status-danger/40 py-3 text-sm font-medium text-status-danger"
            >
              {errorMessage}
            </div>
          ) : null}

          <p
            id="delete-webhook-warning"
            className="min-w-0 break-words [overflow-wrap:anywhere] text-sm leading-relaxed text-ink-secondary"
          >
            Permanently remove{" "}
            <code className="break-all font-mono text-xs text-ink-primary">
              {webhook.url}
            </code>
            ? All persisted delivery logs for this endpoint will also be deleted
            and outbound deliveries will stop immediately.
          </p>

          <div className="flex flex-wrap items-center justify-end gap-2.5 border-t border-line-hairline pt-4">
            <Button
              ref={cancelButtonRef}
              variant="secondary"
              size="md"
              disabled={deleting}
              onClick={onClose}
            >
              Cancel
            </Button>
            <Button
              variant="danger"
              size="md"
              loading={deleting}
              onClick={handleConfirmDelete}
            >
              Confirm delete
            </Button>
          </div>
        </div>
      </div>
    </div>
  );
}
