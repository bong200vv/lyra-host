import Link from "next/link";
import { getCompanyLegalName } from "@/lib/env";
import { formatDbaDisclosure } from "./legal";

export interface MarketingFooterProps {
  theme?: "paper" | "stage";
}

export function MarketingFooter({ theme = "paper" }: MarketingFooterProps) {
  const legalName = getCompanyLegalName();
  const dbaNotice = formatDbaDisclosure(legalName);
  const isStage = theme === "stage";

  const headingClass = [
    "mb-3 text-sm font-semibold",
    isStage ? "text-stage-ink" : "text-ink-primary",
  ].join(" ");

  const linkClass = [
    "inline-block py-1 text-sm transition-colors duration-150 ease-editorial",
    isStage
      ? "text-stage-muted hover:text-stage-ink focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-stage-ink"
      : "text-ink-secondary hover:text-ink-primary focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-aizome",
  ].join(" ");

  return (
    <footer
      className={[
        "mt-16 border-t",
        isStage
          ? "border-stage-border bg-stage-surface text-stage-ink"
          : "border-line-hairline bg-paper-elevated text-ink-primary",
      ].join(" ")}
    >
      <div className="mx-auto max-w-6xl px-4 py-12 sm:px-6 lg:px-8">
        <div className="grid grid-cols-1 gap-8 sm:grid-cols-2 lg:grid-cols-4">
          <div className="min-w-0">
            <p
              className={[
                "font-display text-lg font-bold tracking-[-0.02em]",
                isStage ? "text-stage-ink" : "text-ink-primary",
              ].join(" ")}
            >
              lyra.host
            </p>
            <p
              className={[
                "mt-2 max-w-[32ch] text-sm leading-relaxed",
                isStage ? "text-stage-muted" : "text-ink-secondary",
              ].join(" ")}
            >
              Interactive anime visual novel, character codex, storyboard, and
              world atlas studio with instant .host publishing.
            </p>
          </div>

          <nav aria-labelledby="footer-product">
            <p id="footer-product" className={headingClass}>
              Product
            </p>
            <ul className="space-y-1.5">
              <li>
                <Link href="/explore" className={linkClass}>
                  Explore
                </Link>
              </li>
              <li>
                <Link href="/pricing" className={linkClass}>
                  Pricing
                </Link>
              </li>
              <li>
                <Link href="/dashboard" className={linkClass}>
                  Dashboard
                </Link>
              </li>
              <li>
                <Link href="/studio" className={linkClass}>
                  Studio
                </Link>
              </li>
            </ul>
          </nav>

          <nav aria-labelledby="footer-resources">
            <p id="footer-resources" className={headingClass}>
              Resources
            </p>
            <ul className="space-y-1.5">
              <li>
                <Link href="/docs" className={linkClass}>
                  Documentation
                </Link>
              </li>
              <li>
                <Link href="/about" className={linkClass}>
                  About Lyra
                </Link>
              </li>
              <li>
                <a href="/api/health" className={linkClass}>
                  System health
                </a>
              </li>
              <li>
                <a href="/llms.txt" className={linkClass}>
                  LLMs directory
                </a>
              </li>
            </ul>
          </nav>

          <nav aria-labelledby="footer-legal">
            <p id="footer-legal" className={headingClass}>
              Legal &amp; Trust
            </p>
            <ul className="space-y-1.5">
              <li>
                <Link href="/security" className={linkClass}>
                  Security
                </Link>
              </li>
              <li>
                <Link href="/privacy" className={linkClass}>
                  Privacy Policy
                </Link>
              </li>
              <li>
                <Link href="/terms" className={linkClass}>
                  Terms of Service
                </Link>
              </li>
            </ul>
          </nav>
        </div>

        <div
          className={[
            "mt-10 flex flex-col gap-2 border-t pt-6 text-xs sm:flex-row sm:items-center sm:justify-between",
            isStage
              ? "border-stage-border text-stage-muted"
              : "border-line-hairline text-ink-secondary",
          ].join(" ")}
        >
          <p>© 2026 lyra.host. All rights reserved.</p>
          <p className="min-w-0 break-words [overflow-wrap:anywhere]">
            {dbaNotice}
          </p>
        </div>
      </div>
    </footer>
  );
}
