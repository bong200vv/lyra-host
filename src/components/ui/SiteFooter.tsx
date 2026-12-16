import Link from "next/link";
import { getCompanyLegalName } from "@/lib/env";

export function SiteFooter() {
  const legalName = getCompanyLegalName();

  return (
    <footer className="mt-20 border-t border-line-hairline bg-paper-elevated">
      <div className="mx-auto max-w-6xl px-4 py-12 sm:px-6 lg:px-8">
        <div className="grid grid-cols-1 gap-8 sm:grid-cols-2 lg:grid-cols-4">
          <div>
            <p className="font-display text-lg font-bold tracking-[-0.02em] text-ink-primary">
              lyra.host
            </p>
            <p className="mt-2 max-w-[32ch] text-sm text-ink-secondary">
              Interactive anime visual novel, character codex, and kinetic
              storyboard hosting for independent creators and teams.
            </p>
          </div>

          <nav aria-labelledby="footer-product">
            <p
              id="footer-product"
              className="mb-3 text-sm font-semibold text-ink-primary"
            >
              Product
            </p>
            <ul className="space-y-1.5">
              <li>
                <Link
                  href="/#showcases"
                  className="inline-block py-1 text-sm text-ink-secondary hover:text-ink-primary"
                >
                  Published showcases
                </Link>
              </li>
              <li>
                <Link
                  href="/#formats"
                  className="inline-block py-1 text-sm text-ink-secondary hover:text-ink-primary"
                >
                  Studio formats
                </Link>
              </li>
              <li>
                <Link
                  href="/signup"
                  className="inline-block py-1 text-sm text-ink-secondary hover:text-ink-primary"
                >
                  Start studio
                </Link>
              </li>
              <li>
                <Link
                  href="/login"
                  className="inline-block py-1 text-sm text-ink-secondary hover:text-ink-primary"
                >
                  Sign in
                </Link>
              </li>
            </ul>
          </nav>

          <nav aria-labelledby="footer-developers">
            <p
              id="footer-developers"
              className="mb-3 text-sm font-semibold text-ink-primary"
            >
              Platform
            </p>
            <ul className="space-y-1.5">
              <li>
                <Link
                  href="/api/health"
                  className="inline-block py-1 text-sm text-ink-secondary hover:text-ink-primary"
                >
                  System health
                </Link>
              </li>
              <li>
                <Link
                  href="/#hosting"
                  className="inline-block py-1 text-sm text-ink-secondary hover:text-ink-primary"
                >
                  Hosted URLs
                </Link>
              </li>
              <li>
                <Link
                  href="/#workspaces"
                  className="inline-block py-1 text-sm text-ink-secondary hover:text-ink-primary"
                >
                  Workspaces &amp; RBAC
                </Link>
              </li>
            </ul>
          </nav>

          <nav aria-labelledby="footer-account">
            <p
              id="footer-account"
              className="mb-3 text-sm font-semibold text-ink-primary"
            >
              Account
            </p>
            <ul className="space-y-1.5">
              <li>
                <Link
                  href="/signup"
                  className="inline-block py-1 text-sm text-ink-secondary hover:text-ink-primary"
                >
                  Create free workspace
                </Link>
              </li>
              <li>
                <Link
                  href="/login"
                  className="inline-block py-1 text-sm text-ink-secondary hover:text-ink-primary"
                >
                  Creator sign in
                </Link>
              </li>
            </ul>
          </nav>
        </div>

        <div className="mt-10 flex flex-col gap-2 border-t border-line-hairline pt-6 text-xs text-ink-secondary sm:flex-row sm:items-center sm:justify-between">
          <p>© 2026 lyra.host. All rights reserved.</p>
          <p>
            {legalName
              ? `lyra.host is a trade name of ${legalName}.`
              : "Commercial interactive anime creative hosting platform."}
          </p>
        </div>
      </div>
    </footer>
  );
}
