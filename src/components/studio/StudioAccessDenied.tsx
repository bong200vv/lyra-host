import Link from "next/link";
import { ShieldAlert } from "lucide-react";
import { buttonClasses } from "@/components/ui/Button";

/**
 * Clean 403 UI rendered when an authenticated user requests a project in a workspace
 * they do not belong to. Intentionally reveals zero project metadata.
 */
export function StudioAccessDenied() {
  return (
    <section className="mx-auto max-w-xl px-4 py-16 sm:px-6">
      <div className="min-w-0 rounded-lg border border-line-hairline bg-paper-elevated p-6 shadow-sheet sm:p-8">
        <div className="flex min-w-0 items-center gap-3">
          <ShieldAlert
            className="h-6 w-6 shrink-0 text-status-danger"
            aria-hidden="true"
          />
          <h1 className="min-w-0 break-words font-display text-2xl font-bold tracking-[-0.02em] text-ink-primary">
            Workspace access required
          </h1>
        </div>

        <p className="mt-3 min-w-0 break-words [overflow-wrap:anywhere] text-base leading-relaxed text-ink-secondary">
          Your signed-in account does not have permission to open this studio
          project. Switch to an authorized workspace or open one of your own
          projects instead.
        </p>

        <div className="mt-6 flex flex-wrap items-center gap-3">
          <Link
            href="/studio"
            className={buttonClasses({ variant: "primary", size: "md" })}
          >
            Open your Studio
          </Link>
          <Link
            href="/"
            className={buttonClasses({ variant: "secondary", size: "md" })}
          >
            Return home
          </Link>
        </div>
      </div>
    </section>
  );
}
