"use client";

import { useEffect, useRef, useState } from "react";
import { useRequireAuth } from "@/lib/useRequireAuth";
import { useAuth } from "@/context/AuthContext";
import { api, apiErrorMessage } from "@/lib/api";
import { Card } from "@/components/ui/Card";
import { Input, Textarea } from "@/components/ui/Input";
import Button from "@/components/ui/Button";
import ButtonLink from "@/components/ui/ButtonLink";
import StatusBadge from "@/components/mentors/StatusBadge";
import type { MentorProfile, Skill } from "@/lib/types";
import clsx from "clsx";
import { PageLoading } from "@/components/ui/Loading";

export default function MentorApplyPage() {
  const { user, isLoading: authLoading } = useRequireAuth();
  const { refreshUser } = useAuth();
  const [skills, setSkills] = useState<Skill[]>([]);
  const [application, setApplication] = useState<MentorProfile | null>(null);
  const [statusLoaded, setStatusLoaded] = useState(false);
  const [headline, setHeadline] = useState("");
  const [bio, setBio] = useState("");
  const [yearsExperience, setYearsExperience] = useState(1);
  const [linkedinUrl, setLinkedinUrl] = useState("");
  const [expertiseIds, setExpertiseIds] = useState<Set<string>>(new Set());
  const [error, setError] = useState("");
  const [justSubmitted, setJustSubmitted] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  // refreshUser() replaces `user`, so it must run at most once per visit or the effect re-triggers itself.
  const refreshedRef = useRef(false);
  const userId = user?.id;

  useEffect(() => {
    if (!userId) return;
    api.get("/profile/skills").then((res) => setSkills(res.data.data.skills)).catch(() => {});
    api
      .get("/mentors/me/application")
      .then(async (res) => {
        const existing: MentorProfile | null = res.data.data.mentorProfile;
        setApplication(existing);
        if (existing) {
          // Pre-fill, so a rejected applicant only has to fix what the reviewer pointed out.
          setHeadline(existing.headline);
          setBio(existing.bio);
          setYearsExperience(existing.yearsExperience);
          setLinkedinUrl(existing.linkedinUrl ?? "");
          setExpertiseIds(new Set(existing.expertise.map((e) => e.skill.id)));
          // Approval changes the account's role on the server; make this tab notice.
          if (existing.status === "APPROVED" && !refreshedRef.current) {
            refreshedRef.current = true;
            await refreshUser();
          }
        }
      })
      .catch((err) => setError(apiErrorMessage(err, "Could not load your application.")))
      .finally(() => setStatusLoaded(true));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [userId]);

  function toggleExpertise(skillId: string) {
    setExpertiseIds((prev) => {
      const next = new Set(prev);
      if (next.has(skillId)) next.delete(skillId);
      else next.add(skillId);
      return next;
    });
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    if (expertiseIds.size === 0) {
      setError("Select at least one area of expertise.");
      return;
    }
    setIsSubmitting(true);
    try {
      const { data } = await api.post("/mentors/apply", {
        headline,
        bio,
        yearsExperience,
        linkedinUrl: linkedinUrl.trim() || undefined,
        expertiseSkillIds: Array.from(expertiseIds),
      });
      setApplication(data.data.mentorProfile);
      setJustSubmitted(true);
    } catch (err) {
      setError(apiErrorMessage(err, "Could not submit your application."));
    } finally {
      setIsSubmitting(false);
    }
  }

  if (authLoading || !user || !statusLoaded) return <PageLoading />;

  // PENDING, APPROVED and SUSPENDED applications cannot be replaced, so show where they stand.
  if (application && application.status !== "REJECTED") {
    const copy = {
      PENDING: {
        title: justSubmitted ? "Application submitted" : "Application under review",
        text: "An admin will review your application. You'll get a notification as soon as there is a decision.",
      },
      APPROVED: { title: "You're an approved mentor", text: "Learners can now find you in the mentor directory and send you questions and session requests." },
      SUSPENDED: { title: "Your mentor profile is suspended", text: "You no longer appear in the directory. Please contact an administrator if you think this is a mistake." },
    }[application.status as "PENDING" | "APPROVED" | "SUSPENDED"];
    return (
      <div className="ledger-bg flex min-h-[calc(100vh-180px)] items-center justify-center px-6">
        <Card className="max-w-md text-center">
          <StatusBadge status={application.status} />
          <h1 className="mt-3 font-display text-2xl font-semibold text-ink">{copy.title}</h1>
          <p className="mt-2 text-ink-soft">{copy.text}</p>
          {application.status === "SUSPENDED" && application.rejectionReason && (
            <p className="mt-3 rounded-lg bg-clay/10 px-3 py-2 text-sm text-clay">Reason: {application.rejectionReason}</p>
          )}
          {application.status === "APPROVED" && <ButtonLink href="/mentors/dashboard" className="mt-5">Open mentor dashboard</ButtonLink>}
        </Card>
      </div>
    );
  }

  const rejected = application?.status === "REJECTED";

  return (
    <div className="ledger-bg min-h-[calc(100vh-180px)] px-6 py-12">
      <div className="mx-auto max-w-2xl">
        <h1 className="font-display text-3xl font-semibold text-ink">{rejected ? "Apply to mentor again" : "Apply to mentor"}</h1>
        <p className="mt-1 text-ink-soft">Share your experience so we can match you with the right mentees.</p>

        {rejected && (
          <div role="status" className="mt-6 rounded-lg bg-clay/10 px-4 py-3 text-sm text-clay">
            <p className="font-medium">Your previous application was not approved.</p>
            {application?.rejectionReason && <p className="mt-1">Reason: {application.rejectionReason}</p>}
            <p className="mt-1">Update the details below and submit again.</p>
          </div>
        )}

        <form onSubmit={handleSubmit} className="mt-8 space-y-5">
          <Card>
            <Input label="Headline" required minLength={5} maxLength={150} value={headline} onChange={(e) => setHeadline(e.target.value)} placeholder="e.g. Boutique owner & textile entrepreneur, 12 years" />
            <div className="mt-4">
              <Textarea label="Your story" required minLength={30} maxLength={2000} rows={5} value={bio} onChange={(e) => setBio(e.target.value)} placeholder="What have you built? What can you help others avoid or do faster?" />
            </div>
            <div className="mt-4 grid grid-cols-2 gap-4">
              <Input label="Years of experience" type="number" min={0} max={60} required value={yearsExperience} onChange={(e) => setYearsExperience(Number(e.target.value))} />
              <Input label="LinkedIn (optional)" value={linkedinUrl} onChange={(e) => setLinkedinUrl(e.target.value)} placeholder="https://linkedin.com/in/…" />
            </div>
          </Card>

          <Card>
            <h2 className="font-display text-lg font-semibold text-ink">Areas of expertise</h2>
            <div className="mt-3 flex flex-wrap gap-2">
              {skills.map((skill) => (
                <button
                  key={skill.id}
                  type="button"
                  aria-pressed={expertiseIds.has(skill.id)}
                  onClick={() => toggleExpertise(skill.id)}
                  className={clsx(
                    "rounded-full border px-3 py-1.5 text-sm font-medium transition-colors",
                    expertiseIds.has(skill.id) ? "border-marigold bg-marigold/10 text-marigold-dark" : "border-paper-line text-ink-soft hover:border-ink"
                  )}
                >
                  {skill.name}
                </button>
              ))}
            </div>
          </Card>

          {error && <p role="alert" className="rounded-lg bg-clay/10 px-4 py-3 text-sm text-clay">{error}</p>}

          <Button type="submit" size="lg" className="w-full" isLoading={isSubmitting}>{rejected ? "Submit again" : "Submit Application"}</Button>
        </form>
      </div>
    </div>
  );
}
