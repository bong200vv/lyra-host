export default function DashboardLoading() {
  return (
    <div className="flex min-h-screen flex-col bg-paper-ground text-ink-primary">
      <div className="h-16 border-b border-line-hairline bg-paper-elevated" />

      <main
        id="main-content"
        className="mx-auto w-full max-w-6xl flex-1 px-4 py-8 sm:px-6 lg:px-8"
      >
        <div role="status" aria-live="polite" className="space-y-6">
          <div className="space-y-2">
            <p className="font-display text-2xl font-bold text-ink-primary">
              Loading creator dashboard...
            </p>
            <p className="text-sm text-ink-secondary">
              Fetching workspace quotas, projects, and release counters.
            </p>
          </div>

          <div className="h-24 rounded-lg border border-line-hairline bg-paper-subtle" />

          <div className="grid grid-cols-1 gap-6 md:grid-cols-2 lg:grid-cols-3">
            <div className="h-64 rounded-lg border border-line-hairline bg-paper-subtle" />
            <div className="h-64 rounded-lg border border-line-hairline bg-paper-subtle" />
            <div className="h-64 rounded-lg border border-line-hairline bg-paper-subtle" />
          </div>
        </div>
      </main>
    </div>
  );
}
