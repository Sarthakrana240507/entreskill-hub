"use client";

import { useEffect, useState } from "react";
import { api, apiErrorMessage } from "@/lib/api";
import { formatDateTime } from "@/lib/format";
import { Card } from "@/components/ui/Card";
import Pager from "@/components/ui/Pager";
import { Select } from "@/components/ui/Input";

interface FeedbackItem {
  id: string;
  subject: string;
  message: string;
  rating?: number | null;
  createdAt: string;
  user: { name: string; email: string };
}

interface Summary {
  total: number;
  averageRating: number | null;
}

function Stars({ value }: { value: number }) {
  return (
    <span className="font-mono text-sm text-marigold" role="img" aria-label={`${value} out of 5`}>
      {"★".repeat(value)}
      <span className="text-paper-line">{"★".repeat(5 - value)}</span>
    </span>
  );
}

export default function AdminFeedbackPage() {
  const [items, setItems] = useState<FeedbackItem[]>([]);
  const [summary, setSummary] = useState<Summary | null>(null);
  const [rating, setRating] = useState("");
  const [page, setPage] = useState(1);
  const [pagination, setPagination] = useState({ page: 1, totalPages: 1, total: 0 });
  const [error, setError] = useState("");
  const [isLoading, setIsLoading] = useState(true);

  useEffect(() => {
    let cancelled = false;
    setIsLoading(true);
    setError("");
    api
      .get("/admin/feedback", { params: { page, limit: 15, ...(rating ? { rating } : {}) } })
      .then((res) => {
        if (cancelled) return;
        setItems(res.data.data.feedback);
        setSummary(res.data.data.summary);
        setPagination(res.data.data.pagination);
      })
      .catch((err) => !cancelled && setError(apiErrorMessage(err, "Could not load feedback.")))
      .finally(() => !cancelled && setIsLoading(false));
    return () => {
      cancelled = true;
    };
  }, [page, rating]);

  return (
    <div>
      <h1 className="font-display text-2xl font-semibold text-ink">User Feedback</h1>
      <p className="mt-1 text-ink-soft">What learners and mentors are telling us.</p>

      {summary && (
        <div className="mt-6 grid max-w-md grid-cols-2 gap-4">
          <Card>
            <p className="font-mono text-3xl font-semibold text-ink">{summary.total}</p>
            <p className="mt-1 text-xs text-ink-soft">Submissions</p>
          </Card>
          <Card>
            <p className="font-mono text-3xl font-semibold text-ink">{summary.averageRating ?? "—"}</p>
            <p className="mt-1 text-xs text-ink-soft">Average rating (of 5)</p>
          </Card>
        </div>
      )}

      <div className="mt-6 max-w-xs">
        <Select aria-label="Filter by rating" value={rating} onChange={(e) => { setRating(e.target.value); setPage(1); }}>
          <option value="">All ratings</option>
          {[5, 4, 3, 2, 1].map((n) => <option key={n} value={n}>{n} star{n === 1 ? "" : "s"}</option>)}
        </Select>
      </div>

      {error && <p role="alert" className="mt-4 rounded-lg bg-clay/10 px-4 py-3 text-sm text-clay">{error}</p>}

      <div className="mt-6 space-y-4">
        {isLoading ? (
          <div className="h-24 animate-pulse rounded-card border border-paper-line bg-white" />
        ) : items.length === 0 ? (
          <Card className="text-center text-ink-soft">{rating ? "No feedback with this rating." : "No feedback has been submitted yet."}</Card>
        ) : (
          items.map((f) => (
            <Card key={f.id}>
              <div className="flex flex-wrap items-start justify-between gap-2">
                <h3 className="font-display text-base font-semibold text-ink">{f.subject}</h3>
                {f.rating ? <Stars value={f.rating} /> : <span className="text-xs text-ink-soft">No rating</span>}
              </div>
              <p className="mt-2 whitespace-pre-line text-sm text-ink-soft">{f.message}</p>
              <p className="mt-2 text-xs text-ink-soft">{f.user.name} ({f.user.email}) · {formatDateTime(f.createdAt)}</p>
            </Card>
          ))
        )}
      </div>

      <Pager page={pagination.page} totalPages={pagination.totalPages} total={pagination.total} noun="submissions" disabled={isLoading} onChange={setPage} />
    </div>
  );
}
