import Button from "./Button";

interface PagerProps {
  page: number;
  totalPages: number;
  total: number;
  /** What is being counted, e.g. "users". */
  noun: string;
  onChange: (page: number) => void;
  disabled?: boolean;
}

/** Previous / Next controls with a "Page 2 of 5 · 93 users" summary. Renders nothing for an empty list. */
export default function Pager({ page, totalPages, total, noun, onChange, disabled }: PagerProps) {
  if (total === 0) return null;
  const pages = Math.max(1, totalPages);
  return (
    <nav aria-label={`${noun} pages`} className="mt-4 flex flex-wrap items-center justify-between gap-3">
      <p className="text-sm text-ink-soft" aria-live="polite">
        Page {page} of {pages} · {total} {noun}
      </p>
      <div className="flex gap-2">
        <Button size="sm" variant="outline" disabled={disabled || page <= 1} onClick={() => onChange(page - 1)}>
          Previous
        </Button>
        <Button size="sm" variant="outline" disabled={disabled || page >= pages} onClick={() => onChange(page + 1)}>
          Next
        </Button>
      </div>
    </nav>
  );
}
