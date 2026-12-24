import type { CalendarDate } from "@core/day";

export const ACTIVITY_TYPES = [
  "capture_captured",
  "capture_processed",
  "capture_reopened",
  "capture_deleted",
  "task_created",
  "task_planned",
  "task_unplanned",
  "task_completed",
  "task_dropped",
  "task_reopened",
  "task_carried",
  "task_returned",
  "task_deleted",
  "step_completed",
  "session_started",
  "session_interrupted",
  "session_break",
  "session_resumed",
  "session_ended",
  "session_deleted",
  "close",
] as const;

export type ActivityType = (typeof ACTIVITY_TYPES)[number];

export interface ActivityEvent {
  id: string;
  workspaceId: string;
  type: ActivityType;
  day: CalendarDate;
  at: number;
  captureId: string | null;
  taskId: string | null;
  sessionId: string | null;
  stepId: string | null;
  source: string | null;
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
  capturesCaptured: number;
  capturesProcessed: number;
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
