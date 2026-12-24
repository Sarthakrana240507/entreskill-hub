import { beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import IdeaCard from "@/components/ideas/IdeaCard";
import { makeIdea } from "./helpers";

const post = vi.fn();
vi.mock("@/lib/api", () => ({ api: { post: (...args: unknown[]) => post(...args) } }));

beforeEach(() => post.mockReset());

describe("IdeaCard", () => {
  it("links to the idea and shows compact Indian-format prices", () => {
    render(<IdeaCard idea={makeIdea()} />);
    expect(screen.getByRole("link", { name: /Home bakery/ })).toHaveAttribute("href", "/ideas/idea1");
    expect(screen.getByText(/₹15k – ₹1\.5L/)).toBeInTheDocument();
  });

  it("shows a match badge only for personalised results", () => {
    const { rerender } = render(<IdeaCard idea={makeIdea()} />);
    expect(screen.queryByText(/% Match/)).not.toBeInTheDocument();
    rerender(<IdeaCard idea={makeIdea({ matchScore: 82 })} />);
    expect(screen.getByText("82% Match")).toBeInTheDocument();
  });

  it("offers no bookmark button to visitors", () => {
    render(<IdeaCard idea={makeIdea()} />);
    expect(screen.queryByRole("button")).not.toBeInTheDocument();
  });

  it("keeps the bookmark button outside the link (a button inside a link is invalid and breaks keyboards)", () => {
    render(<IdeaCard idea={makeIdea()} canBookmark />);
    expect(screen.getByRole("button", { name: "Add bookmark" }).closest("a")).toBeNull();
  });

  it("toggles the bookmark with the server's answer and exposes the state", async () => {
    post.mockResolvedValueOnce({ data: { data: { bookmarked: true } } });
    render(<IdeaCard idea={makeIdea()} canBookmark />);
    await userEvent.click(screen.getByRole("button", { name: "Add bookmark" }));
    expect(post).toHaveBeenCalledWith("/ideas/idea1/bookmark");
    const saved = await screen.findByRole("button", { name: "Remove bookmark" });
    expect(saved).toHaveAttribute("aria-pressed", "true");
  });

  it("starts in the saved state when the API says the idea is bookmarked", () => {
    render(<IdeaCard idea={makeIdea({ isBookmarked: true })} canBookmark />);
    expect(screen.getByRole("button", { name: "Remove bookmark" })).toHaveAttribute("aria-pressed", "true");
  });

  it("keeps its state and signals the problem when the request fails", async () => {
    post.mockRejectedValueOnce(new Error("offline"));
    render(<IdeaCard idea={makeIdea()} canBookmark />);
    await userEvent.click(screen.getByRole("button", { name: "Add bookmark" }));
    await waitFor(() => expect(screen.getByRole("button", { name: "Add bookmark" })).toHaveAttribute("title", expect.stringMatching(/could not update/i)));
    expect(screen.getByRole("button", { name: "Add bookmark" })).toHaveAttribute("aria-pressed", "false");
  });

  it("ignores a second click while the first is still in flight", async () => {
    let resolve: (v: unknown) => void = () => {};
    post.mockReturnValue(new Promise((r) => (resolve = r)));
    render(<IdeaCard idea={makeIdea()} canBookmark />);
    const button = screen.getByRole("button", { name: "Add bookmark" });
    await userEvent.click(button);
    await userEvent.click(button);
    expect(post).toHaveBeenCalledTimes(1);
    resolve({ data: { data: { bookmarked: true } } });
    await screen.findByRole("button", { name: "Remove bookmark" });
  });
});
