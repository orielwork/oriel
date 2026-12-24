import { hasIncompleteStep, nextAction, type Step } from "@core/step";
import { describe, expect, it } from "vitest";

const NOW = Date.parse("2026-12-19T09:00:00Z");

const step = (id: string, rank: string, completedAt: number | null): Step => ({
  id,
  workspaceId: "w",
  taskId: "t",
  content: id,
  rank,
  completedAt,
  createdAt: NOW,
  updatedAt: NOW,
});

describe("nextAction", () => {
  it("reads the first incomplete step in rank order", () => {
    const steps = [step("a", "a0", NOW), step("b", "a1", null), step("c", "a2", null)];

    expect(nextAction(steps)?.id).toBe("b");
  });

  it("has no next action when every step is complete", () => {
    expect(nextAction([step("a", "a0", NOW)])).toBeNull();
  });

  it("has no next action without steps", () => {
    expect(nextAction([])).toBeNull();
  });
});

describe("hasIncompleteStep", () => {
  it("is true only while a step is outstanding", () => {
    expect(hasIncompleteStep([step("a", "a0", NOW), step("b", "a1", null)])).toBe(true);
    expect(hasIncompleteStep([step("a", "a0", NOW)])).toBe(false);
    expect(hasIncompleteStep([])).toBe(false);
  });
});
