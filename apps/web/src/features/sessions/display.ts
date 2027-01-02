import type { Session } from "./use-active-session";

export type SessionState = "focus" | "interrupted" | "break" | "ended";

// Colour never carries the state on its own, so each one is a dot beside its own words.
export const sessionStates: Record<SessionState, { label: string; dot: string }> = {
  focus: { label: "In a session", dot: "bg-status-focus animate-pulse" },
  interrupted: { label: "Interrupted", dot: "bg-status-interrupted" },
  break: { label: "On a break", dot: "bg-status-break" },
  ended: { label: "Session ended", dot: "bg-status-ended" },
};

// What the ring is showing, which is finer than the session's four states: focus that has run
// past its suggestion and a break that has run past its own are both still `focus` and `break` to
// the server, and neither is a state a session could be put into.
export type Phase = "focus" | "overtime" | "checkin" | "break" | "rested" | "interrupted" | "ended";

interface PhaseLook {
  /** Said under the ring: what the phase is for, never what to do about it. */
  note: string;
  /** One colour for the ring, its track and the caption, so the phase is read before the words. */
  tone: string;
}

// **The phase names itself in the caption, not in a label of its own.** A line reading "In a
// session" over a running clock said nothing the clock did not, and the state a colour-blind
// reader needs is in the caption's own words: a break says it is a break. The sidebar's session
// bar keeps the full label for anyone who is not on this screen.
export const phases: Record<Phase, PhaseLook> = {
  // Nothing is said under a ring that is doing the ordinary thing: the note exists for the
  // phases where the session might otherwise look like it is about to do something to you.
  focus: { note: "", tone: "text-status-focus" },
  overtime: {
    note: "Carry on, or take the break you have earned.",
    tone: "text-status-overtime",
  },
  checkin: {
    note: "Focus stopped counting while nobody answered.",
    tone: "text-status-overtime",
  },
  break: { note: "Nothing counts as focus until you resume.", tone: "text-status-break" },
  rested: { note: "The session waits here until you resume it.", tone: "text-status-break" },
  interrupted: {
    note: "Focus has stopped counting. Resume when you are back.",
    tone: "text-status-interrupted",
  },
  ended: { note: "", tone: "text-status-ended" },
};

export function plannedMs(session: Session): number {
  // A ring of no length cannot drain, and the readout would divide by it.
  return Math.max(60_000, session.planned_focus_minutes * 60_000);
}

// An interruption stops the ring without starting it again, so the ring drains from before this
// stretch began by however much was already on it.
function ringSince(session: Session): number | null {
  return session.focus_since === null ? null : session.focus_since - session.focus_carried_ms;
}

export function sessionPhase(session: Session, now: number): Phase {
  if (session.state === "ended") {
    return "ended";
  }
  if (session.state === "interrupted") {
    return "interrupted";
  }
  if (session.state === "break") {
    return session.break_due_at !== null && now >= session.break_due_at ? "rested" : "break";
  }
  // Both limits are settings, so a check-in can fall before the ring runs out as well as after
  // it. Whichever has arrived matters more, and the question outranks the suggestion.
  if (session.check_in_due_at !== null && now >= session.check_in_due_at) {
    return "checkin";
  }
  const since = ringSince(session);
  return since !== null && now >= since + plannedMs(session) ? "overtime" : "focus";
}

export interface RingReading {
  /** How much of the ring is left to drain, from 1 to 0. */
  fraction: number;
  /** The time in the middle of it. */
  ms: number;
  /** Counting up rather than down, which the readout marks with a `+`. */
  over: boolean;
  /** What that time is, said under it. One reading, so these three can never disagree. */
  caption: string;
}

// The browser's clock is not the server's, so a span can arrive negative or longer than the
// window it belongs to. Both are held inside the window rather than shown as a wrong number.
function held(ms: number, within: number): number {
  return Math.min(Math.max(0, ms), within);
}

function lastEventAt(session: Session, type: string): number | null {
  for (let index = session.events.length - 1; index >= 0; index -= 1) {
    const event = session.events[index];
    if (event?.type === type) {
      return event.at;
    }
  }
  return null;
}

function breakLength(session: Session): number | null {
  const started = lastEventAt(session, "break");
  if (started === null || session.break_due_at === null) {
    return null;
  }
  const length = session.break_due_at - started;
  return length > 0 ? length : null;
}

// Where a phase has lost the instant it counts from, the session's own length is still true, so
// the ring stands full and says what it is actually showing rather than claiming a countdown.
function wholeSession(session: Session, now: number, caption: string): RingReading {
  return {
    fraction: 1,
    ms: Math.max(0, now - session.started_at),
    over: false,
    caption,
  };
}

export function ringReading(session: Session, phase: Phase, now: number): RingReading {
  if (phase === "ended") {
    return { fraction: 1, ms: session.durations.focus_ms, over: false, caption: "of focus" };
  }
  if (phase === "interrupted") {
    const since = lastEventAt(session, "interrupt") ?? session.started_at;
    return { fraction: 1, ms: Math.max(0, now - since), over: true, caption: "interrupted" };
  }
  // A break that has run out needs only the instant it ran out at, while one still draining also
  // needs the length it is draining over, which is read back from the event that began it.
  if (phase === "rested" && session.break_due_at !== null) {
    return {
      fraction: 1,
      ms: Math.max(0, now - session.break_due_at),
      over: true,
      caption: "past the break",
    };
  }
  if (phase === "break" || phase === "rested") {
    const length = breakLength(session);
    if (session.break_due_at === null || length === null) {
      return wholeSession(session, now, "on a break");
    }
    const left = held(session.break_due_at - now, length);
    return { fraction: left / length, ms: left, over: false, caption: "of break left" };
  }
  if (phase === "checkin") {
    if (session.check_in_due_at === null) {
      return wholeSession(session, now, "in this session");
    }
    return {
      fraction: 1,
      ms: Math.max(0, now - session.check_in_due_at),
      over: true,
      caption: "since the question",
    };
  }
  const since = ringSince(session);
  if (since === null) {
    return wholeSession(session, now, "in this session");
  }
  const planned = plannedMs(session);
  if (phase === "overtime") {
    return {
      fraction: 1,
      ms: Math.max(0, now - since - planned),
      over: true,
      caption: "over",
    };
  }
  const left = held(since + planned - now, planned);
  return { fraction: left / planned, ms: left, over: false, caption: "left" };
}

export function elapsedSince(startedAt: number, now: number): string {
  const seconds = Math.max(0, Math.floor((now - startedAt) / 1000));
  const parts = [Math.floor(seconds / 60) % 60, seconds % 60];
  if (seconds >= 3600) {
    parts.unshift(Math.floor(seconds / 3600));
  }
  return parts.map((part, index) => (index === 0 ? part : String(part).padStart(2, "0"))).join(":");
}

export function duration(ms: number): string {
  return elapsedSince(0, ms);
}

/** Minutes, rounded for reading rather than for arithmetic. */
export function minutes(ms: number): number {
  return Math.max(0, Math.round(ms / 60_000));
}
