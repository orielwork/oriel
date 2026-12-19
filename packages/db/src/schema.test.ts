import { fileURLToPath } from "node:url";
import { createDatabase, type Database } from "@db/client";
import {
  activityEvents,
  dailyStats,
  items,
  sessionEvents,
  sessions,
  tasks,
  workspaces,
} from "@db/schema";
import { createClient } from "@libsql/client";
import type {
  ActivityEvent,
  DailyStats,
  Item,
  Session,
  SessionEvent,
  Task,
  Workspace,
} from "@oriel/core";
import { eq, type InferSelectModel } from "drizzle-orm";
import { migrate } from "drizzle-orm/libsql/migrator";
import { beforeEach, describe, expect, expectTypeOf, it } from "vitest";

const MIGRATIONS = fileURLToPath(new URL("../drizzle", import.meta.url));

const NOW = Date.parse("2026-12-19T09:00:00Z");
const WORKSPACE = "0193c0de-0000-7000-8000-000000000000";

const written = { createdAt: NOW, updatedAt: NOW };

let db: Database;

async function refusal(write: PromiseLike<unknown>): Promise<string> {
  try {
    await write;
  } catch (error) {
    const messages: string[] = [];
    for (let cause: unknown = error; cause instanceof Error; cause = cause.cause) {
      messages.push(cause.message);
    }
    return messages.join(" / ");
  }
  return "the write was accepted";
}

async function migrated(): Promise<Database> {
  const database = await createDatabase(createClient({ url: ":memory:" }));
  await migrate(database, { migrationsFolder: MIGRATIONS });
  return database;
}

function addItem(id: string) {
  return db.insert(items).values({ id, workspaceId: WORKSPACE, text: id, ...written });
}

function addTask(id: string, itemId: string | null = null) {
  return db
    .insert(tasks)
    .values({ id, workspaceId: WORKSPACE, itemId, title: id, nextAction: id, ...written });
}

function addSession(id: string, taskId: string, ended = false) {
  return db.insert(sessions).values({
    id,
    workspaceId: WORKSPACE,
    taskId,
    state: ended ? "ended" : "focus",
    startedAt: NOW,
    endedAt: ended ? NOW : null,
    ...written,
  });
}

function addInterruption(id: string, sessionId: string, itemId: string) {
  return db.insert(sessionEvents).values({
    id,
    workspaceId: WORKSPACE,
    sessionId,
    type: "interrupt",
    at: NOW,
    itemId,
    createdAt: NOW,
  });
}

beforeEach(async () => {
  db = await migrated();
  await db.insert(workspaces).values({ id: WORKSPACE, name: "Oriel", ...written });
});

describe("the schema", () => {
  it("defaults a workspace to UTC, a 04:00 day start and 14, 30 and 30 days", async () => {
    const [workspace] = await db.select().from(workspaces);

    expect(workspace).toMatchObject({
      timeZone: "UTC",
      dayStartHour: 4,
      archiveAfterDays: 14,
      purgeAfterDays: 30,
      payloadRetentionDays: 30,
    });
  });

  it("refuses a day-start hour outside the day", async () => {
    await expect(refusal(db.update(workspaces).set({ dayStartHour: 24 }))).resolves.toMatch(
      /ws_day_start_range/,
    );
  });

  it("round-trips a captured item, including its raw payload", async () => {
    await db.insert(items).values({
      id: "item-1",
      workspaceId: WORKSPACE,
      text: "Book the dentist https://example.com/dentist",
      source: "share",
      payload: { from: "shortcuts" },
      ...written,
    });

    const [item] = await db.select().from(items);

    expect(item).toMatchObject({
      text: "Book the dentist https://example.com/dentist",
      source: "share",
      payload: { from: "shortcuts" },
      outcome: null,
      processedAt: null,
      deletedAt: null,
    });
  });

  it("refuses an outcome without a processing time", async () => {
    await addItem("item-1");

    await expect(refusal(db.update(items).set({ outcome: "reference" }))).resolves.toMatch(
      /items_processed_consistent/,
    );
  });

  it("opens a task with its next action, no dates and nothing carried", async () => {
    await addTask("task-1");

    const [task] = await db.select().from(tasks);

    expect(task).toMatchObject({
      status: "open",
      itemId: null,
      deadline: null,
      plannedFor: null,
      rank: null,
      timesCarried: 0,
      completedAt: null,
      deletedAt: null,
    });
  });

  it.each(["  ", "\t", "\n", " \r\n\t "])("refuses a blank next action %j", async (blank) => {
    await expect(
      refusal(
        db.insert(tasks).values({
          id: "task-1",
          workspaceId: WORKSPACE,
          title: "Book the dentist",
          nextAction: blank,
          ...written,
        }),
      ),
    ).resolves.toMatch(/tasks_next_action_nonempty/);
  });

  it("starts a session at the default planned focus length", async () => {
    await addTask("task-1");
    await addSession("session-1", "task-1");

    const [session] = await db.select().from(sessions);

    expect(session).toMatchObject({ plannedFocusMinutes: 25, state: "focus", endedAt: null });
  });

  it("allows one unended session per workspace", async () => {
    await addTask("task-1");
    await addTask("task-2");
    await addSession("session-1", "task-1");

    await expect(refusal(addSession("session-2", "task-2"))).resolves.toMatch(
      /UNIQUE constraint failed/,
    );
  });

  it("lets a workspace start a session again once the last one ended or was deleted", async () => {
    await addTask("task-1");
    await addSession("session-1", "task-1", true);
    await addSession("session-2", "task-1");
    await db.update(sessions).set({ deletedAt: NOW }).where(eq(sessions.id, "session-2"));
    await addSession("session-3", "task-1");

    await expect(db.select().from(sessions)).resolves.toHaveLength(3);
  });

  it("links an item only to an interrupt event", async () => {
    await addItem("item-1");
    await addTask("task-1");
    await addSession("session-1", "task-1");

    await expect(
      refusal(
        db.insert(sessionEvents).values({
          id: "event-1",
          workspaceId: WORKSPACE,
          sessionId: "session-1",
          type: "break",
          at: NOW,
          itemId: "item-1",
          createdAt: NOW,
        }),
      ),
    ).resolves.toMatch(/session_events_item_only_on_interrupt/);
  });

  it("leaves the snapshot counts of a day empty until the day is closed", async () => {
    await db
      .insert(dailyStats)
      .values({ workspaceId: WORKSPACE, day: "2026-12-19", computedAt: NOW });

    const [day] = await db.select().from(dailyStats);

    expect(day).toMatchObject({
      itemsCaptured: 0,
      tasksPlanned: null,
      tasksCarried: null,
      tasksReturned: null,
      swept: false,
      closed: false,
    });
  });
});

describe("deleting", () => {
  beforeEach(async () => {
    await addItem("item-1");
    await addTask("task-1", "item-1");
    await addSession("session-1", "task-1");
    await addInterruption("event-1", "session-1", "item-1");
    await db.insert(activityEvents).values({
      id: "activity-1",
      workspaceId: WORKSPACE,
      type: "task_created",
      day: "2026-12-19",
      at: NOW,
      itemId: "item-1",
      taskId: "task-1",
    });
    await db
      .insert(dailyStats)
      .values({ workspaceId: WORKSPACE, day: "2026-12-19", computedAt: NOW });
  });

  it("an item unlinks the tasks and the interruption it started", async () => {
    await db.delete(items).where(eq(items.id, "item-1"));

    await expect(db.select().from(tasks)).resolves.toMatchObject([{ id: "task-1", itemId: null }]);
    await expect(db.select().from(sessionEvents)).resolves.toMatchObject([
      { id: "event-1", itemId: null },
    ]);
  });

  it("a task takes its sessions and their events with it", async () => {
    await db.delete(tasks).where(eq(tasks.id, "task-1"));

    await expect(db.select().from(sessions)).resolves.toHaveLength(0);
    await expect(db.select().from(sessionEvents)).resolves.toHaveLength(0);
  });

  it("content leaves the activity log and the daily stats alone", async () => {
    await db.delete(tasks);
    await db.delete(items);

    await expect(db.select().from(activityEvents)).resolves.toMatchObject([
      { id: "activity-1", itemId: "item-1", taskId: "task-1" },
    ]);
    await expect(db.select().from(dailyStats)).resolves.toHaveLength(1);
  });

  it("the workspace takes everything with it", async () => {
    await db.delete(workspaces);

    for (const table of [items, tasks, sessions, sessionEvents, activityEvents, dailyStats]) {
      await expect(db.select().from(table)).resolves.toHaveLength(0);
    }
  });
});

describe("the schema rows", () => {
  it("are the core types", () => {
    expectTypeOf<InferSelectModel<typeof workspaces>>().toExtend<Workspace>();
    expectTypeOf<InferSelectModel<typeof items>>().toExtend<Item>();
    expectTypeOf<InferSelectModel<typeof tasks>>().toExtend<Task>();
    expectTypeOf<InferSelectModel<typeof sessions>>().toExtend<Session>();
    expectTypeOf<InferSelectModel<typeof sessionEvents>>().toExtend<SessionEvent>();
    expectTypeOf<InferSelectModel<typeof activityEvents>>().toExtend<ActivityEvent>();
    expectTypeOf<InferSelectModel<typeof dailyStats>>().toExtend<DailyStats>();
  });
});
