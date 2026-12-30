import { tasksScreen } from "@/routes/screens";
import type { TaskView } from "./use-tasks";

export function tasksHref(
  view: TaskView,
  task?: string | undefined,
  date?: string | undefined,
): string {
  const params = new URLSearchParams();
  if (view !== "planned") {
    params.set("view", view);
  }
  // Only the day's list is read a day at a time, and today needs no saying: a bare /tasks is the
  // day you are in, which is what every link into the screen from outside it means.
  if (date !== undefined) {
    params.set("date", date);
  }
  if (task !== undefined) {
    params.set("task", task);
  }

  const query = params.toString();
  return query === "" ? tasksScreen.path : `${tasksScreen.path}?${query}`;
}
