import { rankBetween, taskTransition } from "@core/task";
import { describe, expect, it } from "vitest";

describe("taskTransition", () => {
  it("completes and drops an open task", () => {
    expect(taskTransition("open", "complete")).toEqual({ allowed: true, state: "done" });
    expect(taskTransition("open", "drop")).toEqual({ allowed: true, state: "dropped" });
  });

  it("reopens a done or dropped task", () => {
    expect(taskTransition("done", "reopen")).toEqual({ allowed: true, state: "open" });
    expect(taskTransition("dropped", "reopen")).toEqual({ allowed: true, state: "open" });
  });

  it("leaves a planned task open", () => {
    expect(taskTransition("open", "plan")).toEqual({ allowed: true, state: "open" });
    expect(taskTransition("open", "unplan")).toEqual({ allowed: true, state: "open" });
  });

  it("refuses to plan a task that is no longer open", () => {
    expect(taskTransition("done", "plan")).toEqual({ allowed: false });
    expect(taskTransition("dropped", "unplan")).toEqual({ allowed: false });
  });

  it("refuses to complete or drop a task twice", () => {
    expect(taskTransition("done", "complete")).toEqual({ allowed: false });
    expect(taskTransition("dropped", "drop")).toEqual({ allowed: false });
    expect(taskTransition("open", "reopen")).toEqual({ allowed: false });
  });
});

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
