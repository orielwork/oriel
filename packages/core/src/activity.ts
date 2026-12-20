import type { CalendarDate } from "@core/day";
import type { ItemOutcome } from "@core/item";

export const ACTIVITY_TYPES = [
  "item_captured",
  "item_processed",
  "item_reopened",
  "task_created",
  "task_planned",
  "task_unplanned",
  "task_completed",
  "task_dropped",
  "task_reopened",
  "task_carried",
  "task_returned",
  "session_started",
  "session_interrupted",
  "session_break",
  "session_resumed",
  "session_ended",
  "sweep",
  "close",
  "review",
] as const;

export type ActivityType = (typeof ACTIVITY_TYPES)[number];

export const MANUAL_ACTIVITY_TYPES = ["sweep", "review"] as const;

export type ManualActivityType = (typeof MANUAL_ACTIVITY_TYPES)[number];

export interface ActivityEvent {
  id: string;
  workspaceId: string;
  type: ActivityType;
  day: CalendarDate;
  at: number;
  itemId: string | null;
  taskId: string | null;
  sessionId: string | null;
  source: string | null;
  outcome: ItemOutcome | null;
  ageMs: number | null;
  focusMs: number | null;
  breakMs: number | null;
  interruptedMs: number | null;
  interruptions: number | null;
  timesCarried: number | null;
  count: number | null;
  tasksPlanned: number | null;
  tasksCarried: number | null;
  tasksReturned: number | null;
}

export interface DailyStats {
  workspaceId: string;
  day: CalendarDate;
  itemsCaptured: number;
  itemsProcessed: number;
  tasksCreated: number;
  tasksPlanned: number | null;
  tasksCompleted: number;
  tasksDropped: number;
  tasksCarried: number | null;
  tasksReturned: number | null;
  sessions: number;
  focusMs: number;
  breakMs: number;
  interruptedMs: number;
  interruptions: number;
  swept: boolean;
  closed: boolean;
  computedAt: number;
}
