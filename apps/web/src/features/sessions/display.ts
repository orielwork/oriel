export type SessionState = "focus" | "interrupted" | "break" | "ended";

// Colour never carries the state on its own, so each one is a dot beside its own words.
export const sessionStates: Record<SessionState, { label: string; dot: string }> = {
  focus: { label: "In a session", dot: "bg-status-focus animate-pulse" },
  interrupted: { label: "Interrupted", dot: "bg-status-interrupted" },
  break: { label: "On a break", dot: "bg-status-break" },
  ended: { label: "Session ended", dot: "bg-status-ended" },
};

export function elapsedSince(startedAt: number, now: number): string {
  const seconds = Math.max(0, Math.floor((now - startedAt) / 1000));
  const parts = [Math.floor(seconds / 60) % 60, seconds % 60];
  if (seconds >= 3600) {
    parts.unshift(Math.floor(seconds / 3600));
  }
  return parts.map((part, index) => (index === 0 ? part : String(part).padStart(2, "0"))).join(":");
}
