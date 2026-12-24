import { describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import RoadmapStepList from "@/components/ideas/RoadmapStepList";
import type { RoadmapStep } from "@/lib/types";

const steps: RoadmapStep[] = [
  { id: "s1", order: 1, phase: "VALIDATION", title: "Test the idea", description: "Talk to ten people.", estDays: 3 },
  { id: "s2", order: 2, phase: "LEGAL", title: "Register the business", description: "Get the licences.", estDays: 7 },
];

describe("RoadmapStepList", () => {
  it("shows every step in order", () => {
    render(<RoadmapStepList steps={steps} />);
    const headings = screen.getAllByRole("heading", { level: 4 }).map((h) => h.textContent);
    expect(headings).toEqual(["Test the idea", "Register the business"]);
  });

  it("is read-only for visitors: no buttons at all", () => {
    render(<RoadmapStepList steps={steps} />);
    expect(screen.queryAllByRole("button")).toHaveLength(0);
  });

  it("gives each toggle a distinct name and a pressed state", () => {
    render(<RoadmapStepList steps={steps} completedStepIds={new Set(["s2"])} onToggleStep={() => {}} />);
    const first = screen.getByRole("button", { name: 'Mark "Test the idea" as complete' });
    const second = screen.getByRole("button", { name: 'Mark "Register the business" as complete' });
    expect(first).toHaveAttribute("aria-pressed", "false");
    expect(second).toHaveAttribute("aria-pressed", "true");
  });

  it("reports the step and the new state when clicked", async () => {
    const onToggle = vi.fn();
    render(<RoadmapStepList steps={steps} completedStepIds={new Set(["s2"])} onToggleStep={onToggle} />);
    await userEvent.click(screen.getByRole("button", { name: 'Mark "Test the idea" as complete' }));
    await userEvent.click(screen.getByRole("button", { name: 'Mark "Register the business" as complete' }));
    expect(onToggle).toHaveBeenNthCalledWith(1, "s1", true);
    expect(onToggle).toHaveBeenNthCalledWith(2, "s2", false);
  });

  it("disables only the step that is still being saved", () => {
    render(<RoadmapStepList steps={steps} onToggleStep={() => {}} pendingStepId="s1" />);
    expect(screen.getByRole("button", { name: 'Mark "Test the idea" as complete' })).toBeDisabled();
    expect(screen.getByRole("button", { name: 'Mark "Register the business" as complete' })).toBeEnabled();
  });
});
