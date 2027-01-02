import { describe, expect, it } from "vitest";
import { sessionFixture } from "@/test/server";
import { ringReading, sessionPhase } from "./display";

const NOW = Date.parse("2026-12-29T10:00:00Z");
const MINUTE = 60_000;

const running = (overrides: Partial<ReturnType<typeof sessionFixture>> = {}) =>
  sessionFixture({
    started_at: NOW - 10 * MINUTE,
    focus_since: NOW - 10 * MINUTE,
    check_in_due_at: NOW + 50 * MINUTE,
    ...overrides,
  });

const breakEvent = (at: number) => ({
  id: "e1",
  session_id: "session-1",
  type: "break" as const,
  at,
  capture_id: null,
  created_at: at,
});

describe("the phase a session is in", () => {
  it("is focus until the ring runs out, then overtime", () => {
    expect(sessionPhase(running(), NOW)).toBe("focus");
    expect(sessionPhase(running({ focus_since: NOW - 25 * MINUTE }), NOW)).toBe("overtime");
  });

  it("asks before it suggests, where the limits are set that way round", () => {
    // Both are settings now, so a check-in can fall before the ring does. The question outranks
    // the suggestion, because one of them needs answering and the other does not.
    const session = running({ focus_since: NOW - 30 * MINUTE, check_in_due_at: NOW - MINUTE });

    expect(sessionPhase(session, NOW)).toBe("checkin");
  });

  it("separates a break still running from one that is up", () => {
    expect(sessionPhase(running({ state: "break", break_due_at: NOW + MINUTE }), NOW)).toBe(
      "break",
    );
    expect(sessionPhase(running({ state: "break", break_due_at: NOW - MINUTE }), NOW)).toBe(
      "rested",
    );
  });

  it("never reports a phase the session is not in", () => {
    expect(sessionPhase(running({ state: "interrupted" }), NOW)).toBe("interrupted");
    expect(sessionPhase(running({ state: "ended", ended_at: NOW }), NOW)).toBe("ended");
  });
});

describe("what the ring reads", () => {
  it("drains towards the suggestion and says so", () => {
    const reading = ringReading(running(), "focus", NOW);

    expect(reading.ms).toBe(15 * MINUTE);
    expect(reading.over).toBe(false);
    expect(reading.caption).toBe("left");
    expect(reading.fraction).toBeCloseTo(0.6);
  });

  it("carries on from before an interruption", () => {
    const session = running({ focus_since: NOW - 2 * MINUTE, focus_carried_ms: 15 * MINUTE });

    expect(ringReading(session, "focus", NOW).ms).toBe(8 * MINUTE);
    expect(sessionPhase(session, NOW + 7 * MINUTE)).toBe("focus");
    expect(sessionPhase(session, NOW + 8 * MINUTE)).toBe("overtime");
    expect(ringReading(session, "overtime", NOW + 9 * MINUTE).ms).toBe(MINUTE);
  });

  it("stands full and counts up once it is past", () => {
    const session = running({ focus_since: NOW - 27 * MINUTE });
    const reading = ringReading(session, "overtime", NOW);

    expect(reading.ms).toBe(2 * MINUTE);
    expect(reading.over).toBe(true);
    expect(reading.fraction).toBe(1);
  });

  // The ring is read from the server's instants against the browser's clock, and the two are not
  // the same clock. Neither direction of skew may produce a number outside the window.
  it("holds a skewed clock inside the window rather than showing a wrong number", () => {
    const behind = ringReading(running({ focus_since: NOW + 5 * MINUTE }), "focus", NOW);
    expect(behind.ms).toBe(25 * MINUTE);
    expect(behind.fraction).toBe(1);

    const ahead = ringReading(running({ focus_since: NOW - 99 * MINUTE }), "focus", NOW);
    expect(ahead.ms).toBe(0);
    expect(ahead.fraction).toBe(0);
  });

  it("falls back to the session's own length when the instant it counts from is missing", () => {
    const reading = ringReading(running({ focus_since: null }), "focus", NOW);

    // Never "left" over a number that is counting the other way: the caption comes from the same
    // reading as the number, so the two cannot disagree.
    expect(reading.caption).toBe("in this session");
    expect(reading.ms).toBe(10 * MINUTE);
    expect(reading.over).toBe(false);
    expect(reading.fraction).toBe(1);
  });

  it("drains a break over the length it was given", () => {
    const session = running({
      state: "break",
      break_due_at: NOW + 3 * MINUTE,
      events: [breakEvent(NOW - 5 * MINUTE)],
    });
    const reading = ringReading(session, "break", NOW);

    expect(reading.ms).toBe(3 * MINUTE);
    expect(reading.caption).toBe("of break left");
    expect(reading.fraction).toBeCloseTo(0.375);
  });

  it("counts past a break that is up without needing the event that began it", () => {
    const session = running({ state: "break", break_due_at: NOW - 90_000, events: [] });
    const reading = ringReading(session, "rested", NOW);

    expect(reading.ms).toBe(90_000);
    expect(reading.over).toBe(true);
    expect(reading.caption).toBe("past the break");
  });

  it("says it is on a break when nothing says how long the break was", () => {
    const session = running({ state: "break", break_due_at: null, events: [] });

    expect(ringReading(session, "break", NOW).caption).toBe("on a break");
  });

  it("reports the focus it kept once the session has ended", () => {
    const session = running({
      state: "ended",
      ended_at: NOW,
      durations: { focus_ms: 22 * MINUTE, interrupted_ms: 0, break_ms: 0, interruptions: 0 },
    });
    const reading = ringReading(session, "ended", NOW);

    expect(reading.ms).toBe(22 * MINUTE);
    expect(reading.caption).toBe("of focus");
  });
});
