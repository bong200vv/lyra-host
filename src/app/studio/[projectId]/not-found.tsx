import Link from "next/link";
import { FileQuestion } from "lucide-react";
import { buttonClasses } from "@/components/ui/Button";
import { SiteFooter } from "@/components/ui/SiteFooter";
import { SiteHeader } from "@/components/ui/SiteHeader";

export default function StudioProjectNotFound() {
  return (
    <div className="flex min-h-screen flex-col bg-paper-ground">
      <SiteHeader />
      <main id="main-content" className="flex-1">
        <section className="mx-auto max-w-xl px-4 py-16 sm:px-6">
          <div className="min-w-0 rounded-lg border border-line-hairline bg-paper-elevated p-6 shadow-sheet sm:p-8">
            <div className="flex min-w-0 items-center gap-3">
              <FileQuestion
                className="h-6 w-6 shrink-0 text-aizome"
                aria-hidden="true"
              />
              <h1 className="min-w-0 break-words font-display text-2xl font-bold tracking-[-0.02em] text-ink-primary">
                Studio project not found
              </h1>
            </div>

            <p className="mt-3 min-w-0 break-words [overflow-wrap:anywhere] text-base leading-relaxed text-ink-secondary">
              The requested project could not be found. It may have been removed
              or the link may contain an outdated project identifier.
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
      </main>
      <SiteFooter />
    </div>
  );
}
