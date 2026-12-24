import { rankBetween } from "@core/rank";
import { describe, expect, it } from "vitest";

describe("rankBetween", () => {
  it("generates sortable keys for the start, the end and between two ranks", () => {
    const first = rankBetween(null, null);
    const last = rankBetween(first, null);
    const start = rankBetween(null, first);
    const middle = rankBetween(first, last);

    expect(start < first).toBe(true);
    expect(first < middle).toBe(true);
    expect(middle < last).toBe(true);
  });
});
