import Link from "next/link";
import { MarketingFooter } from "@/components/marketing/MarketingFooter";
import { MarketingHeader } from "@/components/marketing/MarketingHeader";

export default function CreatorNotFoundPage() {
  return (
    <div className="flex min-h-screen flex-col overflow-x-clip bg-stage-ground text-stage-ink">
      <MarketingHeader theme="stage" />

      <main
        id="main-content"
        className="mx-auto flex w-full max-w-4xl flex-1 flex-col justify-center px-4 py-16 sm:px-6 lg:px-8"
      >
        <h1 className="font-display text-3xl font-extrabold tracking-[-0.025em] text-stage-ink sm:text-4xl">
          Creator not found
        </h1>
        <p className="mt-3 max-w-[60ch] text-base leading-relaxed text-stage-muted">
          No creator account matches that handle on lyra.host. Check the handle
          spelling or browse published community showcases instead.
        </p>

        <div className="mt-8 flex flex-wrap items-center gap-3">
          <Link
            href="/explore"
            className="inline-flex min-h-11 items-center justify-center rounded-md border border-transparent bg-vermilion px-5 py-2.5 text-sm font-semibold text-paper-elevated transition-colors duration-150 ease-editorial hover:bg-vermilion-hover focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-stage-ink"
          >
            Browse Explore
          </Link>
          <Link
            href="/"
            className="inline-flex min-h-11 items-center justify-center rounded-md border border-stage-border bg-stage-surface px-5 py-2.5 text-sm font-semibold text-stage-ink transition-colors duration-150 ease-editorial hover:border-stage-ink focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-stage-ink"
          >
            Return home
          </Link>
        </div>
      </main>

      <MarketingFooter theme="stage" />
    </div>
  );
}
