import { REJECTED, type Transition } from "@core/transition";

export const DEFAULT_PLANNED_FOCUS_MINUTES = 25;

// Three limits the author set by judgement rather than from evidence, so they are workspace
// settings rather than constants: how long unattested focus counts for, how long the answer to
// that question is still taken as "I was here", and how long a break can run before the sitting
// is treated as over.
export const DEFAULT_FOCUS_CHECK_IN_MINUTES = 60;
export const DEFAULT_CHECK_IN_GRACE_MINUTES = 10;
export const DEFAULT_ABANDON_AFTER_MINUTES = 30;

export const DEFAULT_BREAK_MINUTES = 5;
export const DEFAULT_LONGER_BREAKS = true;

// Flowtime's rule: more work earns more rest, so the break is read from the focus actually
// worked, overtime included. Each step names the longest focus it covers.
const EXTRA_REST = [
  { upToFocusMinutes: 25, extraMinutes: 0 },
  { upToFocusMinutes: 50, extraMinutes: 3 },
] as const;

const MOST_EXTRA_MINUTES = 5;

export const SESSION_STATES = ["focus", "interrupted", "break", "ended"] as const;

export type SessionState = (typeof SESSION_STATES)[number];

export const SESSION_EVENT_TYPES = [
  "start",
  "interrupt",
  "break",
  "resume",
  "checkin",
  "end",
] as const;

export type SessionEventType = (typeof SESSION_EVENT_TYPES)[number];

export interface Session {
  id: string;
  workspaceId: string;
  taskId: string;
  plannedFocusMinutes: number;
  state: SessionState;
  startedAt: number;
  endedAt: number | null;
  deletedAt: number | null;
  deletionToken: string | null;
  createdAt: number;
  updatedAt: number;
}

export interface SessionEvent {
  id: string;
  workspaceId: string;
  sessionId: string;
  type: SessionEventType;
  at: number;
  captureId: string | null;
  createdAt: number;
}

export interface SessionDurations {
  focusMs: number;
  interruptedMs: number;
  breakMs: number;
  interruptions: number;
}

export interface SessionLimits {
  checkInAfterMs: number;
  abandonAfterMs: number;
  breakMs: number;
  /** Whether a longer run of focus earns a longer break. */
  longerBreaks: boolean;
}

export interface SessionTiming {
  durations: SessionDurations;
  /** When the current stretch of focus began, while the session is focusing. */
  focusSince: number | null;
  /** Focus already on the ring before this stretch, which an interruption does not clear. */
  focusCarriedMs: number;
  /** When focus stops counting and the session asks whether it is still being worked on. */
  checkInDueAt: number | null;
  /** When the suggested break is over. The break runs on past it; nothing enforces a length. */
  breakDueAt: number | null;
  /** When a break or an interruption ran long enough that the sitting counts as over. */
  abandonedAt: number | null;
}

type TimedEvent = Pick<SessionEvent, "type" | "at" | "createdAt">;

const SESSION_EVENTS = {
  start: { from: [null], to: "focus" },
  interrupt: { from: ["focus"], to: "interrupted" },
  break: { from: ["focus"], to: "break" },
  resume: { from: ["interrupted", "break"], to: "focus" },
  checkin: { from: ["focus"], to: "focus" },
  end: { from: ["focus", "interrupted", "break"], to: "ended" },
} as const satisfies Record<
  SessionEventType,
  { from: readonly (SessionState | null)[]; to: SessionState }
>;

const SPAN_OF = {
  focus: "focusMs",
  interrupted: "interruptedMs",
  break: "breakMs",
  ended: null,
} as const satisfies Record<SessionState, keyof SessionDurations | null>;

export function sessionTransition(
  from: SessionState | null,
  event: SessionEventType,
): Transition<SessionState> {
  const rule = SESSION_EVENTS[event];
  const allowed: readonly (SessionState | null)[] = rule.from;
  return allowed.includes(from) ? { allowed: true, state: rule.to } : REJECTED;
}

export function sessionLimits(settings: {
  focusCheckInMinutes: number;
  abandonAfterMinutes: number;
  breakMinutes: number;
  longerBreaks: boolean;
}): SessionLimits {
  return {
    checkInAfterMs: settings.focusCheckInMinutes * 60_000,
    abandonAfterMs: settings.abandonAfterMinutes * 60_000,
    breakMs: settings.breakMinutes * 60_000,
    longerBreaks: settings.longerBreaks,
  };
}

export function suggestedBreakMs(
  focusMs: number,
  limits: Pick<SessionLimits, "breakMs" | "longerBreaks">,
): number {
  if (!limits.longerBreaks) {
    return limits.breakMs;
  }
  const minutes = focusMs / 60_000;
  const step = EXTRA_REST.find((candidate) => minutes <= candidate.upToFocusMinutes);
  return limits.breakMs + (step?.extraMinutes ?? MOST_EXTRA_MINUTES) * 60_000;
}

// A break chosen to be long is not a forgotten one, so it is given its own length over again
// before the sitting counts as over.
function abandonedAfterMs(
  state: "interrupted" | "break",
  focusRunMs: number,
  limits: SessionLimits,
): number {
  return state === "break"
    ? Math.max(limits.abandonAfterMs, 2 * suggestedBreakMs(focusRunMs, limits))
    : limits.abandonAfterMs;
}

// A stretch of focus counts in full only where the user attested to it, which is what a check-in
// is. Anything else is bounded, because a sleeping laptop leaves the session in focus and would
// otherwise record the whole night as work.
function creditedFocus(span: number, closedBy: SessionEventType | null, limits: SessionLimits) {
  return closedBy === "checkin" ? span : Math.min(span, limits.checkInAfterMs);
}

const NO_TIMING = {
  focusSince: null,
  focusCarriedMs: 0,
  checkInDueAt: null,
  breakDueAt: null,
} as const;

export function sessionTiming(
  events: readonly TimedEvent[],
  at: number,
  limits: SessionLimits,
): SessionTiming {
  const durations: SessionDurations = {
    focusMs: 0,
    interruptedMs: 0,
    breakMs: 0,
    interruptions: 0,
  };
  let state: SessionState | null = null;
  let since = 0;
  // Focus since the last rest, which is what the next break is measured against. A check-in or an
  // interruption splits a stretch without resting anybody, so only coming back from a break
  // starts the count again.
  let focusRunMs = 0;
  // Apart from the run, because answering a check-in starts a fresh ring and rests nobody.
  let ringMs = 0;

  for (const event of [...events].sort((a, b) => a.at - b.at)) {
    const next = sessionTransition(state, event.type);
    if (!next.allowed) {
      continue;
    }
    const span = Math.max(0, event.at - since);
    if (state === "focus") {
      const credited = creditedFocus(span, event.type, limits);
      focusRunMs += credited;
      ringMs = event.type === "checkin" ? 0 : ringMs + credited;
      durations.focusMs += credited;
    } else if (state === "interrupted" || state === "break") {
      // The sitting was over when the break began, so nothing after it belongs to this session,
      // including the event being applied.
      if (span > abandonedAfterMs(state, focusRunMs, limits)) {
        return { durations, ...NO_TIMING, abandonedAt: since };
      }
      durations[SPAN_OF[state]] += span;
    }
    if (event.type === "interrupt") {
      durations.interruptions += 1;
    }
    if (event.type === "resume" && state === "break") {
      focusRunMs = 0;
      ringMs = 0;
    }
    state = next.state;
    // A check-in says "I worked until `at`" and arrives at its own receipt time, so the gap
    // between the two is neither focus nor break and the next stretch starts where it landed.
    since = event.type === "checkin" ? Math.max(event.at, event.createdAt) : event.at;
  }

  if (state === "focus") {
    durations.focusMs += creditedFocus(Math.max(0, at - since), null, limits);
    return {
      durations,
      focusSince: since,
      focusCarriedMs: ringMs,
      checkInDueAt: since + limits.checkInAfterMs,
      breakDueAt: null,
      abandonedAt: null,
    };
  }

  if (state === "interrupted" || state === "break") {
    const span = Math.max(0, at - since);
    if (span > abandonedAfterMs(state, focusRunMs, limits)) {
      return { durations, ...NO_TIMING, abandonedAt: since };
    }
    durations[SPAN_OF[state]] += span;
    return {
      durations,
      ...NO_TIMING,
      breakDueAt: state === "break" ? since + suggestedBreakMs(focusRunMs, limits) : null,
      abandonedAt: null,
    };
  }

  return { durations, ...NO_TIMING, abandonedAt: null };
}

export function sessionDurations(
  events: readonly TimedEvent[],
  at: number,
  limits: SessionLimits,
): SessionDurations {
  return sessionTiming(events, at, limits).durations;
}
