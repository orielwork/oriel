import { CLIENT_CLOCK_SKEW_MS, resolveClientTime } from "@core/time";
import { describe, expect, it } from "vitest";

const NOW = Date.parse("2026-12-19T09:00:00Z");

describe("resolveClientTime", () => {
  it("uses the server time when the client omitted its time", () => {
    expect(resolveClientTime(undefined, NOW)).toBe(NOW);
  });

  it("keeps past and equal client times", () => {
    expect(resolveClientTime(NOW - 60_000, NOW)).toBe(NOW - 60_000);
    expect(resolveClientTime(NOW, NOW)).toBe(NOW);
  });

  it("clamps up to five minutes of future skew to the server time", () => {
    expect(resolveClientTime(NOW + 1, NOW)).toBe(NOW);
    expect(resolveClientTime(NOW + CLIENT_CLOCK_SKEW_MS, NOW)).toBe(NOW);
  });

  it("rejects anything further in the future", () => {
    expect(resolveClientTime(NOW + CLIENT_CLOCK_SKEW_MS + 1, NOW)).toBeNull();
  });
});
