"use client";

import { useCallback, useEffect, useState } from "react";
import { api, apiErrorMessage } from "@/lib/api";
import { Card, Pill } from "@/components/ui/Card";
import Button from "@/components/ui/Button";
import ConfirmButton from "@/components/ui/ConfirmButton";
import Pager from "@/components/ui/Pager";
import IdeaForm from "@/components/admin/IdeaForm";
import type { BusinessIdea, Interest, Skill } from "@/lib/types";

const PAGE_SIZE = 20;

export default function AdminIdeasPage() {
  const [ideas, setIdeas] = useState<BusinessIdea[]>([]);
  const [page, setPage] = useState(1);
  const [pagination, setPagination] = useState({ totalPages: 1, total: 0 });
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");
  const [isLoading, setIsLoading] = useState(true);
  const [skills, setSkills] = useState<Skill[]>([]);
  const [interests, setInterests] = useState<Interest[]>([]);
  // "new" shows the empty form; an idea shows the form filled in for editing; null shows neither.
  const [editing, setEditing] = useState<"new" | BusinessIdea | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  const loadIdeas = useCallback(async () => {
    setIsLoading(true);
    try {
      const { data } = await api.get("/ideas", { params: { limit: PAGE_SIZE, page, includeDrafts: true } });
      setIdeas(data.data.ideas);
      setPagination({ totalPages: data.data.pagination.totalPages, total: data.data.pagination.total });
    } catch (err) {
      setError(apiErrorMessage(err, "Could not load business ideas."));
    } finally {
      setIsLoading(false);
    }
  }, [page]);

  useEffect(() => {
    loadIdeas();
  }, [loadIdeas]);

  // The skill and interest catalogues are needed by the form; load them once.
  useEffect(() => {
    Promise.all([api.get("/profile/skills"), api.get("/profile/interests")])
      .then(([s, i]) => {
        setSkills(s.data.data.skills);
        setInterests(i.data.data.interests);
      })
      .catch((err) => setError(apiErrorMessage(err, "Could not load the skill and interest lists.")));
  }, []);

  async function openEditor(idea: BusinessIdea) {
    setError("");
    setSuccess("");
    setBusyId(idea.id);
    try {
      // The list does not carry interests or the roadmap, so fetch the whole idea.
      const { data } = await api.get(`/ideas/${idea.id}`);
      setEditing(data.data.idea);
    } catch (err) {
      setError(apiErrorMessage(err, "Could not open this idea."));
    } finally {
      setBusyId(null);
    }
  }

  async function togglePublished(idea: BusinessIdea) {
    setError("");
    setSuccess("");
    setBusyId(idea.id);
    try {
      await api.patch(`/ideas/${idea.id}`, { isPublished: !idea.isPublished });
      setIdeas((prev) => prev.map((i) => (i.id === idea.id ? { ...i, isPublished: !idea.isPublished } : i)));
      setSuccess(idea.isPublished ? "Idea unpublished. Only admins can see it now." : "Idea published. Everyone can see it now.");
    } catch (err) {
      setError(apiErrorMessage(err, "Could not change whether this idea is published."));
    } finally {
      setBusyId(null);
    }
  }

  async function handleDelete(id: string) {
    setError("");
    setSuccess("");
    try {
      await api.delete(`/ideas/${id}`);
      setSuccess("Business idea deleted.");
      // Reload so the page and the count stay right (and step back if that was the last idea on the page).
      if (ideas.length === 1 && page > 1) setPage(page - 1);
      else loadIdeas();
    } catch (err) {
      setError(apiErrorMessage(err, "Could not delete this idea."));
    }
  }

  function handleSaved(message: string) {
    setEditing(null);
    setError("");
    setSuccess(message);
    loadIdeas();
  }

  return (
    <div>
      <div className="flex items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-semibold text-ink">Business Ideas</h1>
          <p className="mt-1 text-ink-soft">Curate the idea catalogue users see in their recommendations. Drafts are marked and visible only to admins.</p>
        </div>
        <Button onClick={() => (editing ? setEditing(null) : setEditing("new"))}>{editing ? "Cancel" : "+ New Idea"}</Button>
      </div>

      {error && <p role="alert" className="mt-4 rounded-lg bg-clay/10 px-4 py-3 text-sm text-clay">{error}</p>}
      {success && <p role="status" className="mt-4 rounded-lg bg-workshop/10 px-4 py-3 text-sm text-workshop-dark">{success}</p>}

      {editing && (
        <IdeaForm
          key={editing === "new" ? "new" : editing.id}
          idea={editing === "new" ? undefined : editing}
          skills={skills}
          interests={interests}
          onSaved={handleSaved}
          onCancel={() => setEditing(null)}
        />
      )}

      <div className="mt-6 space-y-3">
        {isLoading ? (
          <div className="h-24 animate-pulse rounded-card border border-paper-line bg-white" />
        ) : ideas.length === 0 ? (
          <Card className="text-center text-ink-soft">No business ideas yet. Use &ldquo;+ New Idea&rdquo; above to add the first one.</Card>
        ) : (
          ideas.map((idea) => (
            <Card key={idea.id} className="flex flex-wrap items-center justify-between gap-4">
              <div className="min-w-0">
                <h3 className="font-display text-base font-semibold text-ink">{idea.title}</h3>
                <p className="line-clamp-1 text-sm text-ink-soft">{idea.summary}</p>
                <div className="mt-1 flex flex-wrap gap-2">
                  {!idea.isPublished && <Pill className="bg-clay/10 text-clay">Draft</Pill>}
                  <Pill>{idea.category}</Pill>
                  <Pill>{idea.difficulty}</Pill>
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <Button size="sm" variant="outline" onClick={() => openEditor(idea)} disabled={busyId === idea.id} aria-label={`Edit ${idea.title}`}>
                  Edit
                </Button>
                <Button size="sm" variant="outline" onClick={() => togglePublished(idea)} disabled={busyId === idea.id} aria-label={`${idea.isPublished ? "Unpublish" : "Publish"} ${idea.title}`}>
                  {idea.isPublished ? "Unpublish" : "Publish"}
                </Button>
                <ConfirmButton label="Delete" confirmLabel="Yes, delete" variant="danger" onConfirm={() => handleDelete(idea.id)} />
              </div>
            </Card>
          ))
        )}
      </div>

      <Pager page={page} totalPages={pagination.totalPages} total={pagination.total} noun="ideas" onChange={setPage} disabled={isLoading} />
    </div>
  );
}
