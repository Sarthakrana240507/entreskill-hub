"use client";

import { useState } from "react";
import Link from "next/link";
import { api, apiErrorMessage } from "@/lib/api";
import { useAuth } from "@/context/AuthContext";
import { Textarea } from "@/components/ui/Input";
import Button from "@/components/ui/Button";

type TargetType = "USER" | "MENTOR" | "RESOURCE" | "QUESTION";

interface ReportButtonProps {
  targetType: TargetType;
  targetId: string;
  /** What is being reported, for screen readers: "this resource", "Priya Sharma". */
  subject: string;
}

/** A small "Report" link that opens an inline form. Only shown to signed-in users. */
export default function ReportButton({ targetType, targetId, subject }: ReportButtonProps) {
  const { user } = useAuth();
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState("");
  const [error, setError] = useState("");
  const [done, setDone] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);

  if (!user) return null;

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    setIsSubmitting(true);
    try {
      await api.post("/reports", { targetType, targetId, reason: reason.trim() });
      setDone(true);
      setOpen(false);
      setReason("");
    } catch (err) {
      setError(apiErrorMessage(err, "Could not send your report."));
    } finally {
      setIsSubmitting(false);
    }
  }

  if (done) {
    return (
      <p role="status" className="text-xs text-workshop-dark">
        Thanks. An admin will review your report. <Link href="/feedback" className="underline">Send other feedback</Link>
      </p>
    );
  }

  return (
    <div>
      {!open && (
        <button type="button" onClick={() => setOpen(true)} aria-label={`Report ${subject}`} className="-mx-2 -my-1.5 inline-flex min-h-8 items-center px-2 text-xs font-medium text-ink-soft underline-offset-2 hover:text-clay hover:underline focus:outline-none focus-visible:ring-2 focus-visible:ring-marigold">
          Report
        </button>
      )}
      {open && (
        <form onSubmit={submit} className="mt-2 space-y-2 rounded-lg border border-paper-line bg-white p-3">
          <Textarea
            label={`What is wrong with ${subject}?`}
            required
            minLength={10}
            maxLength={1000}
            rows={3}
            autoFocus
            value={reason}
            onChange={(e) => setReason(e.target.value)}
          />
          {error && <p role="alert" className="text-xs text-clay">{error}</p>}
          <div className="flex gap-2">
            <Button type="submit" size="sm" variant="danger" isLoading={isSubmitting} disabled={reason.trim().length < 10}>Send report</Button>
            <Button type="button" size="sm" variant="ghost" onClick={() => setOpen(false)}>Cancel</Button>
          </div>
        </form>
      )}
    </div>
  );
}
