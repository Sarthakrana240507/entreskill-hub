import type { BusinessIdea, RoadmapStep } from "@/lib/types";

export type Phase = RoadmapStep["phase"];

export const PHASES: Array<{ value: Phase; label: string }> = [
  { value: "VALIDATION", label: "Validation" },
  { value: "SKILLS_TOOLS", label: "Skills & Tools" },
  { value: "LEGAL", label: "Legal & Registration" },
  { value: "COST", label: "Cost Estimation" },
  { value: "MARKETING", label: "Marketing Basics" },
  { value: "LAUNCH", label: "Launch" },
];

/** One roadmap step as the form holds it. `key` is a local identity for React; `id` exists once the step is saved. */
export interface StepDraft {
  key: string;
  id?: string;
  phase: Phase;
  title: string;
  description: string;
  estDays: string;
}

export interface IdeaFormState {
  title: string;
  summary: string;
  description: string;
  difficulty: "BEGINNER" | "INTERMEDIATE" | "ADVANCED";
  category: string;
  estimatedCostMin: string;
  estimatedCostMax: string;
  timeToLaunchDays: string;
  isPublished: boolean;
  /** skill id -> weight 1..5 */
  skills: Record<string, number>;
  interests: string[];
  roadmapTitle: string;
  steps: StepDraft[];
}

let counter = 0;
export const newStepKey = () => `step-${Date.now().toString(36)}-${counter++}`;

export function blankStep(): StepDraft {
  return { key: newStepKey(), phase: "VALIDATION", title: "", description: "", estDays: "3" };
}

export function blankIdeaForm(): IdeaFormState {
  return {
    title: "",
    summary: "",
    description: "",
    difficulty: "BEGINNER",
    category: "",
    estimatedCostMin: "1000",
    estimatedCostMax: "10000",
    timeToLaunchDays: "30",
    isPublished: false,
    skills: {},
    interests: [],
    roadmapTitle: "",
    steps: [],
  };
}

/** Turns an idea loaded from `GET /ideas/:id` into form state. */
export function ideaToForm(idea: BusinessIdea): IdeaFormState {
  const steps = [...(idea.roadmap?.steps ?? [])].sort((a, b) => a.order - b.order);
  return {
    title: idea.title,
    summary: idea.summary,
    description: idea.description,
    difficulty: idea.difficulty,
    category: idea.category,
    estimatedCostMin: String(idea.estimatedCostMin),
    estimatedCostMax: String(idea.estimatedCostMax),
    timeToLaunchDays: String(idea.timeToLaunchDays),
    isPublished: idea.isPublished,
    skills: Object.fromEntries((idea.ideaSkills ?? []).map((s) => [s.skill.id, s.weight])),
    interests: (idea.ideaInterests ?? []).map((i) => i.interest.id),
    roadmapTitle: idea.roadmap?.title ?? "",
    steps: steps.map((s) => ({
      key: s.id,
      id: s.id,
      phase: s.phase,
      title: s.title,
      description: s.description,
      estDays: String(s.estDays),
    })),
  };
}

/** The body for `POST /ideas` and `PATCH /ideas/:id`. */
export function buildIdeaPayload(f: IdeaFormState) {
  return {
    title: f.title.trim(),
    summary: f.summary.trim(),
    description: f.description.trim(),
    difficulty: f.difficulty,
    category: f.category.trim(),
    estimatedCostMin: Number(f.estimatedCostMin),
    estimatedCostMax: Number(f.estimatedCostMax),
    timeToLaunchDays: Number(f.timeToLaunchDays),
    isPublished: f.isPublished,
    skillIds: Object.entries(f.skills).map(([skillId, weight]) => ({ skillId, weight })),
    interestIds: f.interests,
  };
}

/** The body for `POST /ideas/:id/roadmap` and `PATCH /roadmaps/:id`. Step order is the position in the list. */
export function buildRoadmapPayload(f: IdeaFormState) {
  return {
    title: f.roadmapTitle.trim() || `${f.title.trim()} roadmap`,
    steps: f.steps.map((s, i) => ({
      ...(s.id ? { id: s.id } : {}),
      order: i + 1,
      phase: s.phase,
      title: s.title.trim(),
      description: s.description.trim(),
      estDays: Number(s.estDays),
    })),
  };
}

/** Checks the form before anything is sent. Returns a message for the first problem, or null. */
export function validateIdeaForm(f: IdeaFormState): string | null {
  const whole = (v: string) => v.trim() !== "" && Number.isInteger(Number(v));
  if (f.title.trim().length < 3) return "Give the idea a title of at least 3 characters.";
  if (f.summary.trim().length < 10) return "The summary needs at least 10 characters.";
  if (f.description.trim().length < 20) return "The full description needs at least 20 characters.";
  if (f.category.trim().length < 2) return "Choose a category of at least 2 characters.";
  if (!whole(f.estimatedCostMin) || !whole(f.estimatedCostMax) || Number(f.estimatedCostMin) < 0) return "Costs must be whole numbers, 0 or more.";
  if (Number(f.estimatedCostMax) < Number(f.estimatedCostMin)) return "The maximum cost cannot be lower than the minimum.";
  if (!whole(f.timeToLaunchDays) || Number(f.timeToLaunchDays) < 1) return "Time to launch must be at least 1 day.";
  for (let i = 0; i < f.steps.length; i += 1) {
    const s = f.steps[i];
    const n = `Step ${i + 1}`;
    if (s.title.trim().length < 3) return `${n} needs a title of at least 3 characters.`;
    if (s.description.trim().length < 10) return `${n} needs a description of at least 10 characters.`;
    if (!whole(s.estDays) || Number(s.estDays) < 1) return `${n} needs an estimated time of at least 1 day.`;
  }
  return null;
}

/** Moves the item at `index` by `delta` positions (returns a new array; out-of-range moves change nothing). */
export function moveItem<T>(items: T[], index: number, delta: number): T[] {
  const to = index + delta;
  if (to < 0 || to >= items.length) return items;
  const next = [...items];
  [next[index], next[to]] = [next[to], next[index]];
  return next;
}
