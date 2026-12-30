import { focusScreen } from "@/routes/screens";

/**
 * Where a session is read, remembering the list it was started from. The session screen hangs off
 * Tasks, and Tasks is read a view at a time, so without this the way back always pointed at
 * Planned even for a task started from the Backlog.
 */
export function focusHref(from?: string, steps = false): string {
  const params = new URLSearchParams();
  // Planned is what a bare path already means, here as in `tasksHref`.
  if (from !== undefined && from !== "planned") {
    params.set("from", from);
  }
  if (steps) {
    params.set("steps", "open");
  }

  const query = params.toString();
  return query === "" ? focusScreen.path : `${focusScreen.path}?${query}`;
}
