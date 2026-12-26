import { describe, expect, it } from "vitest";
import {
  blankIdeaForm,
  blankStep,
  buildIdeaPayload,
  buildRoadmapPayload,
  ideaToForm,
  moveItem,
  validateIdeaForm,
  type IdeaFormState,
} from "@/lib/ideaForm";
import { makeIdea } from "./helpers";

const valid = (over: Partial<IdeaFormState> = {}): IdeaFormState => ({
  ...blankIdeaForm(),
  title: "Home bakery",
  summary: "Bake and sell cakes from home.",
  description: "A longer description of a home bakery business.",
  category: "Food",
  ...over,
});
const step = (over = {}) => ({ ...blankStep(), title: "Test the market", description: "Sell to ten neighbours first.", ...over });

describe("validateIdeaForm", () => {
  it("accepts a complete idea without a roadmap", () => {
    expect(validateIdeaForm(valid())).toBeNull();
  });

  it.each([
    ["a short title", { title: "ab" }, /title/i],
    ["a short summary", { summary: "too short" }, /summary/i],
    ["a short description", { description: "short" }, /description/i],
    ["no category", { category: " " }, /category/i],
    ["a fractional cost", { estimatedCostMin: "10.5" }, /whole numbers/i],
    ["a blank cost", { estimatedCostMax: "" }, /whole numbers/i],
    ["a negative cost", { estimatedCostMin: "-1" }, /whole numbers/i],
    ["a maximum below the minimum", { estimatedCostMin: "500", estimatedCostMax: "100" }, /maximum cost/i],
    ["zero days to launch", { timeToLaunchDays: "0" }, /time to launch/i],
  ])("rejects %s", (_name, over, message) => {
    expect(validateIdeaForm(valid(over as Partial<IdeaFormState>))).toMatch(message);
  });

  it("names the step that is wrong", () => {
    const f = valid({ steps: [step(), step({ title: "x" })] });
    expect(validateIdeaForm(f)).toMatch(/^Step 2 needs a title/);
    expect(validateIdeaForm(valid({ steps: [step({ description: "short" })] }))).toMatch(/^Step 1 needs a description/);
    expect(validateIdeaForm(valid({ steps: [step({ estDays: "0" })] }))).toMatch(/^Step 1 needs an estimated time/);
  });
});

describe("buildIdeaPayload", () => {
  it("sends numbers, trimmed text, skill weights and interest ids", () => {
    const payload = buildIdeaPayload(
      valid({ title: "  Home bakery  ", estimatedCostMin: "1000", skills: { s1: 5, s2: 2 }, interests: ["i1"], isPublished: true })
    );
    expect(payload).toMatchObject({
      title: "Home bakery",
      estimatedCostMin: 1000,
      estimatedCostMax: 10000,
      timeToLaunchDays: 30,
      isPublished: true,
      skillIds: [
        { skillId: "s1", weight: 5 },
        { skillId: "s2", weight: 2 },
      ],
      interestIds: ["i1"],
    });
  });

  it("always sends skills and interests, so clearing them in the form clears them on the server", () => {
    const payload = buildIdeaPayload(valid());
    expect(payload.skillIds).toEqual([]);
    expect(payload.interestIds).toEqual([]);
  });
});

describe("buildRoadmapPayload", () => {
  it("numbers the steps by their position and keeps the ids of saved steps", () => {
    const f = valid({ roadmapTitle: "", steps: [step({ id: "a" }), step(), step({ id: "c" })] });
    const payload = buildRoadmapPayload(f);
    expect(payload.title).toBe("Home bakery roadmap");
    expect(payload.steps.map((s) => s.order)).toEqual([1, 2, 3]);
    expect(payload.steps[0]).toHaveProperty("id", "a");
    expect(payload.steps[1]).not.toHaveProperty("id");
    expect(payload.steps[2]).toHaveProperty("id", "c");
    expect(typeof payload.steps[0].estDays).toBe("number");
  });

  it("uses the roadmap title when one is given", () => {
    expect(buildRoadmapPayload(valid({ roadmapTitle: " My plan ", steps: [step()] })).title).toBe("My plan");
  });
});

describe("ideaToForm", () => {
  it("loads skills, interests and the roadmap steps in order, keeping their ids", () => {
    const idea = makeIdea({
      isPublished: false,
      ideaSkills: [{ skill: { id: "s1", name: "Baking", category: "Food" }, weight: 4 }],
      ideaInterests: [{ interest: { id: "i1", name: "Food" } }],
      roadmap: {
        id: "r1",
        title: "Bakery plan",
        businessIdeaId: "idea1",
        steps: [
          { id: "b", order: 2, phase: "LAUNCH", title: "Open", description: "Open the doors.", estDays: 2 },
          { id: "a", order: 1, phase: "VALIDATION", title: "Test", description: "Test the market.", estDays: 5 },
        ],
      },
    });
    const f = ideaToForm(idea);
    expect(f.isPublished).toBe(false);
    expect(f.skills).toEqual({ s1: 4 });
    expect(f.interests).toEqual(["i1"]);
    expect(f.roadmapTitle).toBe("Bakery plan");
    expect(f.steps.map((s) => [s.id, s.estDays])).toEqual([["a", "5"], ["b", "2"]]);
  });

  it("round-trips: loading an idea and building its payload changes nothing", () => {
    const idea = makeIdea({ ideaSkills: [{ skill: { id: "s1", name: "Baking", category: "Food" }, weight: 3 }], ideaInterests: [] });
    expect(buildIdeaPayload(ideaToForm(idea))).toMatchObject({
      title: idea.title,
      estimatedCostMin: idea.estimatedCostMin,
      estimatedCostMax: idea.estimatedCostMax,
      timeToLaunchDays: idea.timeToLaunchDays,
      isPublished: idea.isPublished,
      skillIds: [{ skillId: "s1", weight: 3 }],
    });
  });
});

describe("moveItem", () => {
  it("swaps neighbours and does not mutate", () => {
    const list = ["a", "b", "c"];
    expect(moveItem(list, 1, -1)).toEqual(["b", "a", "c"]);
    expect(moveItem(list, 1, 1)).toEqual(["a", "c", "b"]);
    expect(list).toEqual(["a", "b", "c"]);
  });

  it("ignores moves off either end", () => {
    const list = ["a", "b"];
    expect(moveItem(list, 0, -1)).toBe(list);
    expect(moveItem(list, 1, 1)).toBe(list);
  });
});
