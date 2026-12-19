import {
  type SessionEvent,
  type SessionEventType,
  sessionDurations,
  sessionTransition,
} from "@core/session";
import { describe, expect, it } from "vitest";

const START = Date.parse("2026-12-19T09:00:00Z");
const MINUTE = 60_000;

const event = (type: SessionEventType, minute: number): Pick<SessionEvent, "type" | "at"> => ({
  type,
  at: START + minute * MINUTE,
});

describe("sessionTransition", () => {
  it("starts a session into focus", () => {
    expect(sessionTransition(null, "start")).toEqual({ allowed: true, state: "focus" });
  });

  it("refuses any other first event", () => {
    expect(sessionTransition(null, "interrupt")).toEqual({ allowed: false });
    expect(sessionTransition(null, "end")).toEqual({ allowed: false });
  });

  it("refuses to start a session that is already running", () => {
    expect(sessionTransition("focus", "start")).toEqual({ allowed: false });
    expect(sessionTransition("ended", "start")).toEqual({ allowed: false });
  });

  it("interrupts and breaks out of focus", () => {
    expect(sessionTransition("focus", "interrupt")).toEqual({
      allowed: true,
      state: "interrupted",
    });
    expect(sessionTransition("focus", "break")).toEqual({ allowed: true, state: "break" });
  });

  it("resumes from an interruption or a break", () => {
    expect(sessionTransition("interrupted", "resume")).toEqual({ allowed: true, state: "focus" });
    expect(sessionTransition("break", "resume")).toEqual({ allowed: true, state: "focus" });
  });

  it("refuses to resume a session that is already in focus", () => {
    expect(sessionTransition("focus", "resume")).toEqual({ allowed: false });
  });

  it("ends from any running state", () => {
    for (const state of ["focus", "interrupted", "break"] as const) {
      expect(sessionTransition(state, "end")).toEqual({ allowed: true, state: "ended" });
    }
  });

  it("allows nothing once a session has ended", () => {
    for (const type of ["interrupt", "break", "resume", "end"] as const) {
      expect(sessionTransition("ended", type)).toEqual({ allowed: false });
    }
  });
});

describe("sessionDurations", () => {
  it("adds up the spans of a finished session", () => {
    const events = [
      event("start", 0),
      event("interrupt", 10),
      event("resume", 12),
      event("break", 30),
      event("resume", 35),
      event("end", 50),
    ];

    expect(sessionDurations(events, START + 90 * MINUTE)).toEqual({
      focusMs: 43 * MINUTE,
      interruptedMs: 2 * MINUTE,
      breakMs: 5 * MINUTE,
      interruptions: 1,
    });
  });

  it("measures the current span of a running session up to the given instant", () => {
    const events = [event("start", 0), event("interrupt", 10)];

    expect(sessionDurations(events, START + 15 * MINUTE)).toEqual({
      focusMs: 10 * MINUTE,
      interruptedMs: 5 * MINUTE,
      breakMs: 0,
      interruptions: 1,
    });
  });

  it("does not depend on the order the events arrive in", () => {
    const shuffled = [event("end", 20), event("start", 0), event("resume", 8), event("break", 5)];

    expect(sessionDurations(shuffled, START)).toEqual({
      focusMs: 17 * MINUTE,
      interruptedMs: 0,
      breakMs: 3 * MINUTE,
      interruptions: 0,
    });
  });

  it("counts nothing before the session starts", () => {
    expect(sessionDurations([], START)).toEqual({
      focusMs: 0,
      interruptedMs: 0,
      breakMs: 0,
      interruptions: 0,
    });
  });

  it("never measures a negative span when the clock is behind the last event", () => {
    expect(sessionDurations([event("start", 10)], START)).toEqual({
      focusMs: 0,
      interruptedMs: 0,
      breakMs: 0,
      interruptions: 0,
    });
  });

  it("ignores events the session could not have taken", () => {
    const events = [
      event("start", 0),
      event("end", 10),
      event("resume", 20),
      event("interrupt", 25),
    ];

    expect(sessionDurations(events, START + 30 * MINUTE)).toEqual({
      focusMs: 10 * MINUTE,
      interruptedMs: 0,
      breakMs: 0,
      interruptions: 0,
    });
  });

  it("keeps the given order for events at the same instant", () => {
    const events = [event("start", 0), event("end", 10), event("interrupt", 10)];

    expect(sessionDurations(events, START + 20 * MINUTE)).toMatchObject({
      focusMs: 10 * MINUTE,
      interruptedMs: 0,
      interruptions: 0,
    });
  });
});
