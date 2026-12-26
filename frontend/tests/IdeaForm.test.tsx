import { beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import IdeaForm from "@/components/admin/IdeaForm";
import { makeIdea } from "./helpers";

const post = vi.fn();
const patch = vi.fn();

vi.mock("@/lib/api", async () => {
  const actual = await vi.importActual<typeof import("@/lib/api")>("@/lib/api");
  return { ...actual, api: { post: (...a: unknown[]) => post(...a), patch: (...a: unknown[]) => patch(...a) } };
});

const skills = [
  { id: "s1", name: "Baking", category: "Food" },
  { id: "s2", name: "Sewing", category: "Apparel" },
];
const interests = [{ id: "i1", name: "Food" }];

const onSaved = vi.fn();
const onCancel = vi.fn();
const setup = (idea?: Parameters<typeof IdeaForm>[0]["idea"]) =>
  render(<IdeaForm idea={idea} skills={skills} interests={interests} onSaved={onSaved} onCancel={onCancel} />);

async function fillBasics() {
  await userEvent.type(screen.getByLabelText("Title"), "Home bakery");
  await userEvent.type(screen.getByLabelText("Summary (short)"), "Bake and sell cakes from home.");
  await userEvent.type(screen.getByLabelText("Full description"), "A longer description of a home bakery business.");
  await userEvent.type(screen.getByLabelText("Category"), "Food");
}

async function addStep(title: string) {
  await userEvent.click(screen.getByRole("button", { name: "+ Add a step" }));
  const titles = screen.getAllByLabelText("Step title");
  await userEvent.type(titles[titles.length - 1], title);
  const descs = screen.getAllByLabelText("What the learner does");
  await userEvent.type(descs[descs.length - 1], "Sell to ten neighbours first.");
}

beforeEach(() => {
  post.mockReset();
  patch.mockReset();
  onSaved.mockReset();
  onCancel.mockReset();
});

describe("IdeaForm: creating", () => {
  it("shows what is wrong without calling the server", async () => {
    setup();
    await fillBasics();
    await userEvent.type(screen.getByLabelText("Min cost (₹)"), "5"); // 10005, above the 10000 maximum
    await userEvent.click(screen.getByRole("button", { name: "Create idea" }));
    expect(screen.getByRole("alert")).toHaveTextContent(/maximum cost cannot be lower/i);
    expect(post).not.toHaveBeenCalled();
  });

  it("creates the idea with its skills and interests, then its roadmap", async () => {
    post.mockResolvedValueOnce({ data: { data: { idea: { id: "new1" } } } }).mockResolvedValueOnce({ data: { data: { roadmap: { id: "rm1" } } } });
    setup();
    await fillBasics();
    await userEvent.click(screen.getByRole("button", { name: "Baking" }));
    await userEvent.selectOptions(screen.getByLabelText("Importance of Baking"), "5");
    await userEvent.click(screen.getByRole("button", { name: "Food" }));
    await addStep("Test the market");
    await userEvent.click(screen.getByLabelText(/Published/));
    await userEvent.click(screen.getByRole("button", { name: "Create idea" }));

    expect(post).toHaveBeenNthCalledWith(1, "/ideas", expect.objectContaining({
      title: "Home bakery",
      isPublished: true,
      skillIds: [{ skillId: "s1", weight: 5 }],
      interestIds: ["i1"],
    }));
    expect(post).toHaveBeenNthCalledWith(2, "/ideas/new1/roadmap", {
      title: "Home bakery roadmap",
      steps: [expect.objectContaining({ order: 1, phase: "VALIDATION", title: "Test the market", estDays: 3 })],
    });
    expect(onSaved).toHaveBeenCalledWith("Business idea created.");
  });

  it("creates a draft with no roadmap when no steps were added", async () => {
    post.mockResolvedValueOnce({ data: { data: { idea: { id: "new1" } } } });
    setup();
    await fillBasics();
    await userEvent.click(screen.getByRole("button", { name: "Create idea" }));
    expect(post).toHaveBeenCalledTimes(1);
    expect(post.mock.calls[0][1]).toMatchObject({ isPublished: false });
    expect(onSaved).toHaveBeenCalled();
  });

  it("if the roadmap fails, says the idea was saved, and a retry updates it instead of creating a second one", async () => {
    post
      .mockResolvedValueOnce({ data: { data: { idea: { id: "new1" } } } })
      .mockRejectedValueOnce(new Error("boom"))
      .mockResolvedValueOnce({ data: { data: { roadmap: { id: "rm1" } } } });
    patch.mockResolvedValueOnce({ data: {} });
    setup();
    await fillBasics();
    await addStep("Test the market");
    await userEvent.click(screen.getByRole("button", { name: "Create idea" }));

    expect(await screen.findByRole("alert")).toHaveTextContent(/idea was saved, but its roadmap was not/i);
    expect(onSaved).not.toHaveBeenCalled();

    await userEvent.click(screen.getByRole("button", { name: "Create idea" }));
    expect(post.mock.calls.filter(([url]) => url === "/ideas")).toHaveLength(1); // no second idea
    expect(patch).toHaveBeenCalledWith("/ideas/new1", expect.any(Object));
    expect(post).toHaveBeenLastCalledWith("/ideas/new1/roadmap", expect.any(Object));
    expect(onSaved).toHaveBeenCalled();
  });
});

describe("IdeaForm: editing", () => {
  const existing = makeIdea({
    id: "idea9",
    isPublished: false,
    ideaSkills: [{ skill: skills[0], weight: 4 }],
    ideaInterests: [{ interest: interests[0] }],
    roadmap: {
      id: "rm9",
      title: "Bakery plan",
      businessIdeaId: "idea9",
      steps: [
        { id: "st1", order: 1, phase: "VALIDATION", title: "Test the market", description: "Sell to ten neighbours first.", estDays: 5 },
        { id: "st2", order: 2, phase: "LAUNCH", title: "Open the doors", description: "Announce it to everyone.", estDays: 2 },
      ],
    },
  });

  it("starts filled in from the idea", () => {
    setup(existing);
    expect(screen.getByLabelText("Title")).toHaveValue("Home bakery");
    expect(screen.getByRole("button", { name: "Baking" })).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByRole("button", { name: "Sewing" })).toHaveAttribute("aria-pressed", "false");
    expect(screen.getByLabelText("Importance of Baking")).toHaveValue("4");
    expect(screen.getByLabelText(/Published/)).not.toBeChecked();
    expect(screen.getAllByLabelText("Step title").map((i) => (i as HTMLInputElement).value)).toEqual(["Test the market", "Open the doors"]);
  });

  it("saves changes with PATCH, keeping the ids of steps and the new order", async () => {
    patch.mockResolvedValue({ data: {} });
    setup(existing);
    await userEvent.click(screen.getByRole("button", { name: "Move step 2 up" }));
    await userEvent.click(screen.getByRole("button", { name: "Save changes" }));

    expect(post).not.toHaveBeenCalled();
    expect(patch).toHaveBeenNthCalledWith(1, "/ideas/idea9", expect.objectContaining({ isPublished: false, skillIds: [{ skillId: "s1", weight: 4 }] }));
    expect(patch).toHaveBeenNthCalledWith(2, "/roadmaps/rm9", {
      title: "Bakery plan",
      steps: [
        expect.objectContaining({ id: "st2", order: 1, title: "Open the doors" }),
        expect.objectContaining({ id: "st1", order: 2, title: "Test the market" }),
      ],
    });
    expect(onSaved).toHaveBeenCalledWith("Business idea updated.");
  });

  it("removes a step from the list when asked", async () => {
    patch.mockResolvedValue({ data: {} });
    setup(existing);
    await userEvent.click(screen.getByRole("button", { name: "Remove step 1" }));
    await userEvent.click(screen.getByRole("button", { name: "Save changes" }));
    const roadmapCall = patch.mock.calls.find(([url]) => url === "/roadmaps/rm9");
    expect(roadmapCall?.[1].steps).toEqual([expect.objectContaining({ id: "st2", order: 1 })]);
  });

  it("will not remove every step of an existing roadmap", async () => {
    setup(existing);
    await userEvent.click(screen.getByRole("button", { name: "Remove step 2" }));
    await userEvent.click(screen.getByRole("button", { name: "Remove step 1" }));
    await userEvent.click(screen.getByRole("button", { name: "Save changes" }));
    expect(screen.getByRole("alert")).toHaveTextContent(/at least one step/i);
    expect(patch).not.toHaveBeenCalled();
  });

  it("shows the server's message when saving fails", async () => {
    patch.mockRejectedValueOnce(new Error("nope"));
    setup(existing);
    await userEvent.click(screen.getByRole("button", { name: "Save changes" }));
    expect(await screen.findByRole("alert")).toHaveTextContent(/could not save this idea/i);
    expect(onSaved).not.toHaveBeenCalled();
  });

  it("cancel hands control back without saving", async () => {
    setup(existing);
    await userEvent.click(screen.getByRole("button", { name: "Cancel" }));
    expect(onCancel).toHaveBeenCalled();
    expect(patch).not.toHaveBeenCalled();
  });
});

describe("IdeaForm: steps", () => {
  it("moves a step up and down, and disables moves off the ends", async () => {
    setup();
    await addStep("First step");
    await addStep("Second step");
    const list = () => screen.getAllByLabelText("Step title").map((i) => (i as HTMLInputElement).value);
    expect(list()).toEqual(["First step", "Second step"]);
    expect(screen.getByRole("button", { name: "Move step 1 up" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Move step 2 down" })).toBeDisabled();
    await userEvent.click(screen.getByRole("button", { name: "Move step 2 up" }));
    expect(list()).toEqual(["Second step", "First step"]);
  });

  it("keeps what was typed in a step when another is removed", async () => {
    setup();
    await addStep("First step");
    await addStep("Second step");
    await userEvent.click(screen.getByRole("button", { name: "Remove step 1" }));
    const only = screen.getAllByRole("listitem")[0];
    expect(within(only).getByLabelText("Step title")).toHaveValue("Second step");
  });
});
