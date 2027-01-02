import {
  type SessionEvent,
  type SessionEventType,
  type SessionLimits,
  sessionDurations,
  sessionLimits,
  sessionTiming,
  sessionTransition,
  suggestedBreakMs,
} from "@core/session";
import { describe, expect, it } from "vitest";

const START = Date.parse("2026-12-19T09:00:00Z");
const MINUTE = 60_000;

const LIMITS: SessionLimits = sessionLimits({
  focusCheckInMinutes: 60,
  abandonAfterMinutes: 30,
  breakMinutes: 5,
  longerBreaks: true,
});

const event = (
  type: SessionEventType,
  minute: number,
  receivedAtMinute = minute,
): Pick<SessionEvent, "type" | "at" | "createdAt"> => ({
  type,
  at: START + minute * MINUTE,
  createdAt: START + receivedAtMinute * MINUTE,
});

describe("sessionTransition", () => {
  it("starts a session into focus", () => {
    expect(sessionTransition(null, "start")).toEqual({ allowed: true, state: "focus" });
  });

  it("refuses any other first event", () => {
    expect(sessionTransition(null, "interrupt")).toEqual({ allowed: false });
    expect(sessionTransition(null, "end")).toEqual({ allowed: false });
    expect(sessionTransition(null, "checkin")).toEqual({ allowed: false });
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

  // A check-in answers a question only a focusing session asks, and answering it changes nothing
  // about the state: the session was being worked on and still is.
  it("checks in from focus and from nowhere else", () => {
    expect(sessionTransition("focus", "checkin")).toEqual({ allowed: true, state: "focus" });
    expect(sessionTransition("break", "checkin")).toEqual({ allowed: false });
    expect(sessionTransition("interrupted", "checkin")).toEqual({ allowed: false });
    expect(sessionTransition("ended", "checkin")).toEqual({ allowed: false });
  });

  it("ends from any running state", () => {
    for (const state of ["focus", "interrupted", "break"] as const) {
      expect(sessionTransition(state, "end")).toEqual({ allowed: true, state: "ended" });
    }
  });

  it("allows nothing once a session has ended", () => {
    for (const type of ["interrupt", "break", "resume", "checkin", "end"] as const) {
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

    expect(sessionDurations(events, START + 90 * MINUTE, LIMITS)).toEqual({
      focusMs: 43 * MINUTE,
      interruptedMs: 2 * MINUTE,
      breakMs: 5 * MINUTE,
      interruptions: 1,
    });
  });

  it("measures the current span of a running session up to the given instant", () => {
    const events = [event("start", 0), event("interrupt", 10)];

    expect(sessionDurations(events, START + 15 * MINUTE, LIMITS)).toEqual({
      focusMs: 10 * MINUTE,
      interruptedMs: 5 * MINUTE,
      breakMs: 0,
      interruptions: 1,
    });
  });

  it("does not depend on the order the events arrive in", () => {
    const shuffled = [event("end", 20), event("start", 0), event("resume", 8), event("break", 5)];

    expect(sessionDurations(shuffled, START, LIMITS)).toEqual({
      focusMs: 17 * MINUTE,
      interruptedMs: 0,
      breakMs: 3 * MINUTE,
      interruptions: 0,
    });
  });

  it("counts nothing before the session starts", () => {
    expect(sessionDurations([], START, LIMITS)).toEqual({
      focusMs: 0,
      interruptedMs: 0,
      breakMs: 0,
      interruptions: 0,
    });
  });

  it("never measures a negative span when the clock is behind the last event", () => {
    expect(sessionDurations([event("start", 10)], START, LIMITS)).toEqual({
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

    expect(sessionDurations(events, START + 30 * MINUTE, LIMITS)).toEqual({
      focusMs: 10 * MINUTE,
      interruptedMs: 0,
      breakMs: 0,
      interruptions: 0,
    });
  });

  it("keeps the given order for events at the same instant", () => {
    const events = [event("start", 0), event("end", 10), event("interrupt", 10)];

    expect(sessionDurations(events, START + 20 * MINUTE, LIMITS)).toMatchObject({
      focusMs: 10 * MINUTE,
      interruptedMs: 0,
      interruptions: 0,
    });
  });
});

describe("the focus check-in", () => {
  it("stops counting focus nobody attested to", () => {
    // A laptop asleep for eight hours leaves the session in focus the whole time.
    const timing = sessionTiming([event("start", 0)], START + 480 * MINUTE, LIMITS);

    expect(timing.durations.focusMs).toBe(60 * MINUTE);
    expect(timing.focusSince).toBe(START);
    expect(timing.checkInDueAt).toBe(START + 60 * MINUTE);
  });

  it("counts the whole stretch a check-in attests to", () => {
    // Answered five minutes after the question, so the gap was real work.
    const events = [event("start", 0), event("checkin", 65)];

    expect(sessionDurations(events, START + 65 * MINUTE, LIMITS).focusMs).toBe(65 * MINUTE);
  });

  it("counts only what a late answer claims, and restarts from when it arrived", () => {
    // Away for seven hours, back at minute 480, keeping the hour already counted and no more.
    const events = [event("start", 0), event("checkin", 60, 480)];
    const timing = sessionTiming(events, START + 490 * MINUTE, LIMITS);

    // The hour attested to, plus the ten minutes since the answer landed. The gap between the
    // two is neither focus nor break: nobody was working through it.
    expect(timing.durations.focusMs).toBe(70 * MINUTE);
    expect(timing.focusSince).toBe(START + 480 * MINUTE);
    expect(timing.checkInDueAt).toBe(START + 540 * MINUTE);
  });

  it("trims the hour when the work really stopped earlier", () => {
    const events = [event("start", 0), event("checkin", 20, 480)];

    expect(sessionDurations(events, START + 480 * MINUTE, LIMITS).focusMs).toBe(20 * MINUTE);
  });

  it("asks again an hour after the answer, not an hour after the start", () => {
    const events = [event("start", 0), event("checkin", 65)];

    expect(sessionTiming(events, START + 70 * MINUTE, LIMITS).checkInDueAt).toBe(
      START + 125 * MINUTE,
    );
  });
});

describe("the focus the ring carries", () => {
  const carried = (events: ReturnType<typeof event>[], minute: number) =>
    sessionTiming(events, START + minute * MINUTE, LIMITS).focusCarriedMs;

  it("keeps what was worked before an interruption", () => {
    const events = [event("start", 0), event("interrupt", 15), event("resume", 19)];
    const timing = sessionTiming(events, START + 20 * MINUTE, LIMITS);

    expect(timing.focusCarriedMs).toBe(15 * MINUTE);
    expect(timing.focusSince).toBe(START + 19 * MINUTE);
    // Pressing Resume is an answer, so the question waits its full hour again.
    expect(timing.checkInDueAt).toBe(START + 79 * MINUTE);
  });

  it("adds up over several interruptions", () => {
    const events = [
      event("start", 0),
      event("interrupt", 5),
      event("resume", 6),
      event("interrupt", 10),
      event("resume", 12),
    ];

    expect(carried(events, 13)).toBe(9 * MINUTE);
  });

  it("is nothing at the start, after a break and after a check-in", () => {
    expect(carried([event("start", 0)], 5)).toBe(0);
    expect(carried([event("start", 0), event("break", 20), event("resume", 25)], 26)).toBe(0);
    expect(carried([event("start", 0), event("checkin", 62)], 63)).toBe(0);
  });

  it("forgets what came before a break even when an interruption came first", () => {
    const events = [
      event("start", 0),
      event("interrupt", 5),
      event("resume", 6),
      event("break", 20),
      event("resume", 25),
      event("interrupt", 28),
      event("resume", 29),
    ];

    expect(carried(events, 30)).toBe(3 * MINUTE);
  });
});

describe("a forgotten break", () => {
  it("ends the sitting where the break began", () => {
    const events = [event("start", 0), event("break", 25)];
    const timing = sessionTiming(events, START + 90 * MINUTE, LIMITS);

    expect(timing.abandonedAt).toBe(START + 25 * MINUTE);
    // The break itself counts for nothing: it was not rest, it was the end of the sitting.
    expect(timing.durations).toEqual({
      focusMs: 25 * MINUTE,
      interruptedMs: 0,
      breakMs: 0,
      interruptions: 0,
    });
  });

  it("ends an interruption nobody came back from", () => {
    const events = [event("start", 0), event("interrupt", 25)];

    expect(sessionTiming(events, START + 90 * MINUTE, LIMITS).abandonedAt).toBe(
      START + 25 * MINUTE,
    );
  });

  it("holds a break that is still inside the limit", () => {
    const events = [event("start", 0), event("break", 25)];
    const timing = sessionTiming(events, START + 45 * MINUTE, LIMITS);

    expect(timing.abandonedAt).toBeNull();
    expect(timing.durations.breakMs).toBe(20 * MINUTE);
  });

  it("does not judge a break again once it was come back from", () => {
    const events = [event("start", 0), event("break", 25), event("resume", 85)];
    const timing = sessionTiming(events, START + 100 * MINUTE, LIMITS);

    expect(timing.abandonedAt).toBeNull();
    expect(timing.durations).toMatchObject({ focusMs: 40 * MINUTE, breakMs: 60 * MINUTE });
  });

  it("leaves an ended session alone however long its last break was", () => {
    const events = [event("start", 0), event("break", 25), event("end", 25)];

    expect(sessionTiming(events, START + 500 * MINUTE, LIMITS).abandonedAt).toBeNull();
  });
});

describe("the suggested break", () => {
  it("grows with the focus it follows", () => {
    expect(suggestedBreakMs(20 * MINUTE, LIMITS)).toBe(5 * MINUTE);
    expect(suggestedBreakMs(25 * MINUTE, LIMITS)).toBe(5 * MINUTE);
    expect(suggestedBreakMs(40 * MINUTE, LIMITS)).toBe(8 * MINUTE);
    expect(suggestedBreakMs(50 * MINUTE, LIMITS)).toBe(8 * MINUTE);
    expect(suggestedBreakMs(90 * MINUTE, LIMITS)).toBe(10 * MINUTE);
  });

  it("starts from the length the workspace chose", () => {
    const chosen = { breakMs: 15 * MINUTE, longerBreaks: true };

    expect(suggestedBreakMs(25 * MINUTE, chosen)).toBe(15 * MINUTE);
    expect(suggestedBreakMs(90 * MINUTE, chosen)).toBe(20 * MINUTE);
  });

  it("stays one length when longer breaks are off", () => {
    expect(suggestedBreakMs(90 * MINUTE, { breakMs: 5 * MINUTE, longerBreaks: false })).toBe(
      5 * MINUTE,
    );
  });

  it("does not take a long break for a forgotten one", () => {
    const limits = { ...LIMITS, breakMs: 45 * MINUTE, longerBreaks: false };
    const events = [event("start", 0), event("break", 25)];

    expect(sessionTiming(events, START + 80 * MINUTE, limits).abandonedAt).toBeNull();
    expect(sessionTiming(events, START + 116 * MINUTE, limits).abandonedAt).toBe(
      START + 25 * MINUTE,
    );
  });

  it("is read from the focus actually worked, so overtime is not taken out of the rest", () => {
    const events = [event("start", 0), event("break", 40)];

    expect(sessionTiming(events, START + 45 * MINUTE, LIMITS).breakDueAt).toBe(START + 48 * MINUTE);
  });

  it("counts the whole run of focus, which a check-in splits but does not rest", () => {
    const events = [event("start", 0), event("checkin", 30), event("break", 45)];

    // Forty-five minutes of work in two stretches earns the forty-five minute break, not the one
    // the last stretch alone would.
    expect(sessionTiming(events, START + 50 * MINUTE, LIMITS).breakDueAt).toBe(START + 53 * MINUTE);
  });

  it("starts the run again after a break, since that is the one thing that rests you", () => {
    const events = [event("start", 0), event("break", 40), event("resume", 48), event("break", 58)];

    // Ten minutes since coming back, so five again rather than the eight the first break earned.
    expect(sessionTiming(events, START + 60 * MINUTE, LIMITS).breakDueAt).toBe(START + 63 * MINUTE);
  });

  it("is offered only while the session is on a break", () => {
    const events = [event("start", 0), event("interrupt", 40)];

    expect(sessionTiming(events, START + 45 * MINUTE, LIMITS).breakDueAt).toBeNull();
  });
});
