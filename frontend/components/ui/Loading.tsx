/** Placeholder bars shown while a page or list loads. Announced once to screen readers. */
export function PageLoading({ label = "Loading" }: { label?: string }) {
  return (
    <div role="status" aria-live="polite" className="mx-auto max-w-3xl space-y-4 px-6 py-16">
      <span className="sr-only">{label}…</span>
      <div className="h-8 w-1/2 animate-pulse rounded-card bg-paper-line/70" />
      <div className="h-24 animate-pulse rounded-card border border-paper-line bg-white" />
      <div className="h-24 animate-pulse rounded-card border border-paper-line bg-white" />
    </div>
  );
}

/** For a card or section that is still fetching its own data. */
export function InlineLoading({ label = "Loading" }: { label?: string }) {
  return (
    <div role="status" aria-live="polite" className="space-y-3">
      <span className="sr-only">{label}…</span>
      <div className="h-4 w-2/3 animate-pulse rounded bg-paper-line/70" />
      <div className="h-4 w-1/2 animate-pulse rounded bg-paper-line/70" />
      <div className="h-4 w-3/4 animate-pulse rounded bg-paper-line/70" />
    </div>
  );
}
