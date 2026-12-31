import type { CalendarDate } from "@core/day";
import { REJECTED, type Transition, type TransitionTable, transition } from "@core/transition";

export const TASK_STATUSES = ["draft", "open", "done", "dropped"] as const;

export type TaskStatus = (typeof TASK_STATUSES)[number];

export type TaskAction =
  "promote" | "complete" | "drop" | "reopen" | "add_step" | "untick_step" | "plan" | "unplan";

export type TaskStatusAction = "promote" | "complete" | "drop" | "reopen";

export const TASK_VIEWS = ["planned", "backlog", "open", "done", "drafts", "deleted"] as const;

export type TaskView = (typeof TASK_VIEWS)[number];

export interface Task {
  id: string;
  workspaceId: string;
  title: string;
  description: string | null;
  trigger: string | null;
  deadline: CalendarDate | null;
  plannedFor: CalendarDate | null;
  rank: string | null;
  status: TaskStatus;
  timesCarried: number;
  completedAt: number | null;
  deletedAt: number | null;
  deletionToken: string | null;
  createdAt: number;
  updatedAt: number;
}

const TASK_TRANSITIONS = {
  draft: { promote: "open" },
  open: {
    complete: "done",
    drop: "dropped",
    plan: "open",
    unplan: "open",
  },
  done: { reopen: "open", add_step: "open", untick_step: "open" },
  dropped: { reopen: "open" },
} as const satisfies TransitionTable<TaskStatus, TaskAction>;

// "An open task has at least one incomplete step" spans two tables, which a SQLite check
// constraint cannot, so entering `open` is gated here instead. Planning stays open to open,
// and completing the last step is not meant to make a task unplannable.
export function taskTransition(
  from: TaskStatus,
  action: TaskAction,
  hasIncompleteStep: boolean,
): Transition<TaskStatus> {
  const next = transition(TASK_TRANSITIONS, from, action);
  if (!next.allowed || next.state !== "open" || from === "open") return next;
  return hasIncompleteStep ? next : REJECTED;
}
