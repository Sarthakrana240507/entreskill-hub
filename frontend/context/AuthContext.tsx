"use client";

import React, { createContext, useContext, useEffect, useState, useCallback } from "react";
import { useRouter } from "next/navigation";
import { api, apiErrorMessage } from "@/lib/api";
import { clearSession, getRefreshToken, hasSession, setSession, SESSION_EXPIRED_EVENT } from "@/lib/session";
import type { User } from "@/lib/types";

interface AuthContextValue {
  user: User | null;
  isLoading: boolean;
  login: (email: string, password: string) => Promise<void>;
  /** Accounts are always created as learners. `wantsToMentor` only decides where to send them next. */
  register: (name: string, email: string, password: string, wantsToMentor?: boolean) => Promise<void>;
  logout: () => Promise<void>;
  refreshUser: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | undefined>(undefined);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const router = useRouter();

  const refreshUser = useCallback(async () => {
    // The access cookie lives only ~15 minutes; a valid refresh cookie is just as good a
    // reason to try. The API client renews the access token transparently on the way.
    if (!hasSession()) {
      setUser(null);
      setIsLoading(false);
      return;
    }
    try {
      const { data } = await api.get("/auth/me");
      setUser(data.data.user);
    } catch {
      setUser(null);
      clearSession();
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    refreshUser();
  }, [refreshUser]);

  // The API client fires this when a refresh fails (session revoked/expired): drop the
  // user so route guards send them to /login without a hard page reload.
  useEffect(() => {
    const onExpired = () => setUser(null);
    window.addEventListener(SESSION_EXPIRED_EVENT, onExpired);
    return () => window.removeEventListener(SESSION_EXPIRED_EVENT, onExpired);
  }, []);

  const login = useCallback(
    async (email: string, password: string) => {
      try {
        const { data } = await api.post("/auth/login", { email, password });
        setSession(data.data.accessToken, data.data.refreshToken);
        setUser(data.data.user);
        const dest = data.data.user.role === "ADMIN" ? "/admin" : data.data.user.role === "MENTOR" ? "/mentors/dashboard" : "/dashboard";
        router.push(dest);
      } catch (err) {
        throw new Error(apiErrorMessage(err, "Invalid email or password."));
      }
    },
    [router]
  );

  const register = useCallback(
    async (name: string, email: string, password: string, wantsToMentor = false) => {
      try {
        const { data } = await api.post("/auth/register", { name, email, password });
        setSession(data.data.accessToken, data.data.refreshToken);
        setUser(data.data.user);
        router.push(wantsToMentor ? "/mentors/apply" : "/profile/setup");
      } catch (err) {
        throw new Error(apiErrorMessage(err, "Could not create your account."));
      }
    },
    [router]
  );

  const logout = useCallback(async () => {
    const refreshToken = getRefreshToken();
    try {
      await api.post("/auth/logout", { refreshToken });
    } catch {
      // ignore - we clear the session client-side regardless
    }
    clearSession();
    setUser(null);
    router.push("/login");
  }, [router]);

  return (
    <AuthContext.Provider value={{ user, isLoading, login, register, logout, refreshUser }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth must be used within an AuthProvider");
  return ctx;
}
