import { describe, expect, it, vi } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import ConfirmButton from "@/components/ui/ConfirmButton";

describe("ConfirmButton", () => {
  it("does nothing on the first click except ask", async () => {
    const onConfirm = vi.fn();
    render(<ConfirmButton label="Delete" confirmLabel="Yes, delete" onConfirm={onConfirm} />);
    await userEvent.click(screen.getByRole("button", { name: "Delete" }));
    expect(onConfirm).not.toHaveBeenCalled();
    expect(screen.getByRole("group", { name: "Confirm: Delete" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Yes, delete" })).toBeInTheDocument();
  });

  it("runs the action once on confirmation and returns to the first state", async () => {
    const onConfirm = vi.fn().mockResolvedValue(undefined);
    render(<ConfirmButton label="Delete" confirmLabel="Yes, delete" onConfirm={onConfirm} />);
    await userEvent.click(screen.getByRole("button", { name: "Delete" }));
    await userEvent.click(screen.getByRole("button", { name: "Yes, delete" }));
    expect(onConfirm).toHaveBeenCalledTimes(1);
    await waitFor(() => expect(screen.getByRole("button", { name: "Delete" })).toBeInTheDocument());
  });

  it("Keep backs out without running the action", async () => {
    const onConfirm = vi.fn();
    render(<ConfirmButton label="Delete" confirmLabel="Yes, delete" onConfirm={onConfirm} />);
    await userEvent.click(screen.getByRole("button", { name: "Delete" }));
    await userEvent.click(screen.getByRole("button", { name: "Keep" }));
    expect(onConfirm).not.toHaveBeenCalled();
    expect(screen.getByRole("button", { name: "Delete" })).toBeInTheDocument();
  });

  it("cannot be armed while disabled", async () => {
    render(<ConfirmButton label="Delete" confirmLabel="Yes, delete" onConfirm={() => {}} disabled />);
    expect(screen.getByRole("button", { name: "Delete" })).toBeDisabled();
  });

  it("disables the confirming button while the action runs, so it cannot be sent twice", async () => {
    let finish: () => void = () => {};
    const onConfirm = vi.fn(() => new Promise<void>((resolve) => (finish = resolve)));
    const { rerender } = render(<ConfirmButton label="Delete" confirmLabel="Yes, delete" onConfirm={onConfirm} isLoading={false} />);
    await userEvent.click(screen.getByRole("button", { name: "Delete" }));
    await userEvent.click(screen.getByRole("button", { name: "Yes, delete" }));
    rerender(<ConfirmButton label="Delete" confirmLabel="Yes, delete" onConfirm={onConfirm} isLoading />);
    expect(screen.getByRole("button", { name: "Yes, delete" })).toBeDisabled();
    finish();
  });
});
