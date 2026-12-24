"use client";

import { useEffect, useState } from "react";
import { api, apiErrorMessage } from "@/lib/api";
import { useAuth } from "@/context/AuthContext";
import { Card, Pill, StampBadge } from "@/components/ui/Card";
import { Select } from "@/components/ui/Input";
import Button from "@/components/ui/Button";
import StatusBadge from "@/components/mentors/StatusBadge";
import ReportButton from "@/components/ReportButton";
import type { Resource } from "@/lib/types";
import { Video, FileText, ListChecks, Check } from "lucide-react";

const typeConfig = {
  VIDEO: { icon: Video, label: "Video", color: "text-clay" },
  ARTICLE: { icon: FileText, label: "Article", color: "text-marigold" },
  CHECKLIST: { icon: ListChecks, label: "Checklist", color: "text-workshop" },
};

export default function ResourcesPage() {
  const { user } = useAuth();
  const [resources, setResources] = useState<Resource[]>([]);
  const [type, setType] = useState("");
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState("");
  const [completing, setCompleting] = useState<string | null>(null);

  useEffect(() => {
    // Ignore a response that arrives after the filter (or the signed-in user) changed again.
    let cancelled = false;
    async function load() {
      setIsLoading(true);
      setError("");
      try {
        const { data } = await api.get("/resources", { params: type ? { type } : {} });
        if (!cancelled) setResources(data.data.resources);
      } catch (err) {
        if (!cancelled) setError(apiErrorMessage(err, "Could not load resources."));
      } finally {
        if (!cancelled) setIsLoading(false);
      }
    }
    load();
    return () => {
      cancelled = true;
    };
  }, [type, user?.id]);

  async function markComplete(id: string) {
    setCompleting(id);
    setError("");
    try {
      await api.post(`/resources/${id}/complete`);
      setResources((prev) => prev.map((r) => (r.id === id ? { ...r, isComplete: true } : r)));
    } catch (err) {
      setError(apiErrorMessage(err, "Could not mark this resource as complete."));
    } finally {
      setCompleting(null);
    }
  }

  return (
    <div className="ledger-bg min-h-[calc(100vh-180px)] px-6 py-12">
      <div className="mx-auto max-w-4xl">
        <h1 className="font-display text-3xl font-semibold text-ink">Learning Resources</h1>
        <p className="mt-1 text-ink-soft">Free videos, articles, and checklists curated by mentors and the EntreSkill Hub team.</p>

        <div className="mt-6 max-w-xs">
          <Select aria-label="Filter by type" value={type} onChange={(e) => setType(e.target.value)}>
            <option value="">All types</option>
            <option value="VIDEO">Videos</option>
            <option value="ARTICLE">Articles</option>
            <option value="CHECKLIST">Checklists</option>
          </Select>
        </div>

        {error && <p role="alert" className="mt-6 rounded-lg bg-clay/10 px-4 py-3 text-sm text-clay">{error}</p>}

        <div className="mt-6 space-y-3">
          {isLoading ? (
            [1, 2, 3].map((i) => <div key={i} className="h-20 animate-pulse rounded-card border border-paper-line bg-white" />)
          ) : resources.length === 0 ? (
            <Card className="text-center text-ink-soft">No resources available for this filter yet.</Card>
          ) : (
            resources.map((r) => {
              const config = typeConfig[r.type];
              const Icon = config.icon;
              const canComplete = Boolean(user) && r.status === "APPROVED";
              return (
                <Card key={r.id} className="flex flex-wrap items-center gap-4">
                  <Icon size={22} className={config.color} aria-hidden />
                  <a href={r.url} target="_blank" rel="noopener noreferrer" className="flex-1 hover:underline">
                    <h3 className="font-display text-base font-semibold text-ink">{r.title}</h3>
                    {r.description && <p className="text-sm text-ink-soft">{r.description}</p>}
                    {r.businessIdea && <p className="mt-0.5 text-xs text-ink-soft">For: {r.businessIdea.title}</p>}
                  </a>
                  <div className="flex shrink-0 flex-col items-end gap-2 sm:flex-row sm:items-center">
                    {r.status !== "APPROVED" && <StatusBadge status={r.status} />}
                    <Pill>{config.label}</Pill>
                    {canComplete &&
                      (r.isComplete ? (
                        <StampBadge tone="workshop"><Check size={12} aria-hidden /> Completed</StampBadge>
                      ) : (
                        <Button size="sm" variant="outline" isLoading={completing === r.id} onClick={() => markComplete(r.id)}>
                          Mark complete
                        </Button>
                      ))}
                  </div>
                  {r.status === "APPROVED" && (
                    <div className="basis-full pl-[38px]">
                      <ReportButton targetType="RESOURCE" targetId={r.id} subject={`the resource "${r.title}"`} />
                    </div>
                  )}
                </Card>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
}
