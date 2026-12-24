import { createDatabase, type Database } from "@db/client";
import {
  activityEvents,
  captures,
  dailyStats,
  sessionEvents,
  sessions,
  steps,
  tasks,
  workspaces,
} from "@db/schema";
import { MIGRATIONS_FOLDER, migrateDatabase } from "@db/setup";
import { createClient } from "@libsql/client";
import type {
  ActivityEvent,
  Capture,
  DailyStats,
  Session,
  SessionEvent,
  Step,
  Task,
  Workspace,
} from "@oriel/core";
import { eq, type InferSelectModel } from "drizzle-orm";
import { beforeEach, describe, expect, expectTypeOf, it } from "vitest";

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
  await migrateDatabase(database, MIGRATIONS_FOLDER);
  return database;
}

function addCapture(id: string) {
  return db.insert(captures).values({ id, workspaceId: WORKSPACE, text: id, ...written });
}

function addTask(id: string) {
  return db.insert(tasks).values({ id, workspaceId: WORKSPACE, title: id, ...written });
}

function addStep(id: string, taskId: string, rank = "a0") {
  return db
    .insert(steps)
    .values({ id, workspaceId: WORKSPACE, taskId, content: id, rank, ...written });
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

function addInterruption(id: string, sessionId: string, captureId: string) {
  return db.insert(sessionEvents).values({
    id,
    workspaceId: WORKSPACE,
    sessionId,
    type: "interrupt",
    at: NOW,
    captureId,
    createdAt: NOW,
  });
}

beforeEach(async () => {
  db = await migrated();
  await db.insert(workspaces).values({ id: WORKSPACE, name: "Oriel", ...written });
});

describe("the schema", () => {
  it("defaults a workspace to UTC, a 04:00 day start, 14 older days and no purge", async () => {
    const [workspace] = await db.select().from(workspaces);

    expect(workspace).toMatchObject({
      timeZone: "UTC",
      dayStartHour: 4,
      olderAfterDays: 14,
      purgeAfterDays: null,
      payloadRetentionDays: 30,
    });
  });

  it("refuses a day-start hour outside the day", async () => {
    await expect(refusal(db.update(workspaces).set({ dayStartHour: 24 }))).resolves.toMatch(
      /ws_day_start_range/,
    );
  });

  it("takes a purge window but refuses one that is not a real number of days", async () => {
    await db.update(workspaces).set({ purgeAfterDays: 30 });

    await expect(db.select().from(workspaces)).resolves.toMatchObject([{ purgeAfterDays: 30 }]);
    await expect(refusal(db.update(workspaces).set({ purgeAfterDays: 0 }))).resolves.toMatch(
      /ws_positive_days/,
    );
  });

  it("round-trips a capture, including its title and raw payload", async () => {
    await db.insert(captures).values({
      id: "capture-1",
      workspaceId: WORKSPACE,
      title: "Dentist",
      text: "Book the dentist https://example.com/dentist",
      source: "share",
      payload: { from: "shortcuts" },
      ...written,
    });

    const [capture] = await db.select().from(captures);

    expect(capture).toMatchObject({
      title: "Dentist",
      text: "Book the dentist https://example.com/dentist",
      source: "share",
      payload: { from: "shortcuts" },
      processedAt: null,
      deletedAt: null,
    });
  });

  it("captures without a title, which the quick composer never asks for", async () => {
    await addCapture("capture-1");

    await expect(db.select().from(captures)).resolves.toMatchObject([{ title: null }]);
  });

  it("opens a task with no description, no dates and nothing carried", async () => {
    await addTask("task-1");

    const [task] = await db.select().from(tasks);

    expect(task).toMatchObject({
      status: "open",
      description: null,
      deadline: null,
      plannedFor: null,
      rank: null,
      timesCarried: 0,
      completedAt: null,
      deletedAt: null,
    });
  });

  it("takes a task that is still being shaped as a draft", async () => {
    await db.insert(tasks).values({
      id: "task-1",
      workspaceId: WORKSPACE,
      title: "Half an idea",
      status: "draft",
      ...written,
    });

    await expect(db.select().from(tasks)).resolves.toMatchObject([{ status: "draft" }]);
  });

  it("orders the steps of a task by rank", async () => {
    await addTask("task-1");
    await addStep("step-2", "task-1", "a1");
    await addStep("step-1", "task-1", "a0");

    await expect(db.select().from(steps).orderBy(steps.rank)).resolves.toMatchObject([
      { id: "step-1" },
      { id: "step-2" },
    ]);
  });

  it.each(["  ", "\t", "\n", " \r\n\t "])("refuses a blank step %j", async (blank) => {
    await addTask("task-1");

    await expect(
      refusal(
        db.insert(steps).values({
          id: "step-1",
          workspaceId: WORKSPACE,
          taskId: "task-1",
          content: blank,
          rank: "a0",
          ...written,
        }),
      ),
    ).resolves.toMatch(/steps_content_nonempty/);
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

  it("links a capture only to an interrupt event", async () => {
    await addCapture("capture-1");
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
          captureId: "capture-1",
          createdAt: NOW,
        }),
      ),
    ).resolves.toMatch(/session_events_capture_only_on_interrupt/);
  });

  it("leaves the snapshot counts of a day empty until the day is closed", async () => {
    await db
      .insert(dailyStats)
      .values({ workspaceId: WORKSPACE, day: "2026-12-19", computedAt: NOW });

    const [day] = await db.select().from(dailyStats);

    expect(day).toMatchObject({
      capturesCaptured: 0,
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
    await addCapture("capture-1");
    await addTask("task-1");
    await addStep("step-1", "task-1");
    await addSession("session-1", "task-1");
    await addInterruption("event-1", "session-1", "capture-1");
    await db.insert(activityEvents).values({
      id: "activity-1",
      workspaceId: WORKSPACE,
      type: "task_created",
      day: "2026-12-19",
      at: NOW,
      captureId: "capture-1",
      taskId: "task-1",
    });
    await db
      .insert(dailyStats)
      .values({ workspaceId: WORKSPACE, day: "2026-12-19", computedAt: NOW });
  });

  it("a capture unlinks the interruption it started and leaves tasks alone", async () => {
    await db.delete(captures).where(eq(captures.id, "capture-1"));

    await expect(db.select().from(tasks)).resolves.toHaveLength(1);
    await expect(db.select().from(sessionEvents)).resolves.toMatchObject([
      { id: "event-1", captureId: null },
    ]);
  });

  it("a task takes its steps, its sessions and their events with it", async () => {
    await db.delete(tasks).where(eq(tasks.id, "task-1"));

    await expect(db.select().from(steps)).resolves.toHaveLength(0);
    await expect(db.select().from(sessions)).resolves.toHaveLength(0);
    await expect(db.select().from(sessionEvents)).resolves.toHaveLength(0);
  });

  it("content leaves the activity log and the daily stats alone", async () => {
    await db.delete(tasks);
    await db.delete(captures);

    await expect(db.select().from(activityEvents)).resolves.toMatchObject([
      { id: "activity-1", captureId: "capture-1", taskId: "task-1" },
    ]);
    await expect(db.select().from(dailyStats)).resolves.toHaveLength(1);
  });

  it("the workspace takes everything with it", async () => {
    await db.delete(workspaces);

    for (const table of [
      captures,
      tasks,
      steps,
      sessions,
      sessionEvents,
      activityEvents,
      dailyStats,
    ]) {
      await expect(db.select().from(table)).resolves.toHaveLength(0);
    }
  });
});

describe("the schema rows", () => {
  it("are the core types", () => {
    expectTypeOf<InferSelectModel<typeof workspaces>>().toExtend<Workspace>();
    expectTypeOf<InferSelectModel<typeof captures>>().toExtend<Capture>();
    expectTypeOf<InferSelectModel<typeof tasks>>().toExtend<Task>();
    expectTypeOf<InferSelectModel<typeof steps>>().toExtend<Step>();
    expectTypeOf<InferSelectModel<typeof sessions>>().toExtend<Session>();
    expectTypeOf<InferSelectModel<typeof sessionEvents>>().toExtend<SessionEvent>();
    expectTypeOf<InferSelectModel<typeof activityEvents>>().toExtend<ActivityEvent>();
    expectTypeOf<InferSelectModel<typeof dailyStats>>().toExtend<DailyStats>();
  });
});
