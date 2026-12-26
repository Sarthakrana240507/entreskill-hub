"use client";

import { useState } from "react";
import clsx from "clsx";
import { api, apiErrorMessage } from "@/lib/api";
import { Card } from "@/components/ui/Card";
import Button from "@/components/ui/Button";
import { Input, Select, Textarea } from "@/components/ui/Input";
import type { BusinessIdea, Interest, Skill } from "@/lib/types";
import {
  PHASES,
  blankIdeaForm,
  blankStep,
  buildIdeaPayload,
  buildRoadmapPayload,
  ideaToForm,
  moveItem,
  validateIdeaForm,
  type IdeaFormState,
  type StepDraft,
} from "@/lib/ideaForm";

interface IdeaFormProps {
  /** The idea being edited, loaded with its skills, interests and roadmap. Omit to create a new one. */
  idea?: BusinessIdea;
  skills: Skill[];
  interests: Interest[];
  onSaved: (message: string) => void;
  onCancel: () => void;
}

export default function IdeaForm({ idea, skills, interests, onSaved, onCancel }: IdeaFormProps) {
  const [form, setForm] = useState<IdeaFormState>(() => (idea ? ideaToForm(idea) : blankIdeaForm()));
  // Set once the idea exists on the server, so a retry after a partial failure updates it instead of creating a second one.
  const [ideaId, setIdeaId] = useState<string | undefined>(idea?.id);
  const [roadmapId, setRoadmapId] = useState<string | undefined>(idea?.roadmap?.id);
  const [error, setError] = useState("");
  const [isSaving, setIsSaving] = useState(false);

  const set = <K extends keyof IdeaFormState>(key: K, value: IdeaFormState[K]) => setForm((f) => ({ ...f, [key]: value }));
  const setStep = (key: string, patch: Partial<StepDraft>) =>
    setForm((f) => ({ ...f, steps: f.steps.map((s) => (s.key === key ? { ...s, ...patch } : s)) }));

  function toggleSkill(id: string) {
    setForm((f) => {
      const skillsNext = { ...f.skills };
      if (id in skillsNext) delete skillsNext[id];
      else skillsNext[id] = 3;
      return { ...f, skills: skillsNext };
    });
  }

  function toggleInterest(id: string) {
    setForm((f) => ({ ...f, interests: f.interests.includes(id) ? f.interests.filter((x) => x !== id) : [...f.interests, id] }));
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    const problem = validateIdeaForm(form);
    if (problem) {
      setError(problem);
      return;
    }
    if (roadmapId && form.steps.length === 0) {
      setError("A roadmap needs at least one step. Add a step, or leave the roadmap as it is.");
      return;
    }

    setIsSaving(true);
    let id = ideaId;
    try {
      if (id) {
        await api.patch(`/ideas/${id}`, buildIdeaPayload(form));
      } else {
        const { data } = await api.post("/ideas", buildIdeaPayload(form));
        id = data.data.idea.id as string;
        setIdeaId(id);
      }
    } catch (err) {
      setError(apiErrorMessage(err, "Could not save this idea."));
      setIsSaving(false);
      return;
    }

    try {
      if (form.steps.length > 0) {
        if (roadmapId) {
          await api.patch(`/roadmaps/${roadmapId}`, buildRoadmapPayload(form));
        } else {
          const { data } = await api.post(`/ideas/${id}/roadmap`, buildRoadmapPayload(form));
          setRoadmapId(data.data.roadmap.id as string);
        }
      }
    } catch (err) {
      setError(`The idea was saved, but its roadmap was not: ${apiErrorMessage(err, "Could not save the roadmap.")} Fix the steps and save again.`);
      setIsSaving(false);
      return;
    }

    setIsSaving(false);
    onSaved(idea ? "Business idea updated." : "Business idea created.");
  }

  return (
    <Card className="mt-6">
      <form onSubmit={handleSubmit} className="space-y-6" aria-label={idea ? "Edit business idea" : "New business idea"}>
        <div className="space-y-4">
          <Input label="Title" required value={form.title} onChange={(e) => set("title", e.target.value)} />
          <Input label="Summary (short)" required value={form.summary} onChange={(e) => set("summary", e.target.value)} />
          <Textarea label="Full description" required rows={4} value={form.description} onChange={(e) => set("description", e.target.value)} />
          <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
            <Select label="Difficulty" value={form.difficulty} onChange={(e) => set("difficulty", e.target.value as IdeaFormState["difficulty"])}>
              <option value="BEGINNER">Beginner</option>
              <option value="INTERMEDIATE">Intermediate</option>
              <option value="ADVANCED">Advanced</option>
            </Select>
            <Input label="Category" required value={form.category} onChange={(e) => set("category", e.target.value)} />
            <Input label="Min cost (₹)" type="number" min={0} value={form.estimatedCostMin} onChange={(e) => set("estimatedCostMin", e.target.value)} />
            <Input label="Max cost (₹)" type="number" min={0} value={form.estimatedCostMax} onChange={(e) => set("estimatedCostMax", e.target.value)} />
          </div>
          <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
            <Input label="Days to launch" type="number" min={1} value={form.timeToLaunchDays} onChange={(e) => set("timeToLaunchDays", e.target.value)} />
          </div>
        </div>

        <fieldset>
          <legend className="text-sm font-medium text-ink">Skills this idea needs</legend>
          <p className="mt-1 text-xs text-ink-soft">The recommender scores an idea against these. Set how important each one is (1 = nice to have, 5 = essential).</p>
          <div className="mt-3 flex flex-wrap gap-2">
            {skills.map((skill) => {
              const selected = skill.id in form.skills;
              return (
                <div key={skill.id} className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => toggleSkill(skill.id)}
                    aria-pressed={selected}
                    className={clsx(
                      "rounded-full border px-3 py-1.5 text-sm font-medium transition-colors",
                      selected ? "border-marigold bg-marigold/10 text-marigold-dark" : "border-paper-line text-ink-soft hover:border-ink"
                    )}
                  >
                    {skill.name}
                  </button>
                  {selected && (
                    <select
                      aria-label={`Importance of ${skill.name}`}
                      value={form.skills[skill.id]}
                      onChange={(e) => set("skills", { ...form.skills, [skill.id]: Number(e.target.value) })}
                      className="rounded-lg border border-paper-line bg-white px-2 py-1 text-sm text-ink"
                    >
                      {[1, 2, 3, 4, 5].map((n) => (
                        <option key={n} value={n}>
                          {n}
                        </option>
                      ))}
                    </select>
                  )}
                </div>
              );
            })}
          </div>
        </fieldset>

        <fieldset>
          <legend className="text-sm font-medium text-ink">Interests it appeals to</legend>
          <div className="mt-3 flex flex-wrap gap-2">
            {interests.map((interest) => {
              const selected = form.interests.includes(interest.id);
              return (
                <button
                  key={interest.id}
                  type="button"
                  onClick={() => toggleInterest(interest.id)}
                  aria-pressed={selected}
                  className={clsx(
                    "rounded-full border px-3 py-1.5 text-sm font-medium transition-colors",
                    selected ? "border-workshop bg-workshop/10 text-workshop-dark" : "border-paper-line text-ink-soft hover:border-ink"
                  )}
                >
                  {interest.name}
                </button>
              );
            })}
          </div>
        </fieldset>

        <fieldset>
          <legend className="text-sm font-medium text-ink">Launch roadmap</legend>
          <p className="mt-1 text-xs text-ink-soft">
            Learners cannot start an idea without a roadmap. Steps run in the order shown. Removing a step also removes it from the progress of learners who already started.
          </p>
          {form.steps.length > 0 && (
            <div className="mt-3">
              <Input label="Roadmap title" value={form.roadmapTitle} placeholder={`${form.title.trim() || "Idea"} roadmap`} onChange={(e) => set("roadmapTitle", e.target.value)} />
            </div>
          )}
          <ol className="mt-3 space-y-3">
            {form.steps.map((step, i) => (
              <li key={step.key} className="rounded-lg border border-paper-line bg-paper/60 p-4">
                <div className="flex items-center justify-between gap-2">
                  <h3 className="font-display text-sm font-semibold text-ink">Step {i + 1}</h3>
                  <div className="flex gap-1">
                    <Button type="button" size="sm" variant="ghost" aria-label={`Move step ${i + 1} up`} disabled={i === 0} onClick={() => set("steps", moveItem(form.steps, i, -1))}>
                      Up
                    </Button>
                    <Button type="button" size="sm" variant="ghost" aria-label={`Move step ${i + 1} down`} disabled={i === form.steps.length - 1} onClick={() => set("steps", moveItem(form.steps, i, 1))}>
                      Down
                    </Button>
                    <Button type="button" size="sm" variant="ghost" aria-label={`Remove step ${i + 1}`} onClick={() => set("steps", form.steps.filter((s) => s.key !== step.key))}>
                      Remove
                    </Button>
                  </div>
                </div>
                <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-3">
                  <Select label="Phase" value={step.phase} onChange={(e) => setStep(step.key, { phase: e.target.value as StepDraft["phase"] })}>
                    {PHASES.map((p) => (
                      <option key={p.value} value={p.value}>
                        {p.label}
                      </option>
                    ))}
                  </Select>
                  <div className="sm:col-span-2">
                    <Input label="Step title" value={step.title} onChange={(e) => setStep(step.key, { title: e.target.value })} />
                  </div>
                </div>
                <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-4">
                  <div className="sm:col-span-3">
                    <Textarea label="What the learner does" rows={2} value={step.description} onChange={(e) => setStep(step.key, { description: e.target.value })} />
                  </div>
                  <Input label="Days" type="number" min={1} value={step.estDays} onChange={(e) => setStep(step.key, { estDays: e.target.value })} />
                </div>
              </li>
            ))}
          </ol>
          <Button type="button" size="sm" variant="outline" className="mt-3" onClick={() => set("steps", [...form.steps, blankStep()])}>
            + Add a step
          </Button>
        </fieldset>

        <label className="flex items-start gap-3 text-sm text-ink">
          <input type="checkbox" checked={form.isPublished} onChange={(e) => set("isPublished", e.target.checked)} className="mt-1 h-4 w-4 accent-marigold" />
          <span>
            <span className="font-medium">Published</span>
            <span className="block text-xs text-ink-soft">Unpublished ideas are drafts: only admins can see them.</span>
          </span>
        </label>

        {error && (
          <p role="alert" className="rounded-lg bg-clay/10 px-4 py-3 text-sm text-clay">
            {error}
          </p>
        )}

        <div className="flex flex-wrap gap-3">
          <Button type="submit" isLoading={isSaving}>
            {idea ? "Save changes" : "Create idea"}
          </Button>
          <Button type="button" variant="ghost" onClick={onCancel} disabled={isSaving}>
            Cancel
          </Button>
        </div>
      </form>
    </Card>
  );
}
