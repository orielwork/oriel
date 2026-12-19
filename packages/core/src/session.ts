import { REJECTED, type Transition, type TransitionTable, transition } from "@core/transition";

export const DEFAULT_PLANNED_FOCUS_MINUTES = 25;

export const SESSION_STATES = ["focus", "interrupted", "break", "ended"] as const;

export type SessionState = (typeof SESSION_STATES)[number];

export const SESSION_EVENT_TYPES = ["start", "interrupt", "break", "resume", "end"] as const;

export type SessionEventType = (typeof SESSION_EVENT_TYPES)[number];

export interface Session {
  id: string;
  workspaceId: string;
  taskId: string;
  plannedFocusMinutes: number;
  state: SessionState;
  startedAt: number;
  endedAt: number | null;
  createdAt: number;
  updatedAt: number;
}

export interface SessionEvent {
  id: string;
  workspaceId: string;
  sessionId: string;
  type: SessionEventType;
  at: number;
  note: string | null;
  itemId: string | null;
  createdAt: number;
  updatedAt: number;
}

export interface SessionDurations {
  focusMs: number;
  interruptedMs: number;
  breakMs: number;
  interruptions: number;
}

const SESSION_TRANSITIONS = {
  focus: { interrupt: "interrupted", break: "break", end: "ended" },
  interrupted: { resume: "focus", end: "ended" },
  break: { resume: "focus", end: "ended" },
  ended: {},
} as const satisfies TransitionTable<SessionState, SessionEventType>;

const SPAN_OF = {
  focus: "focusMs",
  interrupted: "interruptedMs",
  break: "breakMs",
  ended: null,
} as const satisfies Record<SessionState, keyof SessionDurations | null>;

/** `from` is null before the session's first event, where only `start` is allowed. */
export function sessionTransition(
  from: SessionState | null,
  event: SessionEventType,
): Transition<SessionState> {
  if (from === null) {
    return event === "start" ? { allowed: true, state: "focus" } : REJECTED;
  }
  return transition(SESSION_TRANSITIONS, from, event);
}

function addSpan(durations: SessionDurations, state: SessionState, ms: number): void {
  const span = SPAN_OF[state];
  if (span !== null) {
    durations[span] += ms;
  }
}

/**
 * Time spent in each state, worked out from the event times; the server runs no
 * timer. A session that is still going accrues its current span up to `at`.
 */
export function sessionDurations(
  events: readonly Pick<SessionEvent, "type" | "at">[],
  at: number,
): SessionDurations {
  const durations: SessionDurations = {
    focusMs: 0,
    interruptedMs: 0,
    breakMs: 0,
    interruptions: 0,
  };
  let state: SessionState | null = null;
  let since = 0;

  for (const event of [...events].sort((a, b) => a.at - b.at)) {
    const next = sessionTransition(state, event.type);
    // Events are validated as they're written, so one that is rejected here can only
    // come from a corrupt log; skipping it keeps the span it falls inside intact.
    if (!next.allowed) {
      continue;
    }
    if (state !== null) {
      addSpan(durations, state, event.at - since);
    }
    if (event.type === "interrupt") {
      durations.interruptions += 1;
    }
    state = next.state;
    since = event.at;
  }

  if (state !== null) {
    addSpan(durations, state, at - since);
  }

  return durations;
}
