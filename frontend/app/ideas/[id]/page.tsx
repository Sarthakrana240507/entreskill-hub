"use client";

import { useEffect, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import { api, apiErrorMessage } from "@/lib/api";
import { useAuth } from "@/context/AuthContext";
import { Card, Pill, StampBadge } from "@/components/ui/Card";
import Button from "@/components/ui/Button";
import RoadmapStepList from "@/components/ideas/RoadmapStepList";
import type { BusinessIdea } from "@/lib/types";
import { IndianRupee, Clock, Bookmark, FileText, Video, ListChecks } from "lucide-react";
import Link from "next/link";
import { formatRupees } from "@/lib/format";
import { useDocumentTitle } from "@/lib/useDocumentTitle";
import ButtonLink from "@/components/ui/ButtonLink";
import clsx from "clsx";
import { PageLoading } from "@/components/ui/Loading";

const resourceIcon = { VIDEO: Video, ARTICLE: FileText, CHECKLIST: ListChecks };

export default function IdeaDetailPage() {
  const params = useParams();
  const router = useRouter();
  const { user } = useAuth();
  const [idea, setIdea] = useState<BusinessIdea | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState("");
  const [isStarting, setIsStarting] = useState(false);
  const [startedHref, setStartedHref] = useState("");
  const [bookmarked, setBookmarked] = useState(false);
  const [isBookmarking, setIsBookmarking] = useState(false);
  const [actionError, setActionError] = useState("");

  useDocumentTitle(idea?.title);

  useEffect(() => {
    async function load() {
      try {
        const { data } = await api.get(`/ideas/${params.id}`);
        setIdea(data.data.idea);
        setBookmarked(Boolean(data.data.idea.isBookmarked));
      } catch (err) {
        setError(apiErrorMessage(err, "Could not load this business idea."));
      } finally {
        setIsLoading(false);
      }
    }
    load();
  }, [params.id]);

  async function handleStartRoadmap() {
    if (!user) {
      router.push("/login");
      return;
    }
    if (!idea?.roadmap) return;
    if (isStarting) return;
    setIsStarting(true);
    setActionError("");
    try {
      const { data } = await api.post(`/roadmaps/${idea.roadmap.id}/start`);
      setStartedHref(`/roadmaps/${idea.roadmap.id}?userRoadmapId=${data.data.userRoadmap.id}`);
    } catch (err) {
      // A failed action must not replace the whole page with an error.
      setActionError(apiErrorMessage(err, "Could not start this roadmap."));
    } finally {
      setIsStarting(false);
    }
  }

  async function toggleBookmark() {
    if (!user) {
      router.push("/login");
      return;
    }
    if (isBookmarking) return;
    setIsBookmarking(true);
    setActionError("");
    try {
      const { data } = await api.post(`/ideas/${idea!.id}/bookmark`);
      setBookmarked(data.data.bookmarked);
    } catch (err) {
      setActionError(apiErrorMessage(err, "Could not update your bookmark."));
    } finally {
      setIsBookmarking(false);
    }
  }

  if (isLoading) return <PageLoading />;
  if (error || !idea) {
    return (
      <div className="px-6 py-24 text-center">
        <h1 className="font-display text-2xl font-semibold text-ink">We couldn&apos;t open this idea</h1>
        <p role="alert" className="mt-2 text-clay">{error || "Idea not found."}</p>
        <div className="mt-6"><ButtonLink href="/ideas" variant="outline">Browse all business ideas</ButtonLink></div>
      </div>
    );
  }

  return (
    <div className="ledger-bg min-h-[calc(100vh-180px)] px-6 py-12">
      <div className="mx-auto max-w-4xl">
        <div className="mb-6 flex items-start justify-between gap-4">
          <div>
            {typeof idea.matchScore === "number" && (
              <div className="mb-3"><StampBadge tone="workshop">{idea.matchScore}% Match for You</StampBadge></div>
            )}
            <h1 className="font-display text-4xl font-semibold text-ink">{idea.title}</h1>
            <p className="mt-2 max-w-2xl text-ink-soft">{idea.summary}</p>
          </div>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={toggleBookmark}
            isLoading={isBookmarking}
            aria-pressed={bookmarked}
            className="shrink-0"
          >
            <Bookmark size={16} className={clsx("mr-1.5", bookmarked && "fill-marigold text-marigold")} aria-hidden />
            {bookmarked ? "Saved" : "Save idea"}
          </Button>
        </div>

        {actionError && <p role="alert" className="mb-6 rounded-lg bg-clay/10 px-4 py-3 text-sm text-clay">{actionError}</p>}

        <div className="mb-8 flex flex-wrap gap-3">
          <Pill>{idea.category}</Pill>
          <Pill>{idea.difficulty}</Pill>
          <Pill><IndianRupee size={12} className="mr-1 inline" />{formatRupees(idea.estimatedCostMin).replace("₹", "")} – {formatRupees(idea.estimatedCostMax).replace("₹", "")}</Pill>
          <Pill><Clock size={12} className="mr-1 inline" />~{idea.timeToLaunchDays} days</Pill>
        </div>

        <Card className="mb-8">
          <h2 className="font-display text-xl font-semibold text-ink">About this business</h2>
          <p className="mt-3 text-sm leading-relaxed text-ink-soft">{idea.description}</p>

          {idea.ideaSkills && idea.ideaSkills.length > 0 && (
            <div className="mt-5 border-t border-paper-line pt-4">
              <h3 className="text-xs font-mono uppercase tracking-wider text-ink-soft">Skills used</h3>
              <div className="mt-2 flex flex-wrap gap-2">
                {idea.ideaSkills.map((s) => <Pill key={s.skill.id}>{s.skill.name}</Pill>)}
              </div>
            </div>
          )}
        </Card>

        {idea.roadmap && (
          <Card className="mb-8">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h2 className="font-display text-xl font-semibold text-ink">{idea.roadmap.title}</h2>
              {startedHref ? (
                <ButtonLink href={startedHref} size="sm">Open your roadmap</ButtonLink>
              ) : (
                <Button size="sm" onClick={handleStartRoadmap} isLoading={isStarting}>Start This Roadmap</Button>
              )}
            </div>
            {startedHref && (
              <p role="status" className="mt-3 rounded-lg bg-workshop/10 px-3 py-2 text-sm text-workshop-dark">
                Roadmap started. Tick off steps as you finish them from <Link href={startedHref} className="font-medium underline">your roadmap</Link>, or find it on your <Link href="/dashboard" className="font-medium underline">dashboard</Link>.
              </p>
            )}
            <div className="mt-6">
              <RoadmapStepList steps={idea.roadmap.steps} />
            </div>
          </Card>
        )}

        {idea.resources && idea.resources.length > 0 && (
          <Card>
            <h2 className="font-display text-xl font-semibold text-ink">Learning resources</h2>
            <div className="mt-4 space-y-3">
              {idea.resources.map((r) => {
                const Icon = resourceIcon[r.type];
                return (
                  <a
                    key={r.id}
                    href={r.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="flex items-center gap-3 rounded-lg border border-paper-line p-3 transition-colors hover:border-marigold"
                  >
                    <Icon size={18} className="text-marigold" />
                    <div>
                      <p className="text-sm font-medium text-ink">{r.title}</p>
                      {r.description && <p className="text-xs text-ink-soft">{r.description}</p>}
                    </div>
                  </a>
                );
              })}
            </div>
          </Card>
        )}
      </div>
    </div>
  );
}
