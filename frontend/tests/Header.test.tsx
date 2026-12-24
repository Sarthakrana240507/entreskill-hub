import { beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import Header from "@/components/layout/Header";
import { makeUser } from "./helpers";

let auth: { user: ReturnType<typeof makeUser> | null; isLoading: boolean; logout: () => void };
let pathname = "/";
const get = vi.fn();

vi.mock("next/navigation", () => ({ usePathname: () => pathname }));
vi.mock("@/context/AuthContext", () => ({ useAuth: () => auth }));
vi.mock("@/lib/api", () => ({ api: { get: (...args: unknown[]) => get(...args) } }));

beforeEach(() => {
  pathname = "/";
  auth = { user: null, isLoading: false, logout: vi.fn() };
  get.mockReset();
  get.mockResolvedValue({ data: { data: { unreadCount: 0 } } });
});

describe("Header phone menu", () => {
  it("starts closed, and its button says what it will do and whether the menu is open", async () => {
    render(<Header />);
    const open = screen.getByRole("button", { name: "Open menu" });
    expect(open).toHaveAttribute("aria-expanded", "false");
    expect(screen.queryByRole("navigation", { name: "Mobile" })).not.toBeInTheDocument();
    await userEvent.click(open);
    const close = screen.getByRole("button", { name: "Close menu" });
    expect(close).toHaveAttribute("aria-expanded", "true");
    expect(close).toHaveAttribute("aria-controls", "mobile-menu");
    expect(screen.getByRole("navigation", { name: "Mobile" })).toBeInTheDocument();
  });

  it("closes on Escape", async () => {
    render(<Header />);
    await userEvent.click(screen.getByRole("button", { name: "Open menu" }));
    await userEvent.keyboard("{Escape}");
    expect(screen.queryByRole("navigation", { name: "Mobile" })).not.toBeInTheDocument();
  });

  it("closes when the page changes", async () => {
    const { rerender } = render(<Header />);
    await userEvent.click(screen.getByRole("button", { name: "Open menu" }));
    pathname = "/mentors";
    rerender(<Header />);
    await waitFor(() => expect(screen.queryByRole("navigation", { name: "Mobile" })).not.toBeInTheDocument());
  });

  it("offers visitors Log in and Get Started, and learners their own links with the unread count", async () => {
    const { unmount } = render(<Header />);
    await userEvent.click(screen.getByRole("button", { name: "Open menu" }));
    const mobile = screen.getByRole("navigation", { name: "Mobile" });
    expect(mobile).toHaveTextContent("Log in");
    expect(mobile).toHaveTextContent("Get Started");
    unmount();

    auth = { user: makeUser({ role: "USER" }), isLoading: false, logout: vi.fn() };
    get.mockResolvedValue({ data: { data: { unreadCount: 3 } } });
    render(<Header />);
    await userEvent.click(screen.getByRole("button", { name: "Open menu" }));
    const learner = screen.getByRole("navigation", { name: "Mobile" });
    await waitFor(() => expect(learner).toHaveTextContent("Notifications (3)"));
    expect(learner).toHaveTextContent("My mentorship");
    expect(learner).toHaveTextContent("Account");
  });

  it("does not show a learner's mentorship link to an admin", async () => {
    auth = { user: makeUser({ role: "ADMIN" }), isLoading: false, logout: vi.fn() };
    render(<Header />);
    await userEvent.click(screen.getByRole("button", { name: "Open menu" }));
    expect(screen.getByRole("navigation", { name: "Mobile" })).not.toHaveTextContent("My mentorship");
  });
});
