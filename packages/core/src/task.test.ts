import { taskTransition } from "@core/task";
import { describe, expect, it } from "vitest";

const withStep = true;
const withoutStep = false;

describe("taskTransition", () => {
  it("promotes a draft that has a step", () => {
    expect(taskTransition("draft", "promote", withStep)).toEqual({ allowed: true, state: "open" });
  });

  it("completes and drops an open task", () => {
    expect(taskTransition("open", "complete", withStep)).toEqual({ allowed: true, state: "done" });
    expect(taskTransition("open", "drop", withStep)).toEqual({ allowed: true, state: "dropped" });
  });

  it("reopens a done or dropped task", () => {
    expect(taskTransition("done", "reopen", withStep)).toEqual({ allowed: true, state: "open" });
    expect(taskTransition("dropped", "reopen", withStep)).toEqual({ allowed: true, state: "open" });
  });

  it("reopens a done task that gains a step", () => {
    expect(taskTransition("done", "add_step", withStep)).toEqual({ allowed: true, state: "open" });
  });

  it("reopens a done task when a step is unticked, and leaves a dropped one dropped", () => {
    expect(taskTransition("done", "untick_step", withStep)).toEqual({
      allowed: true,
      state: "open",
    });
    expect(taskTransition("dropped", "untick_step", withStep)).toEqual({ allowed: false });
  });

  it("has no add_step transition for any status but done", () => {
    expect(taskTransition("open", "add_step", withStep)).toEqual({ allowed: false });
    expect(taskTransition("draft", "add_step", withStep)).toEqual({ allowed: false });
    expect(taskTransition("dropped", "add_step", withStep)).toEqual({ allowed: false });
  });

  it("leaves a planned task open", () => {
    expect(taskTransition("open", "plan", withStep)).toEqual({ allowed: true, state: "open" });
    expect(taskTransition("open", "unplan", withStep)).toEqual({ allowed: true, state: "open" });
  });

  it("refuses to plan a task that is no longer open", () => {
    expect(taskTransition("done", "plan", withStep)).toEqual({ allowed: false });
    expect(taskTransition("dropped", "unplan", withStep)).toEqual({ allowed: false });
    expect(taskTransition("draft", "plan", withStep)).toEqual({ allowed: false });
  });

  it("refuses to complete or drop a task twice", () => {
    expect(taskTransition("done", "complete", withStep)).toEqual({ allowed: false });
    expect(taskTransition("dropped", "drop", withStep)).toEqual({ allowed: false });
    expect(taskTransition("open", "reopen", withStep)).toEqual({ allowed: false });
  });

  it("refuses to promote a draft with no incomplete step", () => {
    expect(taskTransition("draft", "promote", withoutStep)).toEqual({ allowed: false });
  });

  it("refuses to reopen a task whose steps are all complete", () => {
    expect(taskTransition("done", "reopen", withoutStep)).toEqual({ allowed: false });
    expect(taskTransition("dropped", "reopen", withoutStep)).toEqual({ allowed: false });
  });

  it("still plans an open task whose steps are all complete", () => {
    expect(taskTransition("open", "plan", withoutStep)).toEqual({ allowed: true, state: "open" });
    expect(taskTransition("open", "unplan", withoutStep)).toEqual({ allowed: true, state: "open" });
  });

  it("allows a task to leave open with no step outstanding", () => {
    expect(taskTransition("open", "complete", withoutStep)).toEqual({
      allowed: true,
      state: "done",
    });
    expect(taskTransition("open", "drop", withoutStep)).toEqual({
      allowed: true,
      state: "dropped",
    });
  });
});
