import axios, { AxiosError, InternalAxiosRequestConfig } from "axios";
import { clearSession, getAccessToken, getRefreshToken, setSession, SESSION_EXPIRED_EVENT } from "@/lib/session";

export const API_BASE_URL = process.env.NEXT_PUBLIC_API_URL || "http://localhost:5000/api/v1";

export const api = axios.create({
  baseURL: API_BASE_URL,
  headers: { "Content-Type": "application/json" },
});

// Endpoints that must never trigger (or wait for) a token refresh.
const AUTH_FLOW_PATHS = ["/auth/login", "/auth/register", "/auth/refresh", "/auth/logout"];
const isAuthFlow = (url = "") => AUTH_FLOW_PATHS.some((p) => url.includes(p));

/**
 * One refresh at a time. Every request that needs a new token awaits the same
 * promise, so concurrent 401s trigger a single /auth/refresh call (the backend
 * rotates refresh tokens, so parallel refreshes would invalidate each other),
 * and if it fails, every waiting request is rejected instead of hanging.
 */
let refreshPromise: Promise<void> | null = null;

function refreshSessionOnce(): Promise<void> {
  if (!refreshPromise) {
    refreshPromise = (async () => {
      const refreshToken = getRefreshToken();
      if (!refreshToken) throw new Error("No refresh token");
      // Plain axios (not `api`) so this call can't recurse through the interceptors.
      const { data } = await axios.post(`${API_BASE_URL}/auth/refresh`, { refreshToken });
      setSession(data.data.accessToken, data.data.refreshToken);
    })()
      .catch((err) => {
        clearSession();
        if (typeof window !== "undefined") window.dispatchEvent(new Event(SESSION_EXPIRED_EVENT));
        throw err;
      })
      .finally(() => {
        refreshPromise = null;
      });
  }
  return refreshPromise;
}

api.interceptors.request.use(async (config: InternalAxiosRequestConfig) => {
  // The short-lived access cookie may have expired while the 7-day refresh token is still good
  // (e.g. a tab reopened after lunch): renew first instead of sending an anonymous request.
  if (!isAuthFlow(config.url) && !getAccessToken() && getRefreshToken()) {
    try {
      await refreshSessionOnce();
    } catch {
      // fall through unauthenticated; the server decides what an anonymous caller may see
    }
  }

  const token = getAccessToken();
  if (token && config.headers) {
    config.headers.Authorization = `Bearer ${token}`;
  }
  return config;
});

api.interceptors.response.use(
  (response) => response,
  async (error: AxiosError) => {
    const originalRequest = error.config as (InternalAxiosRequestConfig & { _retry?: boolean }) | undefined;

    if (
      error.response?.status === 401 &&
      originalRequest &&
      !originalRequest._retry &&
      !isAuthFlow(originalRequest.url) &&
      getRefreshToken()
    ) {
      originalRequest._retry = true;
      await refreshSessionOnce(); // rejects (for every waiter) if the session can't be renewed
      return api(originalRequest);
    }

    return Promise.reject(error);
  }
);

/** Extracts a human-readable message from an API error response. */
export function apiErrorMessage(error: unknown, fallback = "Something went wrong. Please try again."): string {
  if (axios.isAxiosError(error)) {
    const data = error.response?.data as { error?: { message?: string; details?: Array<{ field?: string; message: string }> } } | undefined;
    const details = data?.error?.details;
    if (details?.length) return details.map((d) => d.message).join(". ");
    if (data?.error?.message) return data.error.message;
    if (!error.response) return "Cannot reach the server. Check your connection and try again.";
  }
  return fallback;
}
