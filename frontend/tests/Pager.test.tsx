import { describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import Pager from "@/components/ui/Pager";

describe("Pager", () => {
  it("renders nothing for an empty list", () => {
    const { container } = render(<Pager page={1} totalPages={0} total={0} noun="users" onChange={() => {}} />);
    expect(container).toBeEmptyDOMElement();
  });

  it("summarises the position", () => {
    render(<Pager page={2} totalPages={5} total={93} noun="users" onChange={() => {}} />);
    expect(screen.getByText("Page 2 of 5 · 93 users")).toBeInTheDocument();
    expect(screen.getByRole("navigation", { name: "users pages" })).toBeInTheDocument();
  });

  it("disables Previous on the first page and Next on the last", () => {
    const { rerender } = render(<Pager page={1} totalPages={3} total={50} noun="users" onChange={() => {}} />);
    expect(screen.getByRole("button", { name: "Previous" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Next" })).toBeEnabled();
    rerender(<Pager page={3} totalPages={3} total={50} noun="users" onChange={() => {}} />);
    expect(screen.getByRole("button", { name: "Previous" })).toBeEnabled();
    expect(screen.getByRole("button", { name: "Next" })).toBeDisabled();
  });

  it("asks for the neighbouring page", async () => {
    const onChange = vi.fn();
    render(<Pager page={2} totalPages={3} total={50} noun="users" onChange={onChange} />);
    await userEvent.click(screen.getByRole("button", { name: "Next" }));
    await userEvent.click(screen.getByRole("button", { name: "Previous" }));
    expect(onChange).toHaveBeenNthCalledWith(1, 3);
    expect(onChange).toHaveBeenNthCalledWith(2, 1);
  });

  it("locks both buttons while a page is loading", () => {
    render(<Pager page={2} totalPages={3} total={50} noun="users" onChange={() => {}} disabled />);
    expect(screen.getByRole("button", { name: "Previous" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Next" })).toBeDisabled();
  });

  it("treats a bad page count as one page", () => {
    render(<Pager page={1} totalPages={0} total={3} noun="items" onChange={() => {}} />);
    expect(screen.getByText("Page 1 of 1 · 3 items")).toBeInTheDocument();
  });
});
