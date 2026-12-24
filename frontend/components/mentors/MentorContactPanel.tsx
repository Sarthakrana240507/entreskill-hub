"use client";

import { useState } from "react";
import Link from "next/link";
import { api, apiErrorMessage } from "@/lib/api";
import { localInputValue } from "@/lib/format";
import { Input, Select, Textarea } from "@/components/ui/Input";
import Button from "@/components/ui/Button";
import clsx from "clsx";

type Mode = "question" | "session";

/** Inline "ask a question" / "request a session" forms shown on a mentor's card. */
export default function MentorContactPanel({ mentorId, mentorName }: { mentorId: string; mentorName: string }) {
  const [mode, setMode] = useState<Mode | null>(null);
  const [error, setError] = useState("");
  const [sent, setSent] = useState<Mode | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const [title, setTitle] = useState("");
  const [body, setBody] = useState("");
  const [when, setWhen] = useState("");
  const [duration, setDuration] = useState("30");
  const [notes, setNotes] = useState("");

  function open(next: Mode) {
    setMode(next);
    setError("");
    setSent(null);
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!mode) return;
    setError("");
    setIsSubmitting(true);
    try {
      if (mode === "question") {
        await api.post("/questions", { title, body, mentorId });
        setTitle("");
        setBody("");
      } else {
        await api.post("/sessions", {
          mentorId,
          scheduledAt: new Date(when).toISOString(),
          durationMin: Number(duration),
          notes: notes.trim() || undefined,
        });
        setWhen("");
        setNotes("");
      }
      setSent(mode);
      setMode(null);
    } catch (err) {
      setError(apiErrorMessage(err, "Could not send your request."));
    } finally {
      setIsSubmitting(false);
    }
  }

  const tab = (active: boolean) =>
    clsx(
      "rounded-full border px-3 py-1.5 text-sm font-medium transition-colors",
      active ? "border-marigold bg-marigold/10 text-marigold-dark" : "border-paper-line text-ink-soft hover:border-ink"
    );

  return (
    <div className="mt-5 border-t border-paper-line pt-4">
      <div className="flex flex-wrap gap-2">
        <button type="button" className={tab(mode === "question")} aria-pressed={mode === "question"} onClick={() => open("question")}>
          Ask a question
        </button>
        <button type="button" className={tab(mode === "session")} aria-pressed={mode === "session"} onClick={() => open("session")}>
          Request a session
        </button>
      </div>

      {sent && (
        <p role="status" className="mt-3 rounded-lg bg-workshop/10 px-3 py-2 text-sm text-workshop-dark">
          {sent === "question" ? `Your question was sent to ${mentorName}.` : `Your session request was sent to ${mentorName}.`}{" "}
          <Link href="/mentorship" className="font-medium underline">
            See it in My mentorship
          </Link>
        </p>
      )}

      {mode && (
        <form onSubmit={submit} className="mt-4 space-y-3">
          {mode === "question" ? (
            <>
              <Input label="Question" required minLength={5} maxLength={150} value={title} onChange={(e) => setTitle(e.target.value)} placeholder="A short summary" />
              <Textarea label="Details" required minLength={10} maxLength={3000} rows={4} value={body} onChange={(e) => setBody(e.target.value)} placeholder="Give enough background for a useful answer" />
            </>
          ) : (
            <>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <Input label="Preferred date and time" type="datetime-local" required min={localInputValue(5)} value={when} onChange={(e) => setWhen(e.target.value)} />
                <Select label="Length" value={duration} onChange={(e) => setDuration(e.target.value)}>
                  {[15, 30, 45, 60, 90].map((m) => (
                    <option key={m} value={m}>{m} minutes</option>
                  ))}
                </Select>
              </div>
              <Textarea label="What would you like to cover? (optional)" rows={3} maxLength={500} value={notes} onChange={(e) => setNotes(e.target.value)} />
            </>
          )}
          {error && <p role="alert" className="rounded-lg bg-clay/10 px-3 py-2 text-sm text-clay">{error}</p>}
          <div className="flex gap-2">
            <Button type="submit" size="sm" isLoading={isSubmitting}>{mode === "question" ? "Send question" : "Send request"}</Button>
            <Button type="button" size="sm" variant="ghost" onClick={() => setMode(null)}>Close</Button>
          </div>
        </form>
      )}
    </div>
  );
}
