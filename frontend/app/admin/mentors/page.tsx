"use client";

import { useCallback, useEffect, useState } from "react";
import { api, apiErrorMessage } from "@/lib/api";
import { Card, Pill } from "@/components/ui/Card";
import Button from "@/components/ui/Button";
import { Textarea } from "@/components/ui/Input";
import StatusBadge from "@/components/mentors/StatusBadge";
import type { MentorStatus } from "@/lib/types";
import clsx from "clsx";

interface Application {
  id: string;
  status: MentorStatus;
  headline: string;
  bio: string;
  yearsExperience: number;
  rejectionReason?: string | null;
  user: { name: string; email: string };
  expertise: Array<{ skill: { id: string; name: string } }>;
}

type Decision = "APPROVED" | "REJECTED" | "SUSPENDED";

const TABS: Array<{ status: MentorStatus; label: string; empty: string }> = [
  { status: "PENDING", label: "Pending", empty: "No pending applications." },
  { status: "APPROVED", label: "Approved", empty: "No approved mentors yet." },
  { status: "SUSPENDED", label: "Suspended", empty: "No suspended mentors." },
  { status: "REJECTED", label: "Rejected", empty: "No rejected applications." },
];

export default function AdminMentorApplicationsPage() {
  const [tab, setTab] = useState<MentorStatus>("PENDING");
  const [applications, setApplications] = useState<Application[]>([]);
  const [error, setError] = useState("");
  const [isLoading, setIsLoading] = useState(true);
  const [processingId, setProcessingId] = useState<string | null>(null);
  // Rejecting or suspending needs a written reason, which is shown to the mentor.
  const [reasonFor, setReasonFor] = useState<{ id: string; decision: "REJECTED" | "SUSPENDED" } | null>(null);
  const [reason, setReason] = useState("");

  const load = useCallback(async (status: MentorStatus, isCancelled: () => boolean) => {
    setIsLoading(true);
    setError("");
    try {
      const res = await api.get("/mentors/applications", { params: { status } });
      if (!isCancelled()) setApplications(res.data.data.applications);
    } catch (err) {
      if (!isCancelled()) setError(apiErrorMessage(err, "Could not load applications."));
    } finally {
      if (!isCancelled()) setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    let cancelled = false;
    setReasonFor(null);
    load(tab, () => cancelled);
    return () => {
      cancelled = true;
    };
  }, [tab, load]);

  async function decide(id: string, decision: Decision, why?: string) {
    setProcessingId(id);
    setError("");
    try {
      await api.patch(`/mentors/${id}/review`, { status: decision, rejectionReason: why });
      setApplications((prev) => prev.filter((a) => a.id !== id));
      setReasonFor(null);
      setReason("");
    } catch (err) {
      setError(apiErrorMessage(err, "Could not process this application."));
    } finally {
      setProcessingId(null);
    }
  }

  const current = TABS.find((t) => t.status === tab)!;

  return (
    <div>
      <h1 className="font-display text-2xl font-semibold text-ink">Mentors</h1>
      <p className="mt-1 text-ink-soft">Review applications, and suspend or reinstate approved mentors.</p>

      <div role="tablist" aria-label="Mentor status" className="mt-5 flex flex-wrap gap-2">
        {TABS.map((t) => (
          <button
            key={t.status}
            role="tab"
            aria-selected={tab === t.status}
            onClick={() => setTab(t.status)}
            className={clsx(
              "rounded-full border px-4 py-1.5 text-sm font-medium transition-colors",
              tab === t.status ? "border-ink bg-ink text-paper" : "border-paper-line text-ink-soft hover:border-ink"
            )}
          >
            {t.label}
          </button>
        ))}
      </div>

      {error && <p role="alert" className="mt-4 rounded-lg bg-clay/10 px-4 py-3 text-sm text-clay">{error}</p>}

      <div className="mt-6 space-y-4">
        {isLoading ? (
          <div className="h-32 animate-pulse rounded-card border border-paper-line bg-white" />
        ) : applications.length === 0 ? (
          <Card className="text-center text-ink-soft">{current.empty}</Card>
        ) : (
          applications.map((app) => {
            const busy = processingId === app.id;
            const asking = reasonFor?.id === app.id ? reasonFor.decision : null;
            return (
              <Card key={app.id}>
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <h3 className="font-display text-lg font-semibold text-ink">{app.user.name}</h3>
                      <StatusBadge status={app.status} />
                    </div>
                    <p className="text-xs text-ink-soft">{app.user.email}</p>
                    <p className="mt-2 text-sm font-medium text-ink">{app.headline}</p>
                    <p className="mt-1 text-sm text-ink-soft">{app.bio}</p>
                    <p className="mt-2 text-xs text-ink-soft">{app.yearsExperience} years of experience</p>
                    <div className="mt-2 flex flex-wrap gap-2">
                      {app.expertise.map((e) => <Pill key={e.skill.id}>{e.skill.name}</Pill>)}
                    </div>
                    {app.rejectionReason && (app.status === "REJECTED" || app.status === "SUSPENDED") && (
                      <p className="mt-3 rounded-lg bg-clay/10 px-3 py-2 text-sm text-clay">Reason given: {app.rejectionReason}</p>
                    )}
                  </div>
                  {!asking && (
                    <div className="flex gap-2">
                      {(app.status === "PENDING" || app.status === "SUSPENDED") && (
                        <Button size="sm" isLoading={busy} onClick={() => decide(app.id, "APPROVED")}>
                          {app.status === "SUSPENDED" ? "Reinstate" : "Approve"}
                        </Button>
                      )}
                      {app.status === "APPROVED" && (
                        <Button size="sm" variant="outline" onClick={() => { setReasonFor({ id: app.id, decision: "SUSPENDED" }); setReason(""); }}>
                          Suspend
                        </Button>
                      )}
                      {(app.status === "PENDING" || app.status === "SUSPENDED") && (
                        <Button size="sm" variant="danger" onClick={() => { setReasonFor({ id: app.id, decision: "REJECTED" }); setReason(""); }}>
                          Reject
                        </Button>
                      )}
                    </div>
                  )}
                </div>

                {asking && (
                  <form
                    className="mt-4 space-y-3 border-t border-paper-line pt-4"
                    onSubmit={(e) => {
                      e.preventDefault();
                      decide(app.id, asking, reason.trim());
                    }}
                  >
                    <Textarea
                      label={asking === "REJECTED" ? "Reason for rejecting (the applicant will see this)" : "Reason for suspending (the mentor will see this)"}
                      required
                      minLength={3}
                      maxLength={500}
                      rows={3}
                      autoFocus
                      value={reason}
                      onChange={(e) => setReason(e.target.value)}
                    />
                    <div className="flex gap-2">
                      <Button type="submit" size="sm" variant="danger" isLoading={busy} disabled={reason.trim().length < 3}>
                        {asking === "REJECTED" ? "Reject application" : "Suspend mentor"}
                      </Button>
                      <Button type="button" size="sm" variant="ghost" onClick={() => setReasonFor(null)}>Cancel</Button>
                    </div>
                  </form>
                )}
              </Card>
            );
          })
        )}
      </div>
    </div>
  );
}
