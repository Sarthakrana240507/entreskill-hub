import { beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import AdminLayout from "@/app/admin/layout";
import { makeUser } from "./helpers";

const replace = vi.fn();
let auth: { user: ReturnType<typeof makeUser> | null; isLoading: boolean };

vi.mock("next/navigation", () => ({ useRouter: () => ({ replace }), usePathname: () => "/admin/users" }));
vi.mock("@/context/AuthContext", () => ({ useAuth: () => auth }));

beforeEach(() => {
  replace.mockClear();
  auth = { user: null, isLoading: false };
});

describe("admin area guard", () => {
  it("never renders its children for a learner, and redirects them", () => {
    auth = { user: makeUser({ role: "USER" }), isLoading: false };
    render(<AdminLayout><p>secret admin content</p></AdminLayout>);
    expect(screen.queryByText("secret admin content")).not.toBeInTheDocument();
    expect(screen.queryByRole("navigation", { name: "Admin sections" })).not.toBeInTheDocument();
    expect(replace).toHaveBeenCalledWith("/");
  });

  it("never renders its children for a mentor", () => {
    auth = { user: makeUser({ role: "MENTOR" }), isLoading: false };
    render(<AdminLayout><p>secret admin content</p></AdminLayout>);
    expect(screen.queryByText("secret admin content")).not.toBeInTheDocument();
    expect(replace).toHaveBeenCalledWith("/");
  });

  it("shows a placeholder, not content, for a visitor and sends them to log in", () => {
    render(<AdminLayout><p>secret admin content</p></AdminLayout>);
    expect(screen.queryByText("secret admin content")).not.toBeInTheDocument();
    expect(screen.getByRole("status")).toBeInTheDocument();
    expect(replace).toHaveBeenCalledWith("/login");
  });

  it("shows the placeholder while the session is still loading, without redirecting", () => {
    auth = { user: null, isLoading: true };
    render(<AdminLayout><p>secret admin content</p></AdminLayout>);
    expect(screen.getByRole("status")).toBeInTheDocument();
    expect(replace).not.toHaveBeenCalled();
  });

  it("shows the section links and the page to an admin, marking the current section", () => {
    auth = { user: makeUser({ role: "ADMIN" }), isLoading: false };
    render(<AdminLayout><p>secret admin content</p></AdminLayout>);
    expect(screen.getByText("secret admin content")).toBeInTheDocument();
    const nav = screen.getByRole("navigation", { name: "Admin sections" });
    expect(nav.querySelectorAll("a")).toHaveLength(8);
    expect(screen.getByRole("link", { name: "Users" })).toHaveAttribute("aria-current", "page");
    expect(screen.getByRole("link", { name: "Audit Log" })).not.toHaveAttribute("aria-current");
    expect(replace).not.toHaveBeenCalled();
  });
});
