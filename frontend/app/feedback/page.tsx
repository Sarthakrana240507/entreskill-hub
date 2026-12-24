"use client";

import { useState } from "react";
import { useRequireAuth } from "@/lib/useRequireAuth";
import { api, apiErrorMessage } from "@/lib/api";
import { Card } from "@/components/ui/Card";
import { Input, Textarea } from "@/components/ui/Input";
import Button from "@/components/ui/Button";
import clsx from "clsx";
import { PageLoading } from "@/components/ui/Loading";

export default function FeedbackPage() {
  const { user, isLoading: authLoading } = useRequireAuth();
  const [subject, setSubject] = useState("");
  const [message, setMessage] = useState("");
  const [rating, setRating] = useState(0);
  const [error, setError] = useState("");
  const [sent, setSent] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    setIsSubmitting(true);
    try {
      await api.post("/feedback", { subject, message, rating: rating || undefined });
      setSent(true);
    } catch (err) {
      setError(apiErrorMessage(err, "Could not send your feedback."));
    } finally {
      setIsSubmitting(false);
    }
  }

  if (authLoading || !user) return <PageLoading />;

  if (sent) {
    return (
      <div className="ledger-bg flex min-h-[calc(100vh-180px)] items-center justify-center px-6">
        <Card className="max-w-md text-center">
          <h1 className="font-display text-2xl font-semibold text-ink">Thank you!</h1>
          <p className="mt-2 text-ink-soft">Your feedback has reached the EntreSkill Hub team.</p>
          <Button
            className="mt-5"
            variant="outline"
            onClick={() => {
              setSent(false);
              setSubject("");
              setMessage("");
              setRating(0);
            }}
          >
            Send more feedback
          </Button>
        </Card>
      </div>
    );
  }

  return (
    <div className="ledger-bg min-h-[calc(100vh-180px)] px-6 py-12">
      <div className="mx-auto max-w-xl">
        <h1 className="font-display text-3xl font-semibold text-ink">Send feedback</h1>
        <p className="mt-1 text-ink-soft">Tell us what works, what doesn&apos;t, and what you would like to see.</p>

        <form onSubmit={handleSubmit} className="mt-8">
          <Card className="space-y-4">
            <Input label="Subject" required minLength={3} maxLength={150} value={subject} onChange={(e) => setSubject(e.target.value)} />
            <Textarea label="Your feedback" required minLength={5} maxLength={2000} rows={6} value={message} onChange={(e) => setMessage(e.target.value)} />
            <fieldset>
              <legend className="mb-1.5 block text-sm font-medium text-ink">How is your experience so far? (optional)</legend>
              <div className="flex gap-2" role="radiogroup" aria-label="Rating">
                {[1, 2, 3, 4, 5].map((n) => (
                  <button
                    key={n}
                    type="button"
                    role="radio"
                    aria-checked={rating === n}
                    aria-label={`${n} star${n === 1 ? "" : "s"}`}
                    onClick={() => setRating(rating === n ? 0 : n)}
                    className={clsx(
                      "h-10 w-10 rounded-full border text-lg transition-colors",
                      rating >= n ? "border-marigold bg-marigold/10 text-marigold" : "border-paper-line text-ink-soft/50 hover:border-ink"
                    )}
                  >
                    ★
                  </button>
                ))}
              </div>
            </fieldset>
            {error && <p role="alert" className="rounded-lg bg-clay/10 px-3 py-2 text-sm text-clay">{error}</p>}
            <Button type="submit" isLoading={isSubmitting}>Send feedback</Button>
          </Card>
        </form>
      </div>
    </div>
  );
}
