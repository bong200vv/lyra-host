"use client";

import { useEffect, useRef, useState, type RefObject } from "react";
import { X } from "lucide-react";
import { readApiError } from "@/components/dashboard/types";
import { useDialogFocusTrap } from "@/components/dashboard/useDialogFocusTrap";
import { Button } from "@/components/ui/Button";
import type { ApiKeyDto } from "./types";

export interface RevokeApiKeyModalProps {
  apiKey: ApiKeyDto | null;
  returnFocusRef?: RefObject<HTMLElement | null>;
  onClose: () => void;
  onRevoked: (updatedKey: ApiKeyDto) => void;
}

/**
 * Explicit accessible confirmation modal required before DELETE /api/v1/keys/[keyId].
 * Focuses Cancel first so accidental Enter presses never revoke a live key.
 */
export function RevokeApiKeyModal({
  apiKey,
  returnFocusRef,
  onClose,
  onRevoked,
}: RevokeApiKeyModalProps) {
  const dialogRef = useRef<HTMLDivElement | null>(null);
  const cancelButtonRef = useRef<HTMLButtonElement | null>(null);
  const unmountedRef = useRef(false);
  const [revoking, setRevoking] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const open = apiKey !== null;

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
      if (!revoking) {
        onClose();
      }
    },
  });

  useEffect(() => {
    if (open) {
      setErrorMessage(null);
      setRevoking(false);
    }
  }, [open, apiKey?.id]);

  if (!apiKey) {
    return null;
  }

  async function handleConfirmRevoke() {
    if (!apiKey || revoking) {
      return;
    }

    const target = apiKey;
    setRevoking(true);
    setErrorMessage(null);

    try {
      const res = await fetch(
        `/api/v1/keys/${encodeURIComponent(target.id)}`,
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
          "Unable to revoke this API key right now.",
        );
        if (unmountedRef.current) {
          return;
        }
        setErrorMessage(err.message);
        return;
      }

      const data = (await res.json()) as { apiKey: ApiKeyDto };
      if (unmountedRef.current) {
        return;
      }
      onRevoked(data.apiKey);
    } catch {
      if (!unmountedRef.current) {
        setErrorMessage("Network error while revoking API key. Please retry.");
      }
    } finally {
      if (!unmountedRef.current) {
        setRevoking(false);
      }
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-ink-primary/50 p-4"
      onClick={(event) => {
        if (event.target === event.currentTarget && !revoking) {
          onClose();
        }
      }}
    >
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="revoke-api-key-heading"
        aria-describedby="revoke-api-key-warning"
        className="w-full max-w-md overflow-hidden rounded-lg border border-line-hairline bg-paper-elevated shadow-lifted"
      >
        <div className="flex items-start justify-between gap-4 border-b border-line-hairline px-5 py-4">
          <h2
            id="revoke-api-key-heading"
            className="font-display text-lg font-bold text-ink-primary"
          >
            Revoke API key
          </h2>
          <button
            type="button"
            disabled={revoking}
            onClick={onClose}
            aria-label="Close revoke API key confirmation"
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
            id="revoke-api-key-warning"
            className="min-w-0 break-words [overflow-wrap:anywhere] text-sm leading-relaxed text-ink-secondary"
          >
            Revoke{" "}
            <strong className="font-semibold text-ink-primary">
              {apiKey.name}
            </strong>{" "}
            (
            <code className="break-all font-mono text-xs text-ink-primary">
              {apiKey.keyPrefix}...
            </code>
            )? Any REST API v1 or HTTP MCP client authenticating with this key
            will immediately receive HTTP 401. This cannot be undone.
          </p>

          <div className="flex flex-wrap items-center justify-end gap-2.5 border-t border-line-hairline pt-4">
            <Button
              ref={cancelButtonRef}
              variant="secondary"
              size="md"
              disabled={revoking}
              onClick={onClose}
            >
              Cancel
            </Button>
            <Button
              variant="danger"
              size="md"
              loading={revoking}
              onClick={handleConfirmRevoke}
            >
              Confirm revoke
            </Button>
          </div>
        </div>
      </div>
    </div>
  );
}
