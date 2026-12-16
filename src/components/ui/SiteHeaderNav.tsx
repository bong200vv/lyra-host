"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Menu, X } from "lucide-react";
import type { PublicUser } from "@/lib/types";
import { Button, buttonClasses } from "./Button";

export interface SiteHeaderNavProps {
  user: PublicUser | null;
}

const NAV_LINKS = [
  { href: "/#showcases", label: "Showcases" },
  { href: "/#formats", label: "Studio" },
  { href: "/api/health", label: "Status" },
] as const;

export function SiteHeaderNav({ user }: SiteHeaderNavProps) {
  const router = useRouter();
  const [menuOpen, setMenuOpen] = useState(false);
  const [signingOut, setSigningOut] = useState(false);

  async function handleSignOut() {
    setSigningOut(true);
    try {
      await fetch("/api/auth/logout", { method: "POST" });
      setMenuOpen(false);
      router.push("/");
      router.refresh();
    } finally {
      setSigningOut(false);
    }
  }

  return (
    <>
      <div className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-4 px-4 sm:px-6 lg:px-8">
        <Link
          href="/"
          className="inline-flex min-h-11 items-center gap-2.5 text-ink-primary focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-aizome"
        >
          <svg
            width="24"
            height="24"
            viewBox="0 0 24 24"
            fill="none"
            aria-hidden="true"
            className="shrink-0"
          >
            <rect
              x="2.5"
              y="3.5"
              width="19"
              height="17"
              rx="2.5"
              stroke="currentColor"
              strokeWidth="2"
            />
            <path
              d="M6 8.5H18M9 8.5V16.5M15 8.5V16.5"
              stroke="var(--color-vermilion)"
              strokeWidth="2"
              strokeLinecap="round"
            />
          </svg>
          <span className="font-display text-lg font-bold tracking-[-0.02em] text-ink-primary">
            lyra.host
          </span>
        </Link>

        <nav aria-label="Primary navigation" className="hidden items-center gap-1 md:flex">
          {NAV_LINKS.map((item) => (
            <Link
              key={item.href}
              href={item.href}
              className="inline-flex min-h-11 items-center rounded-md px-3 text-sm font-medium text-ink-secondary transition-colors duration-150 ease-editorial hover:bg-paper-subtle hover:text-ink-primary"
            >
              {item.label}
            </Link>
          ))}
        </nav>

        <div className="hidden min-w-0 items-center gap-2 md:flex">
          {user ? (
            <>
              <span
                title={`@${user.handle}`}
                className="inline-flex min-h-11 max-w-[16rem] items-center px-3 font-mono text-sm text-ink-primary"
              >
                <span className="truncate">@{user.handle}</span>
              </span>
              <Button
                variant="secondary"
                size="sm"
                loading={signingOut}
                onClick={handleSignOut}
              >
                Sign out
              </Button>
            </>
          ) : (
            <>
              <Link
                href="/login"
                className={buttonClasses({ variant: "ghost", size: "sm" })}
              >
                Sign in
              </Link>
              <Link
                href="/signup"
                className={buttonClasses({ variant: "primary", size: "sm" })}
              >
                Start studio
              </Link>
            </>
          )}
        </div>

        <button
          type="button"
          aria-expanded={menuOpen}
          aria-controls="mobile-nav"
          aria-label={menuOpen ? "Close menu" : "Open menu"}
          onClick={() => setMenuOpen((prev) => !prev)}
          className="inline-flex min-h-11 min-w-11 items-center justify-center rounded-md border border-line-hairline bg-paper-elevated text-ink-primary hover:bg-paper-subtle md:hidden"
        >
          {menuOpen ? (
            <X className="h-5 w-5" aria-hidden="true" />
          ) : (
            <Menu className="h-5 w-5" aria-hidden="true" />
          )}
        </button>
      </div>

      {menuOpen ? (
        <div
          id="mobile-nav"
          className="border-t border-line-hairline bg-paper-elevated px-4 py-4 md:hidden"
        >
          <nav aria-label="Mobile navigation" className="flex flex-col gap-1">
            {NAV_LINKS.map((item) => (
              <Link
                key={item.href}
                href={item.href}
                onClick={() => setMenuOpen(false)}
                className="inline-flex min-h-11 items-center rounded-md px-3 text-base font-medium text-ink-primary hover:bg-paper-subtle"
              >
                {item.label}
              </Link>
            ))}
          </nav>

          <div className="mt-4 flex min-w-0 flex-col gap-2 border-t border-line-hairline pt-4">
            {user ? (
              <>
                <p className="min-w-0 max-w-full break-words [overflow-wrap:anywhere] px-3 py-1 font-mono text-sm text-ink-secondary">
                  Signed in as @{user.handle}
                </p>
                <Button
                  variant="secondary"
                  size="md"
                  fullWidth
                  loading={signingOut}
                  onClick={handleSignOut}
                >
                  Sign out
                </Button>
              </>
            ) : (
              <>
                <Link
                  href="/login"
                  onClick={() => setMenuOpen(false)}
                  className={buttonClasses({
                    variant: "secondary",
                    size: "md",
                    fullWidth: true,
                  })}
                >
                  Sign in
                </Link>
                <Link
                  href="/signup"
                  onClick={() => setMenuOpen(false)}
                  className={buttonClasses({
                    variant: "primary",
                    size: "md",
                    fullWidth: true,
                  })}
                >
                  Start studio
                </Link>
              </>
            )}
          </div>
        </div>
      ) : null}
    </>
  );
}
