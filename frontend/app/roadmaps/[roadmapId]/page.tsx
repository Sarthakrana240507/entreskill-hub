"use client";

import { useEffect, useState } from "react";
import { useParams, useSearchParams } from "next/navigation";
import { useRequireAuth } from "@/lib/useRequireAuth";
import { api, apiErrorMessage } from "@/lib/api";
import { Card } from "@/components/ui/Card";
import ProgressBar from "@/components/ui/ProgressBar";
import RoadmapStepList from "@/components/ideas/RoadmapStepList";
import type { UserRoadmap } from "@/lib/types";
import { useDocumentTitle } from "@/lib/useDocumentTitle";
import ButtonLink from "@/components/ui/ButtonLink";
import { PageLoading } from "@/components/ui/Loading";

export default function RoadmapProgressPage() {
  const { user, isLoading: authLoading } = useRequireAuth();
  const params = useParams();
  const searchParams = useSearchParams();
  const userRoadmapId = searchParams.get("userRoadmapId");

  const [userRoadmap, setUserRoadmap] = useState<UserRoadmap | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState(""); // page-level load failure
  const [actionError, setActionError] = useState(""); // a failed step toggle must not blank the page
  const [pendingStepId, setPendingStepId] = useState<string | null>(null);

  useDocumentTitle(userRoadmap?.roadmap.businessIdea?.title ? `${userRoadmap.roadmap.businessIdea.title} roadmap` : undefined);

  useEffect(() => {
    if (!user) return;
    async function load() {
      try {
        const { data } = await api.get("/roadmaps/progress/mine");
        const match = data.data.userRoadmaps.find(
          (ur: UserRoadmap) => ur.id === userRoadmapId || ur.roadmap.id === params.roadmapId
        );
        setUserRoadmap(match || null);
      } catch (err) {
        setError(apiErrorMessage(err, "Could not load roadmap progress."));
      } finally {
        setIsLoading(false);
      }
    }
    load();
  }, [user, userRoadmapId, params.roadmapId]);

  async function handleToggleStep(stepId: string, isComplete: boolean) {
    if (!userRoadmap || pendingStepId) return;
    setActionError("");
    setPendingStepId(stepId);
    try {
      const { data } = await api.patch(`/roadmaps/progress/${userRoadmap.id}/steps/${stepId}`, { isComplete });
      const updated: UserRoadmap = data.data.userRoadmap;
      // Keep the steps we already have if a response ever omits them (never render an empty list).
      setUserRoadmap({ ...updated, roadmap: { ...updated.roadmap, steps: updated.roadmap?.steps?.length ? updated.roadmap.steps : userRoadmap.roadmap.steps } });
    } catch (err) {
      setActionError(apiErrorMessage(err, "Could not update this step."));
    } finally {
      setPendingStepId(null);
    }
  }

  if (authLoading || isLoading) return <PageLoading />;
  if (error) {
    return (
      <div className="px-6 py-24 text-center">
        <h1 className="font-display text-2xl font-semibold text-ink">We couldn&apos;t load this roadmap</h1>
        <p role="alert" className="mt-2 text-clay">{error}</p>
        <div className="mt-6"><ButtonLink href="/dashboard" variant="outline">Back to your dashboard</ButtonLink></div>
      </div>
    );
  }
  if (!userRoadmap) {
    return (
      <div className="px-6 py-24 text-center">
        <h1 className="font-display text-2xl font-semibold text-ink">Roadmap not started yet</h1>
        <p className="mt-2 text-ink-soft">Open a business idea and choose &ldquo;Start This Roadmap&rdquo; to begin tracking your progress.</p>
        <div className="mt-6"><ButtonLink href="/ideas">Browse business ideas</ButtonLink></div>
      </div>
    );
  }

  const steps = userRoadmap.roadmap.steps || [];
  const completedStepIds = new Set(userRoadmap.stepProgress.filter((sp) => sp.isComplete).map((sp) => sp.roadmapStepId));

  return (
    <div className="ledger-bg min-h-[calc(100vh-180px)] px-6 py-12">
      <div className="mx-auto max-w-3xl">
        <h1 className="font-display text-3xl font-semibold text-ink">{userRoadmap.roadmap.businessIdea?.title}</h1>
        <p className="mt-1 text-ink-soft">{userRoadmap.roadmap.title}</p>

        <Card className="mt-6">
          <ProgressBar value={userRoadmap.progressPct} label="Overall progress" tone="workshop" />
        </Card>

        <Card className="mt-6">
          <h2 className="mb-4 font-display text-lg font-semibold text-ink">Tap a step to mark it complete</h2>
          {actionError && <p role="alert" className="mb-4 rounded-lg bg-clay/10 px-3 py-2 text-sm text-clay">{actionError}</p>}
          <RoadmapStepList
            steps={steps}
            completedStepIds={completedStepIds}
            onToggleStep={handleToggleStep}
            pendingStepId={pendingStepId}
          />
        </Card>
      </div>
    </div>
  );
}