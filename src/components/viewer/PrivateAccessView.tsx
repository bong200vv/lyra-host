import Link from "next/link";
import { buttonClasses } from "@/components/ui/Button";

export interface PrivateAccessViewProps {
  slug: string;
}

export function PrivateAccessView({ slug }: PrivateAccessViewProps) {
  const loginHref = `/login?next=${encodeURIComponent(`/s/${slug}`)}`;

  return (
    <div className="flex min-h-screen flex-col items-center justify-center bg-stage-ground px-4 py-12">
      <main id="main-content" className="w-full max-w-md">
        <section
          aria-labelledby="private-heading"
          className="rounded-lg border border-line-hairline bg-paper-elevated p-6 text-ink-primary shadow-stage sm:p-8"
        >
          <h1
            id="private-heading"
            className="font-display text-2xl font-bold tracking-[-0.02em] text-ink-primary"
          >
            Private showcase
          </h1>

          <p className="mt-3 max-w-[65ch] text-sm leading-relaxed text-ink-secondary">
            This showcase is restricted to authorized workspace members. Sign in
            with an invited account to continue.
          </p>

          <div className="mt-6 flex flex-wrap items-center gap-3">
            <Link
              href={loginHref}
              className={buttonClasses({ variant: "primary" })}
            >
              Sign in
            </Link>
            <Link href="/" className={buttonClasses({ variant: "secondary" })}>
              Return to lyra.host
            </Link>
          </div>
        </section>
      </main>
    </div>
  );
}
