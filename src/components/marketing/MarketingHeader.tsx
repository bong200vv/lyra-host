import { getCurrentSession } from "@/lib/auth/session";
import {
  MarketingHeaderNav,
  type MarketingHeaderNavUser,
} from "./MarketingHeaderNav";

export interface MarketingHeaderProps {
  theme?: "paper" | "stage";
  activePath?: string;
}

export async function MarketingHeader({
  theme = "paper",
  activePath = "",
}: MarketingHeaderProps) {
  let user: MarketingHeaderNavUser | null = null;
  try {
    const session = await getCurrentSession();
    user = session ? { handle: session.user.handle } : null;
  } catch {
    user = null;
  }

  const isStage = theme === "stage";

  return (
    <>
      <a
        href="#main-content"
        className={[
          "fixed left-4 top-4 z-50 -translate-y-24 rounded-md px-4 py-2 text-sm font-semibold transition-transform duration-150 ease-editorial focus:translate-y-0 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2",
          isStage
            ? "bg-stage-ink text-stage-ground focus-visible:outline-stage-ink"
            : "bg-aizome text-paper-elevated focus-visible:outline-aizome",
        ].join(" ")}
      >
        Skip to main content
      </a>
      <header
        className={[
          "sticky top-0 z-30 border-b",
          isStage
            ? "border-stage-border bg-stage-surface text-stage-ink"
            : "border-line-hairline bg-paper-elevated text-ink-primary",
        ].join(" ")}
      >
        <MarketingHeaderNav user={user} theme={theme} activePath={activePath} />
      </header>
    </>
  );
}
