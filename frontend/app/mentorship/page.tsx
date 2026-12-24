"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useRequireAuth } from "@/lib/useRequireAuth";
import { api, apiErrorMessage } from "@/lib/api";
import { formatDateTime } from "@/lib/format";
import { Card } from "@/components/ui/Card";
import ConfirmButton from "@/components/ui/ConfirmButton";
import StatusBadge from "@/components/mentors/StatusBadge";
import type { MentorshipSession, Question } from "@/lib/types";
import { PageLoading } from "@/components/ui/Loading";

export default function MyMentorshipPage() {
  const { user, isLoading: authLoading } = useRequireAuth(["USER", "MENTOR"]);
  const [questions, setQuestions] = useState<Question[]>([]);
  const [sessions, setSessions] = useState<MentorshipSession[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState("");
  const [busyId, setBusyId] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const [q, s] = await Promise.all([api.get("/questions/mine"), api.get("/sessions/mine")]);
      setQuestions(q.data.data.questions);
      setSessions(s.data.data.sessions);
    } catch (err) {
      setError(apiErrorMessage(err, "Could not load your mentorship activity."));
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    if (user) load();
  }, [user, load]);

  async function cancel(id: string) {
    setBusyId(id);
    setError("");
    try {
      await api.patch(`/sessions/${id}`, { status: "CANCELLED" });
      await load();
    } catch (err) {
      setError(apiErrorMessage(err, "Could not cancel this session."));
    } finally {
      setBusyId(null);
    }
  }

  if (authLoading || !user) return <PageLoading />;

  const active = sessions.filter((s) => s.status === "REQUESTED" || s.status === "SCHEDULED");
  const past = sessions.filter((s) => s.status === "COMPLETED" || s.status === "CANCELLED");

  const sessionCard = (s: MentorshipSession) => (
    <Card key={s.id}>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h3 className="font-display text-base font-semibold text-ink">Session with {s.mentor?.user.name ?? "your mentor"}</h3>
          <p className="mt-1 text-sm text-ink-soft">{formatDateTime(s.scheduledAt)} · {s.durationMin} min</p>
          {s.notes && <p className="mt-2 text-sm text-ink-soft">“{s.notes}”</p>}
        </div>
        <div className="flex flex-col items-end gap-2">
          <StatusBadge status={s.status} />
          {(s.status === "REQUESTED" || s.status === "SCHEDULED") && (
            <ConfirmButton label="Cancel session" confirmLabel="Yes, cancel" isLoading={busyId === s.id} onConfirm={() => cancel(s.id)} />
          )}
        </div>
      </div>
    </Card>
  );

  return (
    <div className="ledger-bg min-h-[calc(100vh-180px)] px-6 py-12">
      <div className="mx-auto max-w-4xl">
        <h1 className="font-display text-3xl font-semibold text-ink">My mentorship</h1>
        <p className="mt-1 text-ink-soft">
          Your questions and session requests. Start a new one from the <Link href="/mentors" className="font-medium text-marigold hover:underline">mentor directory</Link>.
        </p>

        {error && <p role="alert" className="mt-6 rounded-lg bg-clay/10 px-4 py-3 text-sm text-clay">{error}</p>}

        {isLoading ? (
          <div className="mt-8 h-32 animate-pulse rounded-card border border-paper-line bg-white" />
        ) : (
          <>
            <section className="mt-10">
              <h2 className="mb-4 font-display text-xl font-semibold text-ink">Upcoming and pending sessions</h2>
              <div className="space-y-3">
                {active.length === 0 ? <Card className="text-center text-ink-soft">No sessions booked.</Card> : active.map(sessionCard)}
              </div>
            </section>

            <section className="mt-10">
              <h2 className="mb-4 font-display text-xl font-semibold text-ink">My questions</h2>
              <div className="space-y-3">
                {questions.length === 0 ? (
                  <Card className="text-center text-ink-soft">You haven&apos;t asked anything yet.</Card>
                ) : (
                  questions.map((q) => (
                    <Card key={q.id}>
                      <div className="flex items-start justify-between gap-3">
                        <div>
                          <h3 className="font-display text-base font-semibold text-ink">{q.title}</h3>
                          <p className="mt-1 text-xs text-ink-soft">
                            {q.mentor ? `Asked to ${q.mentor.user.name}` : "Open to any mentor"} · {formatDateTime(q.createdAt)}
                          </p>
                        </div>
                        <StatusBadge status={q.answer ? "COMPLETED" : "PENDING"} />
                      </div>
                      <p className="mt-2 text-sm text-ink-soft">{q.body}</p>
                      {q.answer && <p className="mt-3 rounded-lg bg-workshop/10 px-3 py-2 text-sm text-workshop-dark">{q.answer}</p>}
                    </Card>
                  ))
                )}
              </div>
            </section>

            {past.length > 0 && (
              <section className="mt-10">
                <h2 className="mb-4 font-display text-xl font-semibold text-ink">Past sessions</h2>
                <div className="space-y-3">{past.map(sessionCard)}</div>
              </section>
            )}
          </>
        )}
      </div>
    </div>
  );
}
