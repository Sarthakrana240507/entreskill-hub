import { beforeEach, describe, expect, it, vi } from "vitest";
import { renderHook } from "@testing-library/react";
import { useRequireAuth } from "@/lib/useRequireAuth";
import { makeUser } from "./helpers";

const replace = vi.fn();
let auth: { user: ReturnType<typeof makeUser> | null; isLoading: boolean };

vi.mock("next/navigation", () => ({ useRouter: () => ({ replace }) }));
vi.mock("@/context/AuthContext", () => ({ useAuth: () => auth }));

beforeEach(() => {
  replace.mockClear();
  auth = { user: null, isLoading: false };
});

describe("useRequireAuth (the route guard)", () => {
  it("waits while the session is still being checked: no redirect, no user", () => {
    auth = { user: null, isLoading: true };
    const { result } = renderHook(() => useRequireAuth());
    expect(replace).not.toHaveBeenCalled();
    expect(result.current).toEqual({ user: null, isLoading: true });
  });

  it("sends a visitor to /login", () => {
    renderHook(() => useRequireAuth());
    expect(replace).toHaveBeenCalledWith("/login");
  });

  it("lets any signed-in user through when no roles are required", () => {
    auth = { user: makeUser({ role: "USER" }), isLoading: false };
    const { result } = renderHook(() => useRequireAuth());
    expect(replace).not.toHaveBeenCalled();
    expect(result.current.user?.role).toBe("USER");
  });

  it("sends a signed-in user with the wrong role home, and never hands them the user (no flash of protected content)", () => {
    auth = { user: makeUser({ role: "USER" }), isLoading: false };
    const { result } = renderHook(() => useRequireAuth(["ADMIN"]));
    expect(replace).toHaveBeenCalledWith("/");
    expect(result.current.user).toBeNull();
  });

  it.each([
    ["ADMIN", ["ADMIN"]],
    ["MENTOR", ["USER", "MENTOR"]],
    ["USER", ["USER", "MENTOR"]],
  ] as const)("accepts a %s when %j are allowed", (role, allowed) => {
    auth = { user: makeUser({ role }), isLoading: false };
    const { result } = renderHook(() => useRequireAuth([...allowed]));
    expect(replace).not.toHaveBeenCalled();
    expect(result.current.user?.role).toBe(role);
  });

  it("rejects an admin from a learners-and-mentors page", () => {
    auth = { user: makeUser({ role: "ADMIN" }), isLoading: false };
    const { result } = renderHook(() => useRequireAuth(["USER", "MENTOR"]));
    expect(replace).toHaveBeenCalledWith("/");
    expect(result.current.user).toBeNull();
  });

  it("redirects when the session ends while the page is open", () => {
    auth = { user: makeUser({ role: "ADMIN" }), isLoading: false };
    const { rerender } = renderHook(() => useRequireAuth(["ADMIN"]));
    expect(replace).not.toHaveBeenCalled();
    auth = { user: null, isLoading: false };
    rerender();
    expect(replace).toHaveBeenCalledWith("/login");
  });
});
