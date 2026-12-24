"use client";

import { useEffect, useState } from "react";
import { api, apiErrorMessage } from "@/lib/api";
import { Card } from "@/components/ui/Card";
import { Input, Select, Textarea } from "@/components/ui/Input";
import Button from "@/components/ui/Button";
import type { Resource } from "@/lib/types";

interface ResourceFormProps {
  onCreated: (resource: Resource) => void;
  /** Explains what happens after submitting (mentors need approval, admins don't). */
  note: string;
}

/** Upload form shared by the mentor dashboard and the admin content page. */
export default function ResourceForm({ onCreated, note }: ResourceFormProps) {
  const [title, setTitle] = useState("");
  const [type, setType] = useState("ARTICLE");
  const [url, setUrl] = useState("");
  const [description, setDescription] = useState("");
  const [ideaId, setIdeaId] = useState("");
  const [ideas, setIdeas] = useState<Array<{ id: string; title: string }>>([]);
  const [error, setError] = useState("");
  const [done, setDone] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);

  useEffect(() => {
    api
      .get("/ideas", { params: { limit: 100 } })
      .then((res) => setIdeas(res.data.data.ideas))
      .catch(() => {}); // the idea link is optional; the form still works without it
  }, []);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    setDone("");
    setIsSubmitting(true);
    try {
      const { data } = await api.post("/resources", {
        title,
        type,
        url,
        description: description.trim() || undefined,
        businessIdeaId: ideaId || undefined,
      });
      onCreated(data.data.resource);
      setDone(note);
      setTitle("");
      setUrl("");
      setDescription("");
      setIdeaId("");
    } catch (err) {
      setError(apiErrorMessage(err, "Could not add this resource."));
    } finally {
      setIsSubmitting(false);
    }
  }

  return (
    <Card>
      <h2 className="font-display text-lg font-semibold text-ink">Add a resource</h2>
      <form onSubmit={handleSubmit} className="mt-4 space-y-4">
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
          <div className="sm:col-span-2">
            <Input label="Title" required minLength={3} maxLength={150} value={title} onChange={(e) => setTitle(e.target.value)} />
          </div>
          <Select label="Type" value={type} onChange={(e) => setType(e.target.value)}>
            <option value="ARTICLE">Article</option>
            <option value="VIDEO">Video</option>
            <option value="CHECKLIST">Checklist</option>
          </Select>
        </div>
        <Input label="Link" type="url" required value={url} onChange={(e) => setUrl(e.target.value)} placeholder="https://…" />
        <Textarea label="Description (optional)" rows={2} maxLength={1000} value={description} onChange={(e) => setDescription(e.target.value)} />
        {ideas.length > 0 && (
          <Select label="Related business idea (optional)" value={ideaId} onChange={(e) => setIdeaId(e.target.value)}>
            <option value="">Not linked to a specific idea</option>
            {ideas.map((i) => (
              <option key={i.id} value={i.id}>{i.title}</option>
            ))}
          </Select>
        )}
        {error && <p role="alert" className="rounded-lg bg-clay/10 px-3 py-2 text-sm text-clay">{error}</p>}
        {done && <p role="status" className="rounded-lg bg-workshop/10 px-3 py-2 text-sm text-workshop-dark">{done}</p>}
        <Button type="submit" isLoading={isSubmitting}>Add resource</Button>
      </form>
    </Card>
  );
}
