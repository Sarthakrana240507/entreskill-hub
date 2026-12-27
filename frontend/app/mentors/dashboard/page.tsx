"use client";

import { useCallback, useEffect, useState } from "react";
import { useRequireAuth } from "@/lib/useRequireAuth";
import { api, apiErrorMessage } from "@/lib/api";
import { formatDateTime } from "@/lib/format";
import { Card, Pill } from "@/components/ui/Card";
import Button from "@/components/ui/Button";
import ConfirmButton from "@/components/ui/ConfirmButton";
import { Textarea } from "@/components/ui/Input";
import StatusBadge from "@/components/mentors/StatusBadge";
import ResourceForm from "@/components/resources/ResourceForm";
import type { MentorshipSession, Resource, SessionStatus } from "@/lib/types";
import { Users, MessageCircleQuestion, CalendarClock, CalendarCheck } from "lucide-react";
import { PageLoading } from "@/components/ui/Loading";

interface DashboardQuestion {
  id: string;
  title: string;
  body: string;
  answer?: string | null;
  user: { name: string };
}

interface Engagement {
  totalMentees: number;
  unansweredQuestions: number;
  requestedSessions: number;
  upcomingSessions: number;
  questions: DashboardQuestion[];
  openQuestions: DashboardQuestion[];
  sessions: MentorshipSession[];
}

export default function MentorDashboardPage() {
  const { user, isLoading: authLoading } = useRequireAuth(["MENTOR"]);
  const [data, setData] = useState<Engagement | null>(null);
  const [uploads, setUploads] = useState<Resource[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState("");
  const [answers, setAnswers] = useState<Record<string, string>>({});
  const [busyId, setBusyId] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const [engagement, mine] = await Promise.all([api.get("/mentors/me/mentees"), api.get("/resources/mine/uploaded")]);
      setData(engagement.data.data);
      setUploads(mine.data.data.resources);
    } catch (err) {
      setError(apiErrorMessage(err, "Could not load your mentor dashboard."));
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    if (user) load();
  }, [user, load]);

  async function submitAnswer(questionId: string) {
    const answer = answers[questionId];
    if (!answer?.trim()) return;
    setBusyId(questionId);
    setError("");
    try {
      await api.patch(`/questions/${questionId}/answer`, { answer });
      setAnswers((prev) => ({ ...prev, [questionId]: "" }));
      await load();
    } catch (err) {
      setError(apiErrorMessage(err, "Could not submit your answer."));
    } finally {
      setBusyId(null);
    }
  }

  async function moveSession(id: string, status: SessionStatus) {
    setBusyId(id);
    setError("");
    try {
      await api.patch(`/sessions/${id}`, { status });
      await load();
    } catch (err) {
      setError(apiErrorMessage(err, "Could not update this session."));
      await load(); // somebody may have changed it meanwhile
    } finally {
      setBusyId(null);
    }
  }

  async function deleteUpload(id: string) {
    setBusyId(id);
    setError("");
    try {
      await api.delete(`/resources/${id}`);
      setUploads((prev) => prev.filter((r) => r.id !== id));
    } catch (err) {
      setError(apiErrorMessage(err, "Could not delete this resource."));
    } finally {
      setBusyId(null);
    }
  }

  if (authLoading || !user) return <PageLoading />;

  const questionCard = (q: DashboardQuestion) => (
    <Card key={q.id}>
      <div className="flex items-center justify-between gap-3">
        <h3 className="font-display text-base font-semibold text-ink">{q.title}</h3>
        <StatusBadge status={q.answer ? "COMPLETED" : "PENDING"} />
      </div>
      <p className="mt-1 text-xs text-ink-soft">from {q.user.name}</p>
      <p className="mt-2 text-sm text-ink-soft">{q.body}</p>
      {q.answer ? (
        <p className="mt-3 rounded-lg bg-workshop/10 px-3 py-2 text-sm text-workshop-dark">{q.answer}</p>
      ) : (
        <div className="mt-3 space-y-2">
          <Textarea
            aria-label={`Your answer to "${q.title}"`}
            rows={2}
            minLength={5}
            placeholder="Write your answer…"
            value={answers[q.id] || ""}
            onChange={(e) => setAnswers((prev) => ({ ...prev, [q.id]: e.target.value }))}
          />
          <Button size="sm" onClick={() => submitAnswer(q.id)} isLoading={busyId === q.id} disabled={(answers[q.id] || "").trim().length < 5}>
            Submit Answer
          </Button>
        </div>
      )}
    </Card>
  );

  const activeSessions = data?.sessions.filter((s) => s.status === "REQUESTED" || s.status === "SCHEDULED") ?? [];
  const pastSessions = data?.sessions.filter((s) => s.status === "COMPLETED" || s.status === "CANCELLED") ?? [];

  const sessionCard = (s: MentorshipSession) => {
    // Reading the clock while rendering is intended: whether the session has started decides which buttons show.
    // eslint-disable-next-line react-hooks/purity
    const started = new Date(s.scheduledAt).getTime() <= Date.now();
    return (
      <Card key={s.id}>
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h3 className="font-display text-base font-semibold text-ink">{s.user?.name ?? "A learner"}</h3>
            <p className="mt-1 text-sm text-ink-soft">{formatDateTime(s.scheduledAt)} · {s.durationMin} min</p>
            {s.notes && <p className="mt-2 text-sm text-ink-soft">“{s.notes}”</p>}
          </div>
          <div className="flex flex-col items-end gap-2">
            <StatusBadge status={s.status} />
            {s.status === "REQUESTED" && (
              <div className="flex flex-wrap justify-end gap-2">
                <Button size="sm" isLoading={busyId === s.id} disabled={started} title={started ? "The requested time has passed" : undefined} onClick={() => moveSession(s.id, "SCHEDULED")}>
                  Confirm
                </Button>
                <ConfirmButton label="Decline" confirmLabel="Yes, decline" onConfirm={() => moveSession(s.id, "CANCELLED")} />
              </div>
            )}
            {s.status === "SCHEDULED" && (
              <div className="flex flex-wrap justify-end gap-2">
                <Button size="sm" isLoading={busyId === s.id} disabled={!started} title={!started ? "Available once the session has started" : undefined} onClick={() => moveSession(s.id, "COMPLETED")}>
                  Mark completed
                </Button>
                <ConfirmButton label="Cancel" confirmLabel="Yes, cancel" onConfirm={() => moveSession(s.id, "CANCELLED")} />
              </div>
            )}
          </div>
        </div>
      </Card>
    );
  };

  return (
    <div className="ledger-bg min-h-[calc(100vh-180px)] px-6 py-12">
      <div className="mx-auto max-w-4xl">
        <h1 className="font-display text-3xl font-semibold text-ink">Mentor Dashboard</h1>
        <p className="mt-1 text-ink-soft">Respond to questions, manage session requests and share resources.</p>

        {error && <p role="alert" className="mt-6 rounded-lg bg-clay/10 px-4 py-3 text-sm text-clay">{error}</p>}

        {isLoading ? (
          <div className="mt-8 h-32 animate-pulse rounded-card border border-paper-line bg-white" />
        ) : data && (
          <>
            <div className="mt-8 grid grid-cols-2 gap-4 lg:grid-cols-4">
              <Card className="flex items-center gap-3">
                <Users className="text-marigold" aria-hidden />
                <div><p className="font-mono text-2xl font-semibold text-ink">{data.totalMentees}</p><p className="text-xs text-ink-soft">Total mentees</p></div>
              </Card>
              <Card className="flex items-center gap-3">
                <MessageCircleQuestion className="text-clay" aria-hidden />
                <div><p className="font-mono text-2xl font-semibold text-ink">{data.unansweredQuestions}</p><p className="text-xs text-ink-soft">Unanswered questions</p></div>
              </Card>
              <Card className="flex items-center gap-3">
                <CalendarClock className="text-marigold" aria-hidden />
                <div><p className="font-mono text-2xl font-semibold text-ink">{data.requestedSessions}</p><p className="text-xs text-ink-soft">Session requests</p></div>
              </Card>
              <Card className="flex items-center gap-3">
                <CalendarCheck className="text-workshop" aria-hidden />
                <div><p className="font-mono text-2xl font-semibold text-ink">{data.upcomingSessions}</p><p className="text-xs text-ink-soft">Upcoming sessions</p></div>
              </Card>
            </div>

            <section className="mt-10">
              <h2 className="mb-4 font-display text-xl font-semibold text-ink">Sessions</h2>
              <div className="space-y-3">
                {activeSessions.length === 0 ? <Card className="text-center text-ink-soft">No pending or upcoming sessions.</Card> : activeSessions.map(sessionCard)}
              </div>
              {pastSessions.length > 0 && (
                <details className="mt-4">
                  <summary className="cursor-pointer text-sm font-medium text-ink-soft hover:text-ink">Past sessions ({pastSessions.length})</summary>
                  <div className="mt-3 space-y-3">{pastSessions.map(sessionCard)}</div>
                </details>
              )}
            </section>

            <section className="mt-10">
              <h2 className="mb-4 font-display text-xl font-semibold text-ink">Questions for you</h2>
              <div className="space-y-4">
                {data.questions.length === 0 ? <Card className="text-center text-ink-soft">No questions yet.</Card> : data.questions.map(questionCard)}
              </div>
            </section>

            {data.openQuestions.length > 0 && (
              <section className="mt-10">
                <h2 className="mb-1 font-display text-xl font-semibold text-ink">Open to any mentor</h2>
                <p className="mb-4 text-sm text-ink-soft">Learners who didn&apos;t pick a specific mentor. Answering one assigns it to you.</p>
                <div className="space-y-4">{data.openQuestions.map(questionCard)}</div>
              </section>
            )}

            <section className="mt-10">
              <h2 className="mb-4 font-display text-xl font-semibold text-ink">Your resources</h2>
              <ResourceForm onCreated={(r) => setUploads((prev) => [r, ...prev])} note="Thanks! Your resource was sent for admin approval. You'll be notified of the decision." />
              <div className="mt-4 space-y-3">
                {uploads.length === 0 ? (
                  <Card className="text-center text-ink-soft">You haven&apos;t uploaded anything yet.</Card>
                ) : (
                  uploads.map((r) => (
                    <Card key={r.id} className="flex flex-wrap items-center justify-between gap-3">
                      <div>
                        <h3 className="font-display text-base font-semibold text-ink">{r.title}</h3>
                        <a href={r.url} target="_blank" rel="noopener noreferrer" className="text-xs text-marigold hover:underline">{r.url}</a>
                      </div>
                      <div className="flex items-center gap-3">
                        <Pill>{r.type.charAt(0) + r.type.slice(1).toLowerCase()}</Pill>
                        <StatusBadge status={r.status} />
                        <ConfirmButton label="Delete" confirmLabel="Yes, delete" isLoading={busyId === r.id} onConfirm={() => deleteUpload(r.id)} />
                      </div>
                    </Card>
                  ))
                )}
              </div>
            </section>
          </>
        )}
      </div>
    </div>
  );
}
