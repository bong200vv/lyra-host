"use client";

import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type FormEvent,
  type RefObject,
} from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { X } from "lucide-react";
import { FallbackArtworkImage } from "@/components/anime/FallbackArtworkImage";
import {
  FORMAT_OPTIONS,
  VISIBILITY_OPTIONS,
  WORLD_PACK_CATALOG,
} from "@/components/studio/types";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import {
  getWorldBackdropMediaUrls,
  renderWorldBackdropSvg,
  svgToDataUri,
  WORLD_PACK_HERO_TIME,
} from "@/lib/anime-art";
import type {
  PlanConfig,
  ProjectFormat,
  Visibility,
  WorldPack,
} from "@/lib/types";
import {
  DASHBOARD_CONTROL_CLASSES,
  readApiError,
  reconcileVisibilityForPlan,
} from "./types";
import { useDialogFocusTrap } from "./useDialogFocusTrap";

export interface NewShowcaseModalProps {
  open: boolean;
  workspaceId: string;
  workspaceName: string;
  planConfig: PlanConfig;
  hostBaseDomain: string;
  returnFocusRef?: RefObject<HTMLElement | null>;
  onClose: () => void;
}

export function NewShowcaseModal({
  open,
  workspaceId,
  workspaceName,
  planConfig,
  hostBaseDomain,
  returnFocusRef,
  onClose,
}: NewShowcaseModalProps) {
  const router = useRouter();
  const dialogRef = useRef<HTMLDivElement | null>(null);
  const titleInputRef = useRef<HTMLInputElement | null>(null);

  const [title, setTitle] = useState("");
  const [slug, setSlug] = useState("");
  const [format, setFormat] = useState<ProjectFormat>("visual_novel");
  const [worldPack, setWorldPack] = useState<WorldPack>("kyoto_shrine");
  const [tagline, setTagline] = useState("");
  const [visibility, setVisibility] = useState<Visibility>("public");
  const [accessPassword, setAccessPassword] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [quotaReached, setQuotaReached] = useState(false);

  useDialogFocusTrap({
    open,
    dialogRef,
    initialFocusRef: titleInputRef,
    returnFocusRef,
    onClose: () => {
      if (!submitting) {
        onClose();
      }
    },
  });

  const prevWorkspaceIdRef = useRef(workspaceId);

  useEffect(() => {
    if (open) {
      setErrorMessage(null);
      setQuotaReached(false);
    }
  }, [open]);

  useEffect(() => {
    if (prevWorkspaceIdRef.current !== workspaceId) {
      prevWorkspaceIdRef.current = workspaceId;
      setVisibility("public");
      setAccessPassword("");
      return;
    }

    const reconciled = reconcileVisibilityForPlan(
      visibility,
      planConfig.privateVisibility,
    );
    if (reconciled !== visibility) {
      setVisibility(reconciled);
      setAccessPassword("");
    }
  }, [workspaceId, planConfig.privateVisibility, visibility]);

  const effectiveVisibility = reconcileVisibilityForPlan(
    visibility,
    planConfig.privateVisibility,
  );

  const selectedPackMeta =
    WORLD_PACK_CATALOG.find((item) => item.id === worldPack) ??
    WORLD_PACK_CATALOG[0];

  const heroTime = WORLD_PACK_HERO_TIME[worldPack] ?? "dusk";

  const previewUri = useMemo(
    () =>
      svgToDataUri(
        renderWorldBackdropSvg(
          worldPack,
          heroTime,
          selectedPackMeta?.defaultAccent ?? "#c50516",
          { idPrefix: "newproj" },
        ),
      ),
    [worldPack, heroTime, selectedPackMeta],
  );
  const previewWebpUrl = getWorldBackdropMediaUrls(worldPack, heroTime).thumbUrl;

  if (!open) {
    return null;
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (submitting) {
      return;
    }

    const trimmedTitle = title.trim();
    if (!trimmedTitle) {
      setErrorMessage("Enter a title for your new showcase.");
      return;
    }

    if (
      effectiveVisibility === "password" &&
      accessPassword.trim().length < 4
    ) {
      setErrorMessage(
        "Enter an access password of at least 4 characters for password-protected visibility.",
      );
      return;
    }

    setSubmitting(true);
    setErrorMessage(null);
    setQuotaReached(false);

    try {
      const payload: Record<string, unknown> = {
        workspaceId,
        title: trimmedTitle,
        format,
        coverWorldPack: worldPack,
        coverAccent: selectedPackMeta?.defaultAccent ?? "#c50516",
        tagline: tagline.trim(),
        visibility: effectiveVisibility,
        seedStarter: true,
      };
      if (slug.trim()) {
        payload.slug = slug.trim().toLowerCase();
      }
      if (effectiveVisibility === "password") {
        payload.accessPassword = accessPassword;
      }

      const res = await fetch("/api/projects", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });

      if (!res.ok) {
        const err = await readApiError(
          res,
          "Unable to create showcase right now.",
        );
        setQuotaReached(
          err.status === 402 || err.code === "PROJECT_QUOTA_EXCEEDED",
        );
        setErrorMessage(err.message);
        return;
      }

      const data = (await res.json()) as { project?: { id?: string } };
      if (!data.project?.id) {
        setErrorMessage("Showcase was created, but no project ID was returned.");
        return;
      }

      onClose();
      router.push(`/studio/${data.project.id}`);
      router.refresh();
    } catch {
      setErrorMessage("Network error while creating showcase. Please retry.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-ink-primary/50 p-4"
      onClick={(event) => {
        if (event.target === event.currentTarget && !submitting) {
          onClose();
        }
      }}
    >
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="new-showcase-heading"
        className="flex max-h-[90vh] w-full max-w-xl flex-col overflow-hidden rounded-lg border border-line-hairline bg-paper-elevated shadow-lifted"
      >
        <div className="flex items-start justify-between gap-4 border-b border-line-hairline px-5 py-4">
          <div className="min-w-0">
            <h2
              id="new-showcase-heading"
              className="font-display text-lg font-bold text-ink-primary"
            >
              Create new showcase
            </h2>
            <p className="mt-1 min-w-0 break-words [overflow-wrap:anywhere] text-xs text-ink-secondary">
              Creating inside {workspaceName} ({planConfig.name} plan)
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={submitting}
            aria-label="Close modal"
            className="inline-flex min-h-11 min-w-11 shrink-0 items-center justify-center rounded-md border border-line-hairline bg-paper-elevated text-ink-primary transition-colors duration-150 ease-editorial hover:bg-paper-subtle focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-aizome"
          >
            <X className="h-5 w-5" aria-hidden="true" />
          </button>
        </div>

        <form
          onSubmit={handleSubmit}
          className="flex-1 space-y-4 overflow-y-auto px-5 py-5"
        >
          {errorMessage ? (
            <div
              role="alert"
              className="rounded-md border border-status-danger bg-status-danger-soft px-4 py-3 text-sm font-medium text-status-danger"
            >
              <p className="min-w-0 break-words [overflow-wrap:anywhere]">
                {errorMessage}
              </p>
              {quotaReached ? (
                <p className="mt-2">
                  <Link
                    href={`/settings?tab=billing&workspace=${encodeURIComponent(workspaceId)}`}
                    className="font-semibold text-status-danger underline underline-offset-4"
                  >
                    Upgrade plan in Settings
                  </Link>
                </p>
              ) : null}
            </div>
          ) : null}

          <Input
            ref={titleInputRef}
            label="Showcase title"
            required
            maxLength={120}
            value={title}
            onChange={(event) => setTitle(event.target.value)}
            placeholder="Example: Lanterns Over Higashiyama"
          />

          <Input
            label="Hosted slug (optional)"
            prefix={`${hostBaseDomain}/s/`}
            maxLength={48}
            value={slug}
            onChange={(event) => setSlug(event.target.value)}
            placeholder="lanterns-higashiyama"
            helperText="Leave blank to generate a clean slug from the title."
          />

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div className="min-w-0">
              <label
                htmlFor="new-showcase-format"
                className="mb-1.5 block text-sm font-semibold text-ink-primary"
              >
                Format
              </label>
              <select
                id="new-showcase-format"
                value={format}
                onChange={(event) =>
                  setFormat(event.target.value as ProjectFormat)
                }
                className={DASHBOARD_CONTROL_CLASSES}
              >
                {FORMAT_OPTIONS.map((opt) => (
                  <option key={opt.id} value={opt.id}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </div>

            <div className="min-w-0">
              <label
                htmlFor="new-showcase-world"
                className="mb-1.5 block text-sm font-semibold text-ink-primary"
              >
                Opening world backdrop
              </label>
              <select
                id="new-showcase-world"
                value={worldPack}
                onChange={(event) =>
                  setWorldPack(event.target.value as WorldPack)
                }
                className={DASHBOARD_CONTROL_CLASSES}
              >
                {WORLD_PACK_CATALOG.map((pack) => (
                  <option key={pack.id} value={pack.id}>
                    {pack.label}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="overflow-hidden rounded-md bg-stage-ground">
            <div className="aspect-[16/9] w-full">
              <FallbackArtworkImage
                primarySrc={previewWebpUrl}
                fallbackSrc={previewUri}
                alt={`${selectedPackMeta?.label ?? "World"} preview`}
                width={640}
                height={360}
                className="h-full w-full object-cover"
              />
            </div>
          </div>

          <Input
            label="Tagline (optional)"
            maxLength={240}
            value={tagline}
            onChange={(event) => setTagline(event.target.value)}
            placeholder="Short synopsis shown on Explore and creator profiles"
          />

          <div className="min-w-0">
            <label
              htmlFor="new-showcase-visibility"
              className="mb-1.5 block text-sm font-semibold text-ink-primary"
            >
              Visibility
            </label>
            <select
              id="new-showcase-visibility"
              value={effectiveVisibility}
              onChange={(event) =>
                setVisibility(event.target.value as Visibility)
              }
              className={DASHBOARD_CONTROL_CLASSES}
            >
              {VISIBILITY_OPTIONS.map((opt) => {
                const blocked =
                  opt.requiresPaid && !planConfig.privateVisibility;
                return (
                  <option key={opt.id} value={opt.id} disabled={blocked}>
                    {opt.label}
                    {blocked ? " (Creator+)" : ""}
                  </option>
                );
              })}
            </select>
          </div>

          {effectiveVisibility === "password" ? (
            <Input
              label="Access password"
              type="password"
              required
              minLength={4}
              maxLength={128}
              value={accessPassword}
              onChange={(event) => setAccessPassword(event.target.value)}
              placeholder="Minimum 4 characters"
            />
          ) : null}

          <div className="flex flex-wrap items-center justify-end gap-2.5 border-t border-line-hairline pt-4">
            <Button
              variant="secondary"
              size="md"
              disabled={submitting}
              onClick={onClose}
            >
              Cancel
            </Button>
            <Button
              type="submit"
              variant="primary"
              size="md"
              loading={submitting}
            >
              Create &amp; open Studio
            </Button>
          </div>
        </form>
      </div>
    </div>
  );
}
