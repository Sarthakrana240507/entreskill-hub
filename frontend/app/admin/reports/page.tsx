"use client";

import { useEffect, useState } from "react";
import { api, apiErrorMessage } from "@/lib/api";
import { formatDateTime, humanize } from "@/lib/format";
import { Card, StampBadge } from "@/components/ui/Card";
import Button from "@/components/ui/Button";
import Pager from "@/components/ui/Pager";
import { Textarea } from "@/components/ui/Input";
import clsx from "clsx";

type Status = "OPEN" | "IN_REVIEW" | "RESOLVED" | "DISMISSED";

interface Report {
  id: string;
  targetType: string;
  targetId: string;
  targetLabel: string | null;
  reason: string;
  status: Status;
  resolutionNote?: string | null;
  resolvedAt?: string | null;
  filedBy: { name: string; email: string };
  createdAt: string;
}

const TABS: Array<{ status: Status; label: string; empty: string }> = [
  { status: "OPEN", label: "Open", empty: "No open reports. All clear." },
  { status: "IN_REVIEW", label: "In review", empty: "Nothing is being reviewed right now." },
  { status: "RESOLVED", label: "Resolved", empty: "No resolved reports yet." },
  { status: "DISMISSED", label: "Dismissed", empty: "No dismissed reports." },
];

export default function AdminReportsPage() {
  const [tab, setTab] = useState<Status>("OPEN");
  const [page, setPage] = useState(1);
  const [reports, setReports] = useState<Report[]>([]);
  const [counts, setCounts] = useState<Record<Status, number>>({ OPEN: 0, IN_REVIEW: 0, RESOLVED: 0, DISMISSED: 0 });
  const [pagination, setPagination] = useState({ page: 1, totalPages: 1, total: 0 });
  const [error, setError] = useState("");
  const [isLoading, setIsLoading] = useState(true);
  const [processingId, setProcessingId] = useState<string | null>(null);
  const [reloadKey, setReloadKey] = useState(0);
  // Closing a report asks for an optional note, which is kept with the report.
  const [closing, setClosing] = useState<{ id: string; status: "RESOLVED" | "DISMISSED" } | null>(null);
  const [note, setNote] = useState("");

  useEffect(() => {
    let cancelled = false;
    setIsLoading(true);
    setError("");
    api
      .get("/admin/reports", { params: { status: tab, page, limit: 15 } })
      .then((res) => {
        if (cancelled) return;
        setReports(res.data.data.reports);
        setCounts(res.data.data.counts);
        setPagination(res.data.data.pagination);
      })
      .catch((err) => !cancelled && setError(apiErrorMessage(err, "Could not load reports.")))
      .finally(() => !cancelled && setIsLoading(false));
    return () => {
      cancelled = true;
    };
  }, [tab, page, reloadKey]);

  function changeTab(next: Status) {
    setTab(next);
    setPage(1);
    setClosing(null);
  }

  async function update(id: string, status: "IN_REVIEW" | "RESOLVED" | "DISMISSED", resolutionNote?: string) {
    setProcessingId(id);
    setError("");
    try {
      await api.patch(`/admin/reports/${id}`, { status, resolutionNote: resolutionNote || undefined });
      setClosing(null);
      setNote("");
      setReloadKey((k) => k + 1);
    } catch (err) {
      setError(apiErrorMessage(err, "Could not update this report."));
    } finally {
      setProcessingId(null);
    }
  }

  const current = TABS.find((t) => t.status === tab)!;

  return (
    <div>
      <h1 className="font-display text-2xl font-semibold text-ink">Reports & Moderation</h1>
      <p className="mt-1 text-ink-soft">Reports filed by users about content, mentors, or other users.</p>

      <div role="tablist" aria-label="Report status" className="mt-5 flex flex-wrap gap-2">
        {TABS.map((t) => (
          <button
            key={t.status}
            role="tab"
            aria-selected={tab === t.status}
            onClick={() => changeTab(t.status)}
            className={clsx(
              "rounded-full border px-4 py-1.5 text-sm font-medium transition-colors",
              tab === t.status ? "border-ink bg-ink text-paper" : "border-paper-line text-ink-soft hover:border-ink"
            )}
          >
            {t.label} <span className="font-mono text-xs opacity-80">{counts[t.status]}</span>
          </button>
        ))}
      </div>

      {error && <p role="alert" className="mt-4 rounded-lg bg-clay/10 px-4 py-3 text-sm text-clay">{error}</p>}

      <div className="mt-6 space-y-4">
        {isLoading ? (
          <div className="h-24 animate-pulse rounded-card border border-paper-line bg-white" />
        ) : reports.length === 0 ? (
          <Card className="text-center text-ink-soft">{current.empty}</Card>
        ) : (
          reports.map((r) => {
            const busy = processingId === r.id;
            const asking = closing?.id === r.id ? closing.status : null;
            return (
              <Card key={r.id}>
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <StampBadge tone="clay">{humanize(r.targetType)}</StampBadge>
                      <span className="text-sm font-medium text-ink">
                        {r.targetLabel ?? <span className="font-normal text-ink-soft">No longer exists ({r.targetId.slice(0, 8)}…)</span>}
                      </span>
                    </div>
                    <p className="mt-2 text-sm text-ink">{r.reason}</p>
                    <p className="mt-1 text-xs text-ink-soft">
                      Filed by {r.filedBy.name} ({r.filedBy.email}) · {formatDateTime(r.createdAt)}
                    </p>
                    {(r.status === "RESOLVED" || r.status === "DISMISSED") && (
                      <p className="mt-3 rounded-lg bg-paper-line/50 px-3 py-2 text-sm text-ink-soft">
                        {humanize(r.status)}{r.resolvedAt ? ` on ${formatDateTime(r.resolvedAt)}` : ""}
                        {r.resolutionNote ? `: ${r.resolutionNote}` : "."}
                      </p>
                    )}
                  </div>
                  {!asking && (r.status === "OPEN" || r.status === "IN_REVIEW") && (
                    <div className="flex flex-wrap gap-2">
                      {r.status === "OPEN" && (
                        <Button size="sm" variant="outline" isLoading={busy} onClick={() => update(r.id, "IN_REVIEW")}>Start review</Button>
                      )}
                      <Button size="sm" onClick={() => { setClosing({ id: r.id, status: "RESOLVED" }); setNote(""); }}>Resolve</Button>
                      <Button size="sm" variant="outline" onClick={() => { setClosing({ id: r.id, status: "DISMISSED" }); setNote(""); }}>Dismiss</Button>
                    </div>
                  )}
                </div>

                {asking && (
                  <form
                    className="mt-4 space-y-3 border-t border-paper-line pt-4"
                    onSubmit={(e) => {
                      e.preventDefault();
                      update(r.id, asking, note.trim());
                    }}
                  >
                    <Textarea
                      label={asking === "RESOLVED" ? "What was done? (optional)" : "Why is this being dismissed? (optional)"}
                      rows={2}
                      maxLength={1000}
                      autoFocus
                      value={note}
                      onChange={(e) => setNote(e.target.value)}
                    />
                    <div className="flex gap-2">
                      <Button type="submit" size="sm" isLoading={busy}>{asking === "RESOLVED" ? "Mark resolved" : "Dismiss report"}</Button>
                      <Button type="button" size="sm" variant="ghost" onClick={() => setClosing(null)}>Cancel</Button>
                    </div>
                  </form>
                )}
              </Card>
            );
          })
        )}
      </div>

      <Pager page={pagination.page} totalPages={pagination.totalPages} total={pagination.total} noun="reports" disabled={isLoading} onChange={setPage} />
    </div>
  );
}
