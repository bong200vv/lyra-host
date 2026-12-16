export default function EmbedShowcaseNotFound() {
  return (
    <main
      id="main-content"
      className="flex min-h-screen w-full items-center justify-center bg-stage-ground p-4 text-stage-ink"
    >
      <section
        aria-labelledby="embed-not-found-heading"
        className="w-full max-w-md rounded-lg border border-stage-border bg-stage-surface p-6 text-center"
      >
        <h1
          id="embed-not-found-heading"
          className="font-display text-xl font-bold text-stage-ink"
        >
          Showcase not found
        </h1>
        <p className="mt-2 text-sm leading-relaxed text-stage-muted">
          This embedded showcase URL does not match an active published release.
        </p>
      </section>
    </main>
  );
}
