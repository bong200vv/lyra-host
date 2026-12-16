import Link from "next/link";
import { buttonClasses } from "@/components/ui/Button";

export interface QuotaPausedViewProps {
  reason: "project_paused" | "quota_exceeded";
}

export function QuotaPausedView({ reason }: QuotaPausedViewProps) {
  const heading =
    reason === "quota_exceeded"
      ? "Showcase temporarily paused"
      : "Showcase paused by creator";

  const description =
    reason === "quota_exceeded"
      ? "This showcase has reached its workspace monthly visit quota. It will resume automatically at the next billing cycle or after the creator upgrades their plan."
      : "This hosted showcase is currently paused by its workspace and is not accepting public visits right now.";

  return (
    <div className="flex min-h-screen flex-col items-center justify-center bg-stage-ground px-4 py-12">
      <main id="main-content" className="w-full max-w-md">
        <section
          aria-labelledby="paused-heading"
          className="rounded-lg border border-line-hairline bg-paper-elevated p-6 text-ink-primary shadow-stage sm:p-8"
        >
          <h1
            id="paused-heading"
            className="font-display text-2xl font-bold tracking-[-0.02em] text-ink-primary"
          >
            {heading}
          </h1>

          <p className="mt-3 max-w-[65ch] text-sm leading-relaxed text-ink-secondary">
            {description}
          </p>

          <div className="mt-6 flex flex-wrap items-center gap-3">
            <Link href="/" className={buttonClasses({ variant: "primary" })}>
              Return to lyra.host
            </Link>
            {/* Plain anchor prevents M3 Next.js Link prefetch 404 before M4 builds /pricing */}
            <a
              href="/pricing"
              className={buttonClasses({ variant: "secondary" })}
            >
              View plans
            </a>
          </div>
        </section>
      </main>
    </div>
  );
}
