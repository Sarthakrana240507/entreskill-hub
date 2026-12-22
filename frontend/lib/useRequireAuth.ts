"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { useAuth } from "@/context/AuthContext";
import type { Role } from "@/lib/types";

/**
 * Redirects to /login if no user is present, or to the homepage if the user's
 * role is not in `allowedRoles`.
 *
 * `user` is only returned when the caller is authorized, so a page can safely
 * render `if (!user) return <Loading/>` without flashing protected content to a
 * signed-in user who is about to be redirected for having the wrong role.
 */
export function useRequireAuth(allowedRoles?: Role[]) {
  const { user, isLoading } = useAuth();
  const router = useRouter();

  const authorized = Boolean(user) && (!allowedRoles || allowedRoles.includes(user!.role));

  useEffect(() => {
    if (isLoading) return;
    if (!user) router.replace("/login");
    else if (!authorized) router.replace("/");
  }, [user, isLoading, authorized, router]);

  return { user: authorized ? user : null, isLoading };
}
