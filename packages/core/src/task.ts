import type { CalendarDate } from "@core/day";
import { type Transition, type TransitionTable, transition } from "@core/transition";

export const TASK_STATUSES = ["open", "done", "dropped"] as const;

export type TaskStatus = (typeof TASK_STATUSES)[number];

export type TaskAction = "complete" | "drop" | "reopen" | "plan" | "unplan";

export const TASK_VIEWS = ["today", "backlog", "done"] as const;

export type TaskView = (typeof TASK_VIEWS)[number];

export interface Task {
  id: string;
  workspaceId: string;
  itemId: string | null;
  title: string;
  nextAction: string;
  trigger: string | null;
  deadline: CalendarDate | null;
  plannedFor: CalendarDate | null;
  rank: string | null;
  status: TaskStatus;
  completedAt: number | null;
  createdAt: number;
  updatedAt: number;
}

const TASK_TRANSITIONS = {
  open: {
    complete: "done",
    drop: "dropped",
    // Planning doesn't change the status, but only an open task can be planned.
    plan: "open",
    unplan: "open",
  },
  done: { reopen: "open" },
  dropped: { reopen: "open" },
} as const satisfies TransitionTable<TaskStatus, TaskAction>;

export function taskTransition(from: TaskStatus, action: TaskAction): Transition<TaskStatus> {
  return transition(TASK_TRANSITIONS, from, action);
}
