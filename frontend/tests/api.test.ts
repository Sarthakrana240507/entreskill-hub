import { describe, expect, it } from "vitest";
import { AxiosError, type InternalAxiosRequestConfig } from "axios";
import { apiErrorMessage } from "@/lib/api";

function failure(status: number, data: unknown) {
  const config = { headers: {} } as InternalAxiosRequestConfig;
  return new AxiosError("Request failed", "ERR_BAD_REQUEST", config, {}, { status, statusText: "", headers: {}, config, data });
}

describe("apiErrorMessage", () => {
  it("joins validation details into readable sentences", () => {
    const err = failure(422, { error: { message: "One or more fields failed validation", details: [{ field: "email", message: "Invalid email" }, { field: "password", message: "Too short" }] } });
    expect(apiErrorMessage(err)).toBe("Invalid email. Too short");
  });

  it("uses the server's message when there are no details", () => {
    expect(apiErrorMessage(failure(409, { error: { message: "You already reported this" } }))).toBe("You already reported this");
  });

  it("explains a network failure (no response) instead of showing a technical message", () => {
    const err = new AxiosError("Network Error", "ERR_NETWORK");
    expect(apiErrorMessage(err)).toMatch(/cannot reach the server/i);
  });

  it("falls back for unknown errors, using the caller's wording when given", () => {
    expect(apiErrorMessage(new Error("boom"))).toBe("Something went wrong. Please try again.");
    expect(apiErrorMessage("nope", "Could not load your dashboard.")).toBe("Could not load your dashboard.");
  });

  it("falls back when the server sent a body with no message", () => {
    expect(apiErrorMessage(failure(500, {}), "Could not save.")).toBe("Could not save.");
  });
});
