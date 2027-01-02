import {
  ACTIVITY_TYPES,
  DEFAULT_ABANDON_AFTER_MINUTES,
  DEFAULT_BREAK_MINUTES,
  DEFAULT_CHECK_IN_GRACE_MINUTES,
  DEFAULT_DAY_START_HOUR,
  DEFAULT_FOCUS_CHECK_IN_MINUTES,
  DEFAULT_LONGER_BREAKS,
  DEFAULT_OLDER_AFTER_DAYS,
  DEFAULT_PAYLOAD_RETENTION_DAYS,
  DEFAULT_PLANNED_FOCUS_MINUTES,
  DEFAULT_TIME_ZONE,
  SESSION_EVENT_TYPES,
  SESSION_STATES,
  TASK_STATUSES,
} from "@oriel/core";
import { sql } from "drizzle-orm";
import {
  check,
  index,
  integer,
  primaryKey,
  sqliteTable,
  text,
  uniqueIndex,
} from "drizzle-orm/sqlite-core";

const id = () => text("id").primaryKey();

const workspaceId = () =>
  text("workspace_id")
    .notNull()
    .references(() => workspaces.id, { onDelete: "cascade" });

export const workspaces = sqliteTable(
  "workspaces",
  {
    id: id(),
    name: text("name").notNull(),
    timeZone: text("time_zone").notNull().default(DEFAULT_TIME_ZONE),
    dayStartHour: integer("day_start_hour").notNull().default(DEFAULT_DAY_START_HOUR),
    olderAfterDays: integer("older_after_days").notNull().default(DEFAULT_OLDER_AFTER_DAYS),
    purgeAfterDays: integer("purge_after_days"),
    payloadRetentionDays: integer("payload_retention_days")
      .notNull()
      .default(DEFAULT_PAYLOAD_RETENTION_DAYS),
    focusMinutes: integer("focus_minutes").notNull().default(DEFAULT_PLANNED_FOCUS_MINUTES),
    focusCheckInMinutes: integer("focus_check_in_minutes")
      .notNull()
      .default(DEFAULT_FOCUS_CHECK_IN_MINUTES),
    checkInGraceMinutes: integer("check_in_grace_minutes")
      .notNull()
      .default(DEFAULT_CHECK_IN_GRACE_MINUTES),
    abandonAfterMinutes: integer("abandon_after_minutes")
      .notNull()
      .default(DEFAULT_ABANDON_AFTER_MINUTES),
    // Not in the checks below: changing one rebuilds this table, and on D1 that deletes everything
    // in the workspace.
    breakMinutes: integer("break_minutes").notNull().default(DEFAULT_BREAK_MINUTES),
    longerBreaks: integer("longer_breaks", { mode: "boolean" })
      .notNull()
      .default(DEFAULT_LONGER_BREAKS),
    lastPurgedAt: integer("last_purged_at"),
    revision: integer("revision").notNull().default(0),
    createdAt: integer("created_at").notNull(),
    updatedAt: integer("updated_at").notNull(),
  },
  (t) => [
    check("ws_day_start_range", sql`${t.dayStartHour} between 0 and 23`),
    check(
      "ws_positive_days",
      sql`${t.olderAfterDays} > 0 and ${t.payloadRetentionDays} > 0 and (${t.purgeAfterDays} is null or ${t.purgeAfterDays} > 0)`,
    ),
    check(
      "ws_positive_focus_minutes",
      sql`${t.focusMinutes} > 0 and ${t.focusCheckInMinutes} > 0 and ${t.checkInGraceMinutes} > 0 and ${t.abandonAfterMinutes} > 0`,
    ),
  ],
);

export const captures = sqliteTable(
  "captures",
  {
    id: id(),
    workspaceId: workspaceId(),
    title: text("title"),
    text: text("text").notNull(),
    source: text("source").notNull().default("http"),
    payload: text("payload", { mode: "json" }).$type<unknown>(),
    payloadExpiresAt: integer("payload_expires_at"),
    processedAt: integer("processed_at"),
    deletedAt: integer("deleted_at"),
    deletionToken: text("deletion_token"),
    createdAt: integer("created_at").notNull(),
    updatedAt: integer("updated_at").notNull(),
  },
  (t) => [
    index("captures_inbox_idx").on(t.workspaceId, t.deletedAt, t.processedAt, t.createdAt),
    index("captures_updated_idx").on(t.workspaceId, t.updatedAt),
  ],
);

export const tasks = sqliteTable(
  "tasks",
  {
    id: id(),
    workspaceId: workspaceId(),
    title: text("title").notNull(),
    description: text("description"),
    trigger: text("trigger"),
    deadline: text("deadline"),
    plannedFor: text("planned_for"),
    rank: text("rank"),
    status: text("status", { enum: TASK_STATUSES }).notNull().default("open"),
    timesCarried: integer("times_carried").notNull().default(0),
    completedAt: integer("completed_at"),
    deletedAt: integer("deleted_at"),
    deletionToken: text("deletion_token"),
    createdAt: integer("created_at").notNull(),
    updatedAt: integer("updated_at").notNull(),
  },
  (t) => [
    index("tasks_today_idx").on(t.workspaceId, t.deletedAt, t.status, t.plannedFor, t.rank),
    index("tasks_updated_idx").on(t.workspaceId, t.updatedAt),
    check(
      "tasks_completed_consistent",
      sql`(${t.status} = 'done') = (${t.completedAt} is not null)`,
    ),
  ],
);

export const steps = sqliteTable(
  "steps",
  {
    id: id(),
    workspaceId: workspaceId(),
    taskId: text("task_id")
      .notNull()
      .references(() => tasks.id, { onDelete: "cascade" }),
    content: text("content").notNull(),
    rank: text("rank").notNull(),
    completedAt: integer("completed_at"),
    createdAt: integer("created_at").notNull(),
    updatedAt: integer("updated_at").notNull(),
  },
  (t) => [
    index("steps_task_idx").on(t.taskId, t.rank),
    check(
      "steps_content_nonempty",
      sql`length(trim(${t.content}, ' ' || char(9) || char(10) || char(13))) > 0`,
    ),
  ],
);

export const sessions = sqliteTable(
  "sessions",
  {
    id: id(),
    workspaceId: workspaceId(),
    taskId: text("task_id")
      .notNull()
      .references(() => tasks.id, { onDelete: "cascade" }),
    plannedFocusMinutes: integer("planned_focus_minutes")
      .notNull()
      .default(DEFAULT_PLANNED_FOCUS_MINUTES),
    state: text("state", { enum: SESSION_STATES }).notNull().default("focus"),
    startedAt: integer("started_at").notNull(),
    endedAt: integer("ended_at"),
    deletedAt: integer("deleted_at"),
    deletionToken: text("deletion_token"),
    createdAt: integer("created_at").notNull(),
    updatedAt: integer("updated_at").notNull(),
  },
  (t) => [
    uniqueIndex("sessions_one_active_idx")
      .on(t.workspaceId)
      .where(sql`${t.endedAt} is null and ${t.deletedAt} is null`),
    index("sessions_task_idx").on(t.taskId),
    index("sessions_started_idx").on(t.workspaceId, t.startedAt),
    check("sessions_ended_consistent", sql`(${t.state} = 'ended') = (${t.endedAt} is not null)`),
    check("sessions_focus_positive", sql`${t.plannedFocusMinutes} > 0`),
  ],
);

export const sessionEvents = sqliteTable(
  "session_events",
  {
    id: id(),
    workspaceId: workspaceId(),
    sessionId: text("session_id")
      .notNull()
      .references(() => sessions.id, { onDelete: "cascade" }),
    type: text("type", { enum: SESSION_EVENT_TYPES }).notNull(),
    at: integer("at").notNull(),
    captureId: text("capture_id").references(() => captures.id, { onDelete: "set null" }),
    createdAt: integer("created_at").notNull(),
  },
  (t) => [
    index("session_events_session_idx").on(t.sessionId, t.at),
    check(
      "session_events_capture_only_on_interrupt",
      sql`${t.captureId} is null or ${t.type} = 'interrupt'`,
    ),
  ],
);

export const activityEvents = sqliteTable(
  "activity_events",
  {
    id: id(),
    workspaceId: workspaceId(),
    type: text("type", { enum: ACTIVITY_TYPES }).notNull(),
    day: text("day").notNull(),
    at: integer("at").notNull(),
    captureId: text("capture_id"),
    taskId: text("task_id"),
    sessionId: text("session_id"),
    stepId: text("step_id"),
    source: text("source"),
    ageMs: integer("age_ms"),
    focusMs: integer("focus_ms"),
    breakMs: integer("break_ms"),
    interruptedMs: integer("interrupted_ms"),
    interruptions: integer("interruptions"),
    timesCarried: integer("times_carried"),
    count: integer("count"),
    tasksPlanned: integer("tasks_planned"),
    tasksCarried: integer("tasks_carried"),
    tasksReturned: integer("tasks_returned"),
  },
  (t) => [
    index("activity_day_idx").on(t.workspaceId, t.day, t.type),
    index("activity_at_idx").on(t.workspaceId, t.at),
  ],
);

export const dailyStats = sqliteTable(
  "daily_stats",
  {
    workspaceId: workspaceId(),
    day: text("day").notNull(),
    capturesCaptured: integer("captures_captured").notNull().default(0),
    capturesProcessed: integer("captures_processed").notNull().default(0),
    tasksCreated: integer("tasks_created").notNull().default(0),
    tasksPlanned: integer("tasks_planned"),
    tasksCompleted: integer("tasks_completed").notNull().default(0),
    tasksDropped: integer("tasks_dropped").notNull().default(0),
    tasksCarried: integer("tasks_carried"),
    tasksReturned: integer("tasks_returned"),
    sessions: integer("sessions").notNull().default(0),
    focusMs: integer("focus_ms").notNull().default(0),
    breakMs: integer("break_ms").notNull().default(0),
    interruptedMs: integer("interrupted_ms").notNull().default(0),
    interruptions: integer("interruptions").notNull().default(0),
    swept: integer("swept", { mode: "boolean" }).notNull().default(false),
    closed: integer("closed", { mode: "boolean" }).notNull().default(false),
    computedAt: integer("computed_at").notNull(),
  },
  (t) => [primaryKey({ columns: [t.workspaceId, t.day] })],
);

export const tombstones = sqliteTable("tombstones", {
  id: id(),
  workspaceId: workspaceId(),
  kind: text("kind", { enum: ["capture", "task", "session"] }).notNull(),
  deletedAt: integer("deleted_at").notNull(),
});

export type WorkspaceRow = typeof workspaces.$inferSelect;
export type CaptureRow = typeof captures.$inferSelect;
export type NewCapture = typeof captures.$inferInsert;
export type TaskRow = typeof tasks.$inferSelect;
export type NewTask = typeof tasks.$inferInsert;
export type StepRow = typeof steps.$inferSelect;
export type NewStep = typeof steps.$inferInsert;
export type SessionRow = typeof sessions.$inferSelect;
export type SessionEventRow = typeof sessionEvents.$inferSelect;
export type ActivityEventRow = typeof activityEvents.$inferSelect;
export type DailyStatsRow = typeof dailyStats.$inferSelect;
