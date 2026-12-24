"use client";

import { useEffect, useState } from "react";
import { api, apiErrorMessage } from "@/lib/api";
import { Card, Pill } from "@/components/ui/Card";
import Button from "@/components/ui/Button";
import ConfirmButton from "@/components/ui/ConfirmButton";
import StatusBadge from "@/components/mentors/StatusBadge";
import ResourceForm from "@/components/resources/ResourceForm";
import type { Resource } from "@/lib/types";
import clsx from "clsx";

type Tab = "PENDING" | "APPROVED" | "REJECTED" | "ALL";

const TABS: Array<{ id: Tab; label: string; empty: string }> = [
  { id: "PENDING", label: "Awaiting approval", empty: "No content awaiting approval." },
  { id: "APPROVED", label: "Approved", empty: "No approved resources." },
  { id: "REJECTED", label: "Rejected", empty: "No rejected resources." },
  { id: "ALL", label: "All", empty: "No resources yet." },
];

export default function AdminResourcesPage() {
  const [tab, setTab] = useState<Tab>("PENDING");
  const [resources, setResources] = useState<Resource[]>([]);
  const [error, setError] = useState("");
  const [isLoading, setIsLoading] = useState(true);
  const [processingId, setProcessingId] = useState<string | null>(null);
  const [reloadKey, setReloadKey] = useState(0);

  useEffect(() => {
    let cancelled = false;
    setIsLoading(true);
    setError("");
    api
      .get("/resources", { params: { limit: 100, ...(tab === "ALL" ? {} : { status: tab }) } })
      .then((res) => {
        if (!cancelled) setResources(res.data.data.resources);
      })
      .catch((err) => {
        if (!cancelled) setError(apiErrorMessage(err, "Could not load resources."));
      })
      .finally(() => {
        if (!cancelled) setIsLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [tab, reloadKey]);

  async function review(id: string, status: "APPROVED" | "REJECTED") {
    setProcessingId(id);
    setError("");
    try {
      await api.patch(`/resources/${id}/review`, { status });
      setReloadKey((k) => k + 1);
    } catch (err) {
      setError(apiErrorMessage(err, "Could not process this resource."));
    } finally {
      setProcessingId(null);
    }
  }

  async function remove(id: string) {
    setProcessingId(id);
    setError("");
    try {
      await api.delete(`/resources/${id}`);
      setResources((prev) => prev.filter((r) => r.id !== id));
    } catch (err) {
      setError(apiErrorMessage(err, "Could not delete this resource."));
    } finally {
      setProcessingId(null);
    }
  }

  const current = TABS.find((t) => t.id === tab)!;

  return (
    <div>
      <h1 className="font-display text-2xl font-semibold text-ink">Content</h1>
      <p className="mt-1 text-ink-soft">Approve what mentors upload, and add or remove resources yourself.</p>

      <div className="mt-6">
        <ResourceForm onCreated={() => setReloadKey((k) => k + 1)} note="Added. Admin resources are published straight away." />
      </div>

      <div role="tablist" aria-label="Resource status" className="mt-8 flex flex-wrap gap-2">
        {TABS.map((t) => (
          <button
            key={t.id}
            role="tab"
            aria-selected={tab === t.id}
            onClick={() => setTab(t.id)}
            className={clsx(
              "rounded-full border px-4 py-1.5 text-sm font-medium transition-colors",
              tab === t.id ? "border-ink bg-ink text-paper" : "border-paper-line text-ink-soft hover:border-ink"
            )}
          >
            {t.label}
          </button>
        ))}
      </div>

      {error && <p role="alert" className="mt-4 rounded-lg bg-clay/10 px-4 py-3 text-sm text-clay">{error}</p>}

      <div className="mt-6 space-y-4">
        {isLoading ? (
          <div className="h-24 animate-pulse rounded-card border border-paper-line bg-white" />
        ) : resources.length === 0 ? (
          <Card className="text-center text-ink-soft">{current.empty}</Card>
        ) : (
          resources.map((r) => (
            <Card key={r.id}>
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <h3 className="font-display text-base font-semibold text-ink">{r.title}</h3>
                    <Pill>{r.type.charAt(0) + r.type.slice(1).toLowerCase()}</Pill>
                    <StatusBadge status={r.status} />
                  </div>
                  {r.description && <p className="mt-1 text-sm text-ink-soft">{r.description}</p>}
                  <a href={r.url} target="_blank" rel="noopener noreferrer" className="mt-1 block break-all text-xs text-marigold hover:underline">
                    {r.url}
                  </a>
                  {r.businessIdea && <p className="mt-1 text-xs text-ink-soft">Linked to: {r.businessIdea.title}</p>}
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  {r.status !== "APPROVED" && (
                    <Button size="sm" onClick={() => review(r.id, "APPROVED")} isLoading={processingId === r.id}>Approve</Button>
                  )}
                  {r.status !== "REJECTED" && (
                    <Button size="sm" variant="outline" onClick={() => review(r.id, "REJECTED")} isLoading={processingId === r.id}>
                      {r.status === "APPROVED" ? "Unpublish" : "Reject"}
                    </Button>
                  )}
                  <ConfirmButton label="Delete" confirmLabel="Yes, delete" isLoading={processingId === r.id} onConfirm={() => remove(r.id)} />
                </div>
              </div>
            </Card>
          ))
        )}
      </div>
    </div>
  );
}
