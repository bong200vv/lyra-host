"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Menu, X } from "lucide-react";
import { clearWorkspaceBillingCache } from "@/components/dashboard/billing-sync";
import { Button, buttonClasses } from "@/components/ui/Button";

export interface MarketingHeaderNavUser {
  handle: string;
}

export interface MarketingHeaderNavProps {
  user: MarketingHeaderNavUser | null;
  theme?: "paper" | "stage";
  activePath?: string;
}

const PUBLIC_NAV_LINKS = [
  { href: "/explore", label: "Explore" },
  { href: "/pricing", label: "Pricing" },
  { href: "/docs", label: "Docs" },
] as const;

const AUTH_NAV_LINKS = [
  { href: "/dashboard", label: "Dashboard" },
  { href: "/studio", label: "Studio" },
  { href: "/settings", label: "Settings" },
] as const;

export function MarketingHeaderNav({
  user,
  theme = "paper",
  activePath = "",
}: MarketingHeaderNavProps) {
  const router = useRouter();
  const [menuOpen, setMenuOpen] = useState(false);
  const [signingOut, setSigningOut] = useState(false);
  const menuToggleRef = useRef<HTMLButtonElement | null>(null);

  const isStage = theme === "stage";
  const navLinks = user
    ? [...PUBLIC_NAV_LINKS, ...AUTH_NAV_LINKS]
    : [...PUBLIC_NAV_LINKS];

  useEffect(() => {
    if (!menuOpen) {
      return;
    }

    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") {
        event.preventDefault();
        setMenuOpen(false);
        menuToggleRef.current?.focus();
      }
    }

    window.addEventListener("keydown", handleKeyDown);
    return () => {
      window.removeEventListener("keydown", handleKeyDown);
    };
  }, [menuOpen]);

  async function handleSignOut() {
    setSigningOut(true);
    try {
      await fetch("/api/auth/logout", { method: "POST" });
      clearWorkspaceBillingCache();
      setMenuOpen(false);
      router.push("/");
      router.refresh();
    } finally {
      setSigningOut(false);
    }
  }

  const focusClass = isStage
    ? "focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-stage-ink"
    : "focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-aizome";

  function linkClasses(href: string, mobile = false): string {
    const isActive =
      activePath === href ||
      (href !== "/" && activePath.startsWith(`${href}/`));

    if (mobile) {
      return [
        "inline-flex min-h-11 items-center rounded-md px-3 text-base font-medium transition-colors duration-150 ease-editorial",
        focusClass,
        isStage
          ? isActive
            ? "bg-stage-ground text-stage-ink underline decoration-vermilion decoration-2 underline-offset-4"
            : "text-stage-ink hover:bg-stage-ground"
          : isActive
            ? "bg-paper-subtle text-ink-primary underline decoration-vermilion decoration-2 underline-offset-4"
            : "text-ink-primary hover:bg-paper-subtle",
      ].join(" ");
    }

    return [
      "inline-flex min-h-11 items-center rounded-md px-3 text-sm font-medium transition-colors duration-150 ease-editorial",
      focusClass,
      isStage
        ? isActive
          ? "bg-stage-ground text-stage-ink underline decoration-vermilion decoration-2 underline-offset-4"
          : "text-stage-muted hover:bg-stage-ground hover:text-stage-ink"
        : isActive
          ? "bg-paper-subtle text-ink-primary underline decoration-vermilion decoration-2 underline-offset-4"
          : "text-ink-secondary hover:bg-paper-subtle hover:text-ink-primary",
    ].join(" ");
  }

  const stageSecondaryBtn = [
    "inline-flex min-h-10 items-center justify-center gap-2 rounded-md border border-stage-border bg-stage-ground px-3.5 py-2 text-sm font-semibold text-stage-ink",
    "transition-colors duration-150 ease-editorial hover:border-stage-ink hover:bg-stage-surface",
    focusClass,
  ].join(" ");

  const stagePrimaryBtn = [
    "inline-flex min-h-10 items-center justify-center gap-2 rounded-md border border-transparent bg-vermilion px-3.5 py-2 text-sm font-semibold text-paper-elevated",
    "transition-colors duration-150 ease-editorial hover:bg-vermilion-hover",
    focusClass,
  ].join(" ");

  const stageGhostLink = [
    "inline-flex min-h-10 items-center justify-center rounded-md border border-transparent px-3.5 py-2 text-sm font-semibold text-stage-ink",
    "transition-colors duration-150 ease-editorial hover:bg-stage-ground",
    focusClass,
  ].join(" ");

  return (
    <>
      <div className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-4 px-4 sm:px-6 lg:px-8">
        <Link
          href="/"
          className={[
            "inline-flex min-h-11 shrink-0 items-center gap-2.5 rounded-md",
            isStage ? "text-stage-ink" : "text-ink-primary",
            focusClass,
          ].join(" ")}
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
          <span
            className={[
              "font-display text-lg font-bold tracking-[-0.02em]",
              isStage ? "text-stage-ink" : "text-ink-primary",
            ].join(" ")}
          >
            lyra.host
          </span>
        </Link>

        <nav
          aria-label="Primary navigation"
          className="hidden min-w-0 items-center gap-1 md:flex"
        >
          {navLinks.map((item) => {
            const isCurrent =
              activePath === item.href ||
              activePath.startsWith(`${item.href}/`);
            return (
              <Link
                key={item.href}
                href={item.href}
                aria-current={isCurrent ? "page" : undefined}
                className={linkClasses(item.href, false)}
              >
                {item.label}
              </Link>
            );
          })}
        </nav>

        <div className="hidden min-w-0 shrink-0 items-center gap-2 md:flex">
          {user ? (
            <>
              <Link
                href={`/@${encodeURIComponent(user.handle)}`}
                title={`@${user.handle}`}
                className={[
                  "inline-flex min-h-10 max-w-[11rem] items-center rounded-md px-2.5 font-mono text-sm transition-colors duration-150 ease-editorial",
                  isStage
                    ? "text-stage-ink hover:bg-stage-ground"
                    : "text-ink-primary hover:bg-paper-subtle",
                  focusClass,
                ].join(" ")}
              >
                <span className="truncate">@{user.handle}</span>
              </Link>
              {isStage ? (
                <button
                  type="button"
                  disabled={signingOut}
                  onClick={handleSignOut}
                  className={stageSecondaryBtn}
                >
                  {signingOut ? "Signing out..." : "Sign out"}
                </button>
              ) : (
                <Button
                  variant="secondary"
                  size="sm"
                  loading={signingOut}
                  onClick={handleSignOut}
                >
                  Sign out
                </Button>
              )}
            </>
          ) : (
            <>
              <Link
                href="/login"
                className={
                  isStage
                    ? stageGhostLink
                    : buttonClasses({ variant: "ghost", size: "sm" })
                }
              >
                Sign in
              </Link>
              <Link
                href="/signup"
                className={
                  isStage
                    ? stagePrimaryBtn
                    : buttonClasses({ variant: "primary", size: "sm" })
                }
              >
                Start studio
              </Link>
            </>
          )}
        </div>

        <button
          ref={menuToggleRef}
          type="button"
          aria-expanded={menuOpen}
          aria-controls="mobile-nav"
          aria-label={menuOpen ? "Close menu" : "Open menu"}
          onClick={() => setMenuOpen((prev) => !prev)}
          className={[
            "inline-flex min-h-11 min-w-11 items-center justify-center rounded-md border transition-colors duration-150 ease-editorial md:hidden",
            isStage
              ? "border-stage-border bg-stage-ground text-stage-ink hover:bg-stage-surface"
              : "border-line-hairline bg-paper-elevated text-ink-primary hover:bg-paper-subtle",
            focusClass,
          ].join(" ")}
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
          className={[
            "border-t px-4 py-4 md:hidden",
            isStage
              ? "border-stage-border bg-stage-surface"
              : "border-line-hairline bg-paper-elevated",
          ].join(" ")}
        >
          <nav aria-label="Mobile navigation" className="flex flex-col gap-1">
            {navLinks.map((item) => {
              const isCurrent =
                activePath === item.href ||
                activePath.startsWith(`${item.href}/`);
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  aria-current={isCurrent ? "page" : undefined}
                  onClick={() => setMenuOpen(false)}
                  className={linkClasses(item.href, true)}
                >
                  {item.label}
                </Link>
              );
            })}
          </nav>

          <div
            className={[
              "mt-4 flex min-w-0 flex-col gap-2 border-t pt-4",
              isStage ? "border-stage-border" : "border-line-hairline",
            ].join(" ")}
          >
            {user ? (
              <>
                <Link
                  href={`/@${encodeURIComponent(user.handle)}`}
                  onClick={() => setMenuOpen(false)}
                  className={[
                    "min-w-0 max-w-full break-words [overflow-wrap:anywhere] rounded-md px-3 py-2 font-mono text-sm",
                    isStage
                      ? "text-stage-muted hover:bg-stage-ground hover:text-stage-ink"
                      : "text-ink-secondary hover:bg-paper-subtle hover:text-ink-primary",
                    focusClass,
                  ].join(" ")}
                >
                  Signed in as @{user.handle}
                </Link>
                {isStage ? (
                  <button
                    type="button"
                    disabled={signingOut}
                    onClick={handleSignOut}
                    className={`${stageSecondaryBtn} min-h-11 w-full`}
                  >
                    {signingOut ? "Signing out..." : "Sign out"}
                  </button>
                ) : (
                  <Button
                    variant="secondary"
                    size="md"
                    fullWidth
                    loading={signingOut}
                    onClick={handleSignOut}
                  >
                    Sign out
                  </Button>
                )}
              </>
            ) : (
              <>
                <Link
                  href="/login"
                  onClick={() => setMenuOpen(false)}
                  className={
                    isStage
                      ? `${stageSecondaryBtn} min-h-11 w-full`
                      : buttonClasses({
                          variant: "secondary",
                          size: "md",
                          fullWidth: true,
                        })
                  }
                >
                  Sign in
                </Link>
                <Link
                  href="/signup"
                  onClick={() => setMenuOpen(false)}
                  className={
                    isStage
                      ? `${stagePrimaryBtn} min-h-11 w-full`
                      : buttonClasses({
                          variant: "primary",
                          size: "md",
                          fullWidth: true,
                        })
                  }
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
