import {
  DEFAULT_ATTIC_AFTER_DAYS,
  DEFAULT_DAY_START_HOUR,
  DEFAULT_PLANNED_FOCUS_MINUTES,
  DEFAULT_TIME_ZONE,
  ITEM_OUTCOMES,
  ITEM_SOURCES,
  RHYTHM_KINDS,
  SESSION_EVENT_TYPES,
  SESSION_STATES,
  TASK_STATUSES,
} from "@oriel/core";
import { sql } from "drizzle-orm";
import { index, integer, sqliteTable, text, uniqueIndex } from "drizzle-orm/sqlite-core";

// Builders, not shared column objects: a column builder belongs to one table.
const id = () => text("id").primaryKey();

const workspaceId = () =>
  text("workspace_id")
    .notNull()
    .references(() => workspaces.id);

const timestamps = () => ({
  createdAt: integer("created_at").notNull(),
  updatedAt: integer("updated_at").notNull(),
});

// The only table without a workspace_id: its own id is the workspace.
export const workspaces = sqliteTable("workspaces", {
  id: id(),
  name: text("name").notNull(),
  timeZone: text("time_zone").notNull().default(DEFAULT_TIME_ZONE),
  dayStartHour: integer("day_start_hour").notNull().default(DEFAULT_DAY_START_HOUR),
  atticAfterDays: integer("attic_after_days").notNull().default(DEFAULT_ATTIC_AFTER_DAYS),
  ...timestamps(),
});

export const items = sqliteTable(
  "items",
  {
    id: id(),
    workspaceId: workspaceId(),
    text: text("text").notNull(),
    url: text("url"),
    source: text("source", { enum: ITEM_SOURCES }).notNull(),
    payload: text("payload", { mode: "json" }),
    outcome: text("outcome", { enum: ITEM_OUTCOMES }),
    processedAt: integer("processed_at"),
    ...timestamps(),
  },
  (table) => [index("items_inbox_idx").on(table.workspaceId, table.outcome, table.createdAt)],
);

export const tasks = sqliteTable(
  "tasks",
  {
    id: id(),
    workspaceId: workspaceId(),
    itemId: text("item_id").references(() => items.id),
    title: text("title").notNull(),
    nextAction: text("next_action").notNull(),
    trigger: text("trigger"),
    deadline: text("deadline"),
    plannedFor: text("planned_for"),
    rank: text("rank"),
    status: text("status", { enum: TASK_STATUSES }).notNull().default("open"),
    completedAt: integer("completed_at"),
    ...timestamps(),
  },
  (table) => [
    index("tasks_day_idx").on(table.workspaceId, table.status, table.plannedFor, table.rank),
    index("tasks_item_idx").on(table.itemId),
  ],
);

export const sessions = sqliteTable(
  "sessions",
  {
    id: id(),
    workspaceId: workspaceId(),
    taskId: text("task_id")
      .notNull()
      .references(() => tasks.id),
    plannedFocusMinutes: integer("planned_focus_minutes")
      .notNull()
      .default(DEFAULT_PLANNED_FOCUS_MINUTES),
    state: text("state", { enum: SESSION_STATES }).notNull(),
    startedAt: integer("started_at").notNull(),
    endedAt: integer("ended_at"),
    ...timestamps(),
  },
  (table) => [
    index("sessions_task_idx").on(table.taskId),
    // One session at a time, enforced here rather than by a read before the write,
    // so two requests racing cannot both win.
    uniqueIndex("sessions_active_idx").on(table.workspaceId).where(sql`state <> 'ended'`),
  ],
);

export const sessionEvents = sqliteTable(
  "session_events",
  {
    id: id(),
    workspaceId: workspaceId(),
    sessionId: text("session_id")
      .notNull()
      .references(() => sessions.id),
    type: text("type", { enum: SESSION_EVENT_TYPES }).notNull(),
    at: integer("at").notNull(),
    note: text("note"),
    itemId: text("item_id").references(() => items.id),
    ...timestamps(),
  },
  (table) => [index("session_events_session_idx").on(table.sessionId, table.at)],
);

export const rhythmEvents = sqliteTable(
  "rhythm_events",
  {
    id: id(),
    workspaceId: workspaceId(),
    kind: text("kind", { enum: RHYTHM_KINDS }).notNull(),
    day: text("day").notNull(),
    at: integer("at").notNull(),
    stats: text("stats", { mode: "json" }).$type<Record<string, unknown>>().notNull(),
    ...timestamps(),
  },
  (table) => [
    index("rhythm_events_log_idx").on(table.workspaceId, table.kind, table.day),
    // Partial, because only a close is one per day: a second close replaces the first,
    // while sweeps and reviews can be recorded more than once.
    uniqueIndex("rhythm_events_close_idx")
      .on(table.workspaceId, table.day)
      .where(sql`kind = 'close'`),
  ],
);
