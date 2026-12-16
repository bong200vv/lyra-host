import Link from "next/link";
import { buttonClasses } from "@/components/ui/Button";

export default function HostedShowcaseNotFound() {
  return (
    <div className="flex min-h-screen flex-col items-center justify-center bg-stage-ground px-4 py-12">
      <main id="main-content" className="w-full max-w-xl">
        <section
          aria-labelledby="not-found-heading"
          className="rounded-lg border border-line-hairline bg-paper-elevated p-6 text-ink-primary shadow-stage sm:p-8"
        >
          <h1
            id="not-found-heading"
            className="font-display text-2xl font-bold tracking-[-0.02em] text-ink-primary"
          >
            Showcase not found
          </h1>

          <p className="mt-3 max-w-[65ch] text-sm leading-relaxed text-ink-secondary">
            This hosted URL does not match an active published release. Check
            the link address or return to Lyra to create your own interactive
            anime showcase.
          </p>

          <div className="mt-6 flex flex-wrap items-center gap-3">
            <Link href="/" className={buttonClasses({ variant: "primary" })}>
              Return to lyra.host
            </Link>
            <Link
              href="/signup"
              className={buttonClasses({ variant: "secondary" })}
            >
              Start creating
            </Link>
          </div>
        </section>
      </main>
    </div>
  );
}
