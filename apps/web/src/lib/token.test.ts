import { afterEach, describe, expect, it, vi } from "vitest";
import {
  forgetToken,
  readToken,
  rememberToken,
  SESSION_DURATION_MS,
  SESSION_STORAGE_KEY,
} from "./token";

describe("session storage", () => {
  afterEach(() => {
    forgetToken();
    vi.useRealTimers();
  });

  it("reads a stored session until it expires", () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-01-01T00:00:00Z"));

    rememberToken("secret");
    expect(readToken()).toBe("secret");

    vi.advanceTimersByTime(SESSION_DURATION_MS + 1);
    expect(readToken()).toBeNull();
    expect(localStorage.getItem(SESSION_STORAGE_KEY)).toBeNull();
  });

  it("ignores a malformed stored session", () => {
    localStorage.setItem(SESSION_STORAGE_KEY, "not json");

    expect(readToken()).toBeNull();
    expect(localStorage.getItem(SESSION_STORAGE_KEY)).toBeNull();
  });
});
