import Link from "next/link";
import { MarketingFooter } from "@/components/marketing/MarketingFooter";
import { MarketingHeader } from "@/components/marketing/MarketingHeader";
import { buttonClasses } from "@/components/ui/Button";

export default function ProjectNotFoundPage() {
  return (
    <div className="flex min-h-screen flex-col overflow-x-clip bg-paper-ground text-ink-primary">
      <MarketingHeader theme="paper" activePath="/dashboard" />

      <main
        id="main-content"
        className="mx-auto flex w-full max-w-3xl flex-1 flex-col justify-center px-4 py-16 sm:px-6 lg:px-8"
      >
        <h1 className="font-display text-3xl font-bold text-ink-primary">
          Showcase not found
        </h1>
        <p className="mt-3 max-w-[60ch] text-base text-ink-secondary">
          This showcase may have been deleted or the project identifier is
          incorrect.
        </p>
        <div className="mt-6">
          <Link
            href="/dashboard"
            className={buttonClasses({ variant: "primary", size: "md" })}
          >
            Return to Creator Dashboard
          </Link>
        </div>
      </main>

      <MarketingFooter theme="paper" />
    </div>
  );
}
