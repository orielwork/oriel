import { describe, expect, it } from "vitest";
import { eachOf } from "@/features/selection/bulk-run";

describe("eachOf", () => {
  it("runs every row a few at a time, and carries on past one that fails", async () => {
    const ids = Array.from({ length: 11 }, (_, index) => String(index));
    const called: string[] = [];
    let running = 0;
    let most = 0;

    const outcome = await eachOf(ids, async (id) => {
      called.push(id);
      running += 1;
      most = Math.max(most, running);
      await Promise.resolve();
      running -= 1;
      if (id === "2") {
        throw new Error("refused");
      }
    });

    expect(called).toEqual(ids);
    expect(most).toBe(4);
    expect(outcome).toEqual({ done: 10, failed: 1, reason: "refused" });
  });
});
