import { REJECTED, type Transition } from "@core/transition";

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

const SESSION_EVENTS = {
  start: { from: [null], to: "focus" },
  interrupt: { from: ["focus"], to: "interrupted" },
  break: { from: ["focus"], to: "break" },
  resume: { from: ["interrupted", "break"], to: "focus" },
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

function addSpan(durations: SessionDurations, state: SessionState, ms: number): void {
  const span = SPAN_OF[state];
  if (span !== null) {
    durations[span] += ms;
  }
}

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
    addSpan(durations, state, Math.max(0, at - since));
  }

  return durations;
}
