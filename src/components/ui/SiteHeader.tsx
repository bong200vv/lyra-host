import { getCurrentSession } from "@/lib/auth/session";
import { SiteHeaderNav } from "./SiteHeaderNav";

export async function SiteHeader() {
  let user = null;
  try {
    const session = await getCurrentSession();
    user = session?.user ?? null;
  } catch {
    user = null;
  }

  return (
    <>
      <a
        href="#main-content"
        className="fixed left-4 top-4 z-50 -translate-y-24 rounded-md bg-aizome px-4 py-2 text-sm font-semibold text-paper-elevated transition-transform duration-150 ease-editorial focus:translate-y-0 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-aizome"
      >
        Skip to main content
      </a>
      <header className="sticky top-0 z-30 border-b border-line-hairline bg-paper-elevated">
        <SiteHeaderNav user={user} />
      </header>
    </>
  );
}
