"use client";

import { useEffect, useRef, useState, type RefObject } from "react";
import { X } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { readApiError, type DashboardProjectItem } from "./types";
import { useDialogFocusTrap } from "./useDialogFocusTrap";

export interface DeleteProjectModalProps {
  project: DashboardProjectItem | null;
  returnFocusRef?: RefObject<HTMLElement | null>;
  onClose: () => void;
  onDeleted: (projectId: string, title: string, workspaceId: string) => void;
}

/**
 * Explicit accessible confirmation modal required before DELETE /api/projects/[id].
 * Focuses Cancel first so accidental Enter presses never delete a showcase.
 */
export function DeleteProjectModal({
  project,
  returnFocusRef,
  onClose,
  onDeleted,
}: DeleteProjectModalProps) {
  const dialogRef = useRef<HTMLDivElement | null>(null);
  const cancelButtonRef = useRef<HTMLButtonElement | null>(null);
  const unmountedRef = useRef(false);
  const [deleting, setDeleting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const open = project !== null;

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
  }, [open, project?.id]);

  if (!project) {
    return null;
  }

  async function handleConfirmDelete() {
    if (!project || deleting) {
      return;
    }

    const target = project;
    setDeleting(true);
    setErrorMessage(null);

    try {
      const res = await fetch(
        `/api/projects/${encodeURIComponent(target.id)}`,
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
          "Unable to delete this showcase right now.",
        );
        if (unmountedRef.current) {
          return;
        }
        setErrorMessage(err.message);
        return;
      }

      onDeleted(target.id, target.title, target.workspaceId);
    } catch {
      if (!unmountedRef.current) {
        setErrorMessage("Network error while deleting showcase. Please retry.");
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
        aria-labelledby="delete-project-heading"
        aria-describedby="delete-project-warning"
        className="w-full max-w-md overflow-hidden rounded-lg border border-line-hairline bg-paper-elevated shadow-lifted"
      >
        <div className="flex items-start justify-between gap-4 border-b border-line-hairline px-5 py-4">
          <h2
            id="delete-project-heading"
            className="font-display text-lg font-bold text-ink-primary"
          >
            Delete showcase
          </h2>
          <button
            type="button"
            disabled={deleting}
            onClick={onClose}
            aria-label="Close delete confirmation"
            className="inline-flex min-h-11 min-w-11 shrink-0 items-center justify-center rounded-md border border-line-hairline bg-paper-elevated text-ink-primary transition-colors duration-150 ease-editorial hover:bg-paper-subtle focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-aizome"
          >
            <X className="h-5 w-5" aria-hidden="true" />
          </button>
        </div>

        <div className="space-y-4 px-5 py-5">
          {errorMessage ? (
            <div
              role="alert"
              className="rounded-md border border-status-danger bg-status-danger-soft px-4 py-3 text-sm font-medium text-status-danger"
            >
              {errorMessage}
            </div>
          ) : null}

          <p
            id="delete-project-warning"
            className="min-w-0 break-words [overflow-wrap:anywhere] text-sm leading-relaxed text-ink-secondary"
          >
            Permanently delete{" "}
            <strong className="font-semibold text-ink-primary">
              {project.title}
            </strong>{" "}
            (
            <code className="break-all font-mono text-xs text-ink-primary">
              /s/{project.slug}
            </code>
            )? All scenes, characters, immutable release snapshots, custom
            domains, analytics events, and captured leads for this showcase will
            be removed immediately and cannot be undone.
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
