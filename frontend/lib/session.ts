import Cookies from "js-cookie";

const ACCESS_COOKIE = "accessToken";
const REFRESH_COOKIE = "refreshToken";

// Matches the backend defaults: 15-minute access token, 7-day refresh token.
const ACCESS_TTL_DAYS = 1 / 96;
const REFRESH_TTL_DAYS = 7;

function cookieOptions(expires: number): Cookies.CookieAttributes {
  return {
    expires,
    sameSite: "lax",
    // Never send tokens over plain HTTP in production (localhost dev stays usable).
    secure: typeof window !== "undefined" && window.location.protocol === "https:",
    path: "/",
  };
}

export function getAccessToken(): string | undefined {
  return Cookies.get(ACCESS_COOKIE);
}

export function getRefreshToken(): string | undefined {
  return Cookies.get(REFRESH_COOKIE);
}

export function hasSession(): boolean {
  return Boolean(getAccessToken() || getRefreshToken());
}

export function setSession(accessToken: string, refreshToken: string): void {
  Cookies.set(ACCESS_COOKIE, accessToken, cookieOptions(ACCESS_TTL_DAYS));
  Cookies.set(REFRESH_COOKIE, refreshToken, cookieOptions(REFRESH_TTL_DAYS));
}

export function clearSession(): void {
  Cookies.remove(ACCESS_COOKIE, { path: "/" });
  Cookies.remove(REFRESH_COOKIE, { path: "/" });
}

/** Fired when the session can no longer be recovered (refresh failed / revoked). */
export const SESSION_EXPIRED_EVENT = "entreskill:session-expired";
