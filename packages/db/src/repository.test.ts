import type { Database } from "@db/database";
import { createRepository } from "@db/repository";
import {
  activityEvents,
  captures,
  dailyStats,
  sessions,
  steps,
  tasks,
  workspaces,
} from "@db/schema";
import { emptyDatabase } from "@db/testing";
import { ensureWorkspace } from "@db/workspace";
import {
  type CaptureProcessing,
  DAY_MS,
  dayStartAt,
  type IdGenerator,
  type NewTaskDraft,
  type Repository,
  type TaskDetails,
  type Workspace,
  workspaceDay,
} from "@oriel/core";
import { eq } from "drizzle-orm";
import { beforeEach, describe, expect, it } from "vitest";

const NOW = Date.parse("2026-12-19T09:00:00Z");

const intoTasks = (tasks: NewTaskDraft[] = []): CaptureProcessing => ({ kind: "tasks", tasks });

let db: Database;
let repo: Repository;

beforeEach(async () => {
  db = await emptyDatabase();
  await ensureWorkspace(db, { id: "ws-1", name: "My Workspace", now: NOW });
  let nextId = 1;
  const ids: IdGenerator = { next: () => `repo-${nextId++}` };
  repo = createRepository(db, ids);
});

async function workspace(): Promise<Workspace> {
  const ws = await repo.workspace("ws-1");
  if (ws === null) {
    throw new Error("The test workspace is missing");
  }
  return ws;
}

describe("the workspace", () => {
  it("reads the workspace by id", async () => {
    await expect(repo.workspace("ws-1")).resolves.toMatchObject({
      id: "ws-1",
      name: "My Workspace",
      timeZone: "UTC",
    });
  });

  it("answers null for an id that doesn't exist", async () => {
    await expect(repo.workspace("ws-2")).resolves.toBeNull();
    await expect(repo.updateWorkspace("ws-2", { dayStartHour: 5 }, NOW)).resolves.toBeNull();
  });

  it("changes only the settings it is given, and records when", async () => {
    const updated = await repo.updateWorkspace(
      "ws-1",
      { name: "Home", timeZone: "Africa/Accra", dayStartHour: 5 },
      NOW + 1000,
    );

    expect(updated).toMatchObject({
      name: "Home",
      timeZone: "Africa/Accra",
      dayStartHour: 5,
      olderAfterDays: 14,
      createdAt: NOW,
      updatedAt: NOW + 1000,
    });
    await expect(repo.workspace("ws-1")).resolves.toEqual(updated);
  });
});

describe("captures", () => {
  it("captures once and logs capture_captured in the workspace day", async () => {
    const ws = await workspace();
    const createdAt = NOW - 30 * 60 * 60 * 1000;

    const first = await repo.createCapture(ws, {
      id: "capture-1",
      title: "Hello",
      text: "Hello https://example.com",
      source: "share",
      payload: { shared: true },
      createdAt,
      updatedAt: NOW,
    });
    expect(first.kind).toBe("ok");
    if (first.kind !== "ok") throw new Error("expected ok");
    expect(first.created).toBe(true);
    expect(first.capture).toMatchObject({
      id: "capture-1",
      title: "Hello",
      processedAt: null,
      createdAt,
      updatedAt: NOW,
    });

    const retry = await repo.createCapture(ws, {
      id: "capture-1",
      title: null,
      text: "Different",
      source: "http",
      payload: null,
      createdAt: NOW,
      updatedAt: NOW,
    });
    expect(retry.kind).toBe("ok");
    if (retry.kind !== "ok") throw new Error("expected ok");
    expect(retry.created).toBe(false);
    expect(retry.capture.text).toBe("Hello https://example.com");

    const events = await db.select().from(activityEvents);
    expect(events).toHaveLength(1);
    expect(events[0]).toMatchObject({
      workspaceId: "ws-1",
      type: "capture_captured",
      day: workspaceDay(createdAt, ws),
      at: createdAt,
      captureId: "capture-1",
      source: "share",
    });
  });

  it("processes a capture into tasks with a first step, in one transaction", async () => {
    const ws = await workspace();
    await repo.createCapture(ws, {
      id: "capture-1",
      title: null,
      text: "Project",
      source: "share",
      payload: null,
      createdAt: NOW - 60_000,
      updatedAt: NOW - 60_000,
    });

    const result = await repo.processCapture(
      ws,
      "capture-1",
      intoTasks([
        {
          id: "task-1",
          title: "Do it",
          description: "Context from the capture",
          firstStep: "Start",
          deadline: "2026-12-20",
          alreadyDone: false,
        },
      ]),
      NOW,
    );

    expect(result.kind).toBe("ok");
    if (result.kind !== "ok") {
      throw new Error("Expected the capture to be processed");
    }
    expect(result.capture).toMatchObject({
      processedAt: NOW,
      updatedAt: NOW,
      createdAt: NOW - 60_000,
    });
    expect(result.tasks).toEqual([
      {
        task: expect.objectContaining({
          id: "task-1",
          title: "Do it",
          description: "Context from the capture",
          deadline: "2026-12-20",
          plannedFor: null,
          status: "open",
          timesCarried: 0,
          createdAt: NOW,
          updatedAt: NOW,
        }),
        steps: [expect.objectContaining({ content: "Start", completedAt: null })],
      },
    ]);

    const events = await db.select().from(activityEvents);
    expect(events).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ type: "capture_captured", captureId: "capture-1" }),
        expect.objectContaining({
          type: "capture_processed",
          captureId: "capture-1",
          source: "share",
          ageMs: 60_000,
          count: 1,
          day: workspaceDay(NOW, ws),
          at: NOW,
        }),
        expect.objectContaining({
          type: "task_created",
          captureId: "capture-1",
          taskId: "task-1",
          day: workspaceDay(NOW, ws),
          at: NOW,
        }),
      ]),
    );
    expect(events).toHaveLength(3);
    await expect(repo.processCapture(ws, "capture-1", intoTasks(), NOW)).resolves.toEqual({
      kind: "conflict",
    });
    await expect(repo.getCapture("ws-1", "capture-1", false)).resolves.toMatchObject({
      id: "capture-1",
      processedAt: NOW,
    });
  });

  it("records a job already done as a completed task with both activity events", async () => {
    const ws = await workspace();
    await repo.createCapture(ws, {
      id: "capture-1",
      title: null,
      text: "Reply to the landlord",
      source: "http",
      payload: null,
      createdAt: NOW,
      updatedAt: NOW,
    });

    const result = await repo.processCapture(
      ws,
      "capture-1",
      intoTasks([
        {
          id: "task-1",
          title: "Reply to the landlord",
          description: null,
          firstStep: "Send the reply",
          deadline: null,
          alreadyDone: true,
        },
      ]),
      NOW + 1000,
    );

    expect(result.kind).toBe("ok");
    if (result.kind !== "ok") {
      throw new Error("Expected the capture to be processed");
    }
    expect(result.tasks[0]?.task).toMatchObject({ status: "done", completedAt: NOW + 1000 });
    expect(result.tasks[0]?.steps).toEqual([
      expect.objectContaining({ content: "Send the reply", completedAt: NOW + 1000 }),
    ]);

    const types = (await db.select().from(activityEvents)).map((event) => event.type);
    expect(types).toContain("task_created");
    expect(types).toContain("task_completed");
  });

  it("processes a job already done with no first step, and still refuses an open one", async () => {
    const ws = await workspace();
    await repo.createCapture(ws, {
      id: "capture-1",
      title: null,
      text: "Took the bins out",
      source: "http",
      payload: null,
      createdAt: NOW,
      updatedAt: NOW,
    });
    const stepless = {
      id: "task-1",
      title: "Took the bins out",
      description: null,
      firstStep: null,
      deadline: null,
      alreadyDone: true,
    };

    await expect(
      repo.processCapture(
        ws,
        "capture-1",
        intoTasks([{ ...stepless, alreadyDone: false }]),
        NOW + 1000,
      ),
    ).resolves.toEqual({ kind: "missing-step" });

    const result = await repo.processCapture(ws, "capture-1", intoTasks([stepless]), NOW + 1000);

    expect(result.kind).toBe("ok");
    if (result.kind !== "ok") {
      throw new Error("Expected the capture to be processed");
    }
    expect(result.tasks[0]?.task).toMatchObject({ status: "done", completedAt: NOW + 1000 });
    expect(result.tasks[0]?.steps).toEqual([]);
  });

  it("dismisses a capture by processing it into no tasks at all", async () => {
    const ws = await workspace();
    await repo.createCapture(ws, {
      id: "capture-1",
      title: null,
      text: "Nothing to do",
      source: "http",
      payload: null,
      createdAt: NOW,
      updatedAt: NOW,
    });

    const result = await repo.processCapture(ws, "capture-1", intoTasks(), NOW + 1000);

    expect(result).toMatchObject({ kind: "ok", tasks: [] });
    await expect(db.select().from(tasks)).resolves.toHaveLength(0);
    const processed = await db
      .select()
      .from(activityEvents)
      .where(eq(activityEvents.type, "capture_processed"));
    expect(processed).toEqual([expect.objectContaining({ count: 0, taskId: null })]);
  });

  it("writes the capture's text over a chosen task's description", async () => {
    const ws = await workspace();
    await repo.createCapture(ws, {
      id: "capture-1",
      title: null,
      text: "Also mention the broken tap",
      source: "http",
      payload: null,
      createdAt: NOW,
      updatedAt: NOW,
    });
    const created = await repo.createTask(
      ws,
      taskDraft("task-1", { title: "Reply to the landlord", description: "The old context" }),
      NOW,
    );
    expect(created.kind).toBe("ok");

    const result = await repo.processCapture(
      ws,
      "capture-1",
      { kind: "task-text", taskId: "task-1", description: "Also mention the broken tap" },
      NOW + 1000,
    );

    expect(result).toMatchObject({
      kind: "ok",
      tasks: [],
      replaced: { taskId: "task-1", previousDescription: "The old context" },
    });
    const [task] = await db.select().from(tasks).where(eq(tasks.id, "task-1"));
    expect(task).toMatchObject({
      description: "The old context\n\nAlso mention the broken tap",
      updatedAt: NOW + 1000,
    });
    const processed = await db
      .select()
      .from(activityEvents)
      .where(eq(activityEvents.type, "capture_processed"));
    expect(processed).toEqual([expect.objectContaining({ count: 0, taskId: "task-1" })]);
  });

  it("refuses to add text to a task that is missing or in the trash", async () => {
    const ws = await workspace();
    await repo.createCapture(ws, {
      id: "capture-1",
      title: null,
      text: "Where does this go",
      source: "http",
      payload: null,
      createdAt: NOW,
      updatedAt: NOW,
    });
    await repo.createTask(ws, taskDraft("task-1", { title: "Thrown away" }), NOW);
    await repo.deleteTask(ws, "task-1", NOW + 500);

    await expect(
      repo.processCapture(
        ws,
        "capture-1",
        { kind: "task-text", taskId: "task-missing", description: "Anything" },
        NOW + 1000,
      ),
    ).resolves.toEqual({ kind: "missing-task" });
    await expect(
      repo.processCapture(
        ws,
        "capture-1",
        { kind: "task-text", taskId: "task-1", description: "Anything" },
        NOW + 1000,
      ),
    ).resolves.toEqual({ kind: "missing-task" });

    const [capture] = await db.select().from(captures).where(eq(captures.id, "capture-1"));
    expect(capture?.processedAt).toBeNull();
  });

  it("reopens processed captures and logs what changed", async () => {
    const ws = await workspace();
    await repo.createCapture(ws, {
      id: "capture-2",
      title: null,
      text: "Read this",
      source: "http",
      payload: null,
      createdAt: NOW,
      updatedAt: NOW,
    });
    await repo.processCapture(ws, "capture-2", intoTasks(), NOW + 1000);

    const reopened = await repo.reopenCapture(ws, "capture-2", NOW + 2000);
    expect(reopened).toEqual({
      kind: "ok",
      capture: expect.objectContaining({
        id: "capture-2",
        processedAt: null,
        updatedAt: NOW + 2000,
      }),
      tasks: [],
    });

    const events = await db
      .select()
      .from(activityEvents)
      .where(eq(activityEvents.type, "capture_reopened"));
    expect(events).toEqual([
      expect.objectContaining({
        captureId: "capture-2",
        source: "http",
        day: workspaceDay(NOW + 2000, ws),
        at: NOW + 2000,
      }),
    ]);
    await expect(repo.reopenCapture(ws, "capture-2", NOW + 3000)).resolves.toEqual({
      kind: "conflict",
    });
    await expect(repo.reopenCapture(ws, "missing", NOW)).resolves.toEqual({ kind: "missing" });
  });

  it("rolls back processing when writing the activity event fails", async () => {
    const ws = await workspace();
    await repo.createCapture(ws, {
      id: "capture-rollback",
      title: null,
      text: "Will fail",
      source: "http",
      payload: null,
      createdAt: NOW,
      updatedAt: NOW,
    });

    const eventsBefore = await db.select().from(activityEvents);
    const failingRepo = createRepository(db, {
      next: () => eventsBefore[0]?.id ?? "duplicate-id",
    });

    await expect(
      failingRepo.processCapture(ws, "capture-rollback", intoTasks(), NOW + 1000),
    ).rejects.toThrow();

    const stored = await db.select().from(captures).where(eq(captures.id, "capture-rollback"));
    expect(stored[0]).toMatchObject({ processedAt: null, updatedAt: NOW });
    const events = await db.select().from(activityEvents);
    expect(events.filter((event) => event.captureId === "capture-rollback")).toHaveLength(1);
  });

  it("hides deleted captures unless asked, in reads and lists", async () => {
    const ws = await workspace();
    await repo.createCapture(ws, {
      id: "capture-3",
      title: null,
      text: "Deleted later",
      source: "http",
      payload: null,
      createdAt: NOW,
      updatedAt: NOW,
    });
    await db.update(captures).set({ deletedAt: NOW }).where(eq(captures.id, "capture-3"));

    await expect(repo.getCapture("ws-1", "capture-3", false)).resolves.toBeNull();
    await expect(repo.getCapture("ws-1", "capture-3", true)).resolves.toMatchObject({
      id: "capture-3",
      deletedAt: NOW,
    });
    const query = { view: "inbox" as const, cutoff: NOW - 14 * DAY_MS, limit: 10 };
    await expect(repo.listCaptures("ws-1", { ...query, includeDeleted: false })).resolves.toEqual(
      [],
    );
    await expect(repo.listCaptures("ws-1", { ...query, includeDeleted: true })).resolves.toEqual([
      expect.objectContaining({ id: "capture-3" }),
    ]);
    await expect(
      repo.listCaptures("ws-1", { ...query, view: "deleted", includeDeleted: false }),
    ).resolves.toEqual([expect.objectContaining({ id: "capture-3" })]);
  });

  it("drains the inbox oldest first and reads the pools newest first", async () => {
    const ws = await workspace();
    const cutoff = NOW - 14 * DAY_MS;
    const ages = {
      "recent-1": NOW - 2 * DAY_MS,
      "recent-2": NOW - 1 * DAY_MS,
      "old-1": NOW - 30 * DAY_MS,
      "old-2": NOW - 20 * DAY_MS,
    };
    for (const [id, createdAt] of Object.entries(ages)) {
      await repo.createCapture(ws, {
        id,
        title: null,
        text: id,
        source: "http",
        payload: null,
        createdAt,
        updatedAt: createdAt,
      });
    }
    const query = { cutoff, includeDeleted: false, limit: 10 };

    const inbox = await repo.listCaptures("ws-1", { ...query, view: "inbox" });
    expect(inbox.map((capture) => capture.id)).toEqual(["recent-1", "recent-2"]);

    const older = await repo.listCaptures("ws-1", { ...query, view: "older" });
    expect(older.map((capture) => capture.id)).toEqual(["old-1", "old-2"]);

    await repo.processCapture(ws, "recent-1", intoTasks(), NOW);
    await repo.processCapture(ws, "old-1", intoTasks(), NOW);
    const processed = await repo.listCaptures("ws-1", { ...query, view: "processed" });
    expect(processed.map((capture) => capture.id)).toEqual(["recent-1", "old-1"]);
  });

  it("pages the inbox forwards and the processed pool backwards", async () => {
    const ws = await workspace();
    const cutoff = NOW - 14 * DAY_MS;
    for (const offset of [3, 2, 1]) {
      await repo.createCapture(ws, {
        id: `capture-${offset}`,
        title: null,
        text: `capture-${offset}`,
        source: "http",
        payload: null,
        createdAt: NOW - offset * DAY_MS,
        updatedAt: NOW,
      });
    }
    const query = { cutoff, includeDeleted: false, limit: 2 };

    const first = await repo.listCaptures("ws-1", { ...query, view: "inbox" });
    expect(first.map((capture) => capture.id)).toEqual(["capture-3", "capture-2"]);
    const second = await repo.listCaptures("ws-1", {
      ...query,
      view: "inbox",
      after: { createdAt: NOW - 2 * DAY_MS, id: "capture-2" },
    });
    expect(second.map((capture) => capture.id)).toEqual(["capture-1"]);

    for (const offset of [3, 2, 1]) {
      await repo.processCapture(ws, `capture-${offset}`, intoTasks(), NOW);
    }
    const newest = await repo.listCaptures("ws-1", { ...query, view: "processed" });
    expect(newest.map((capture) => capture.id)).toEqual(["capture-1", "capture-2"]);
    const next = await repo.listCaptures("ws-1", {
      ...query,
      view: "processed",
      after: { createdAt: NOW - 2 * DAY_MS, id: "capture-2" },
    });
    expect(next.map((capture) => capture.id)).toEqual(["capture-3"]);
  });

  it("clears processed captures to the trash under one token, leaving the unprocessed alone", async () => {
    const ws = await workspace();
    for (const id of ["kept", "cleared-1", "cleared-2"]) {
      await repo.createCapture(ws, {
        id,
        title: null,
        text: id,
        source: "http",
        payload: null,
        createdAt: NOW,
        updatedAt: NOW,
      });
    }
    await repo.processCapture(ws, "cleared-1", intoTasks(), NOW + 1000);
    await repo.processCapture(ws, "cleared-2", intoTasks(), NOW + 2000);

    const result = await repo.clearProcessedCaptures(ws, null, NOW + 3000);

    expect(result.cleared).toBe(2);
    expect(result.deletionToken).not.toBeNull();
    const rows = await db.select().from(captures);
    const byId = new Map(rows.map((row) => [row.id, row]));
    expect(byId.get("kept")?.deletedAt).toBeNull();
    expect(byId.get("cleared-1")?.deletedAt).toBe(NOW + 3000);
    expect(byId.get("cleared-2")?.deletionToken).toBe(result.deletionToken);
    await expect(
      repo.restoreCapture(ws, "cleared-1", result.deletionToken ?? "", NOW + 4000),
    ).resolves.toMatchObject({ kind: "ok" });
  });

  it("keeps captures processed on or after the before day out of the clear", async () => {
    const ws = await workspace();
    for (const id of ["old", "recent"]) {
      await repo.createCapture(ws, {
        id,
        title: null,
        text: id,
        source: "http",
        payload: null,
        createdAt: NOW - 5 * DAY_MS,
        updatedAt: NOW - 5 * DAY_MS,
      });
    }
    await repo.processCapture(ws, "old", intoTasks(), NOW - 3 * DAY_MS);
    await repo.processCapture(ws, "recent", intoTasks(), NOW);
    const before = dayStartAt(workspaceDay(NOW, ws), ws);

    const result = await repo.clearProcessedCaptures(ws, before, NOW + 1000);

    expect(result.cleared).toBe(1);
    const rows = await db.select().from(captures);
    const byId = new Map(rows.map((row) => [row.id, row]));
    expect(byId.get("old")?.deletedAt).toBe(NOW + 1000);
    expect(byId.get("recent")?.deletedAt).toBeNull();
  });

  it("reports nothing cleared and no token when Processed is already empty", async () => {
    const ws = await workspace();

    await expect(repo.clearProcessedCaptures(ws, null, NOW)).resolves.toEqual({
      cleared: 0,
      deletionToken: null,
    });
  });
});

function taskDraft(id: string, extra: Partial<Parameters<Repository["createTask"]>[1]> = {}) {
  return {
    id,
    title: `Task ${id}`,
    description: null,
    firstStep: `Start ${id}`,
    trigger: null,
    deadline: null,
    plannedFor: null,
    status: "open" as const,
    ...extra,
  };
}

const listed = (details: TaskDetails[]) => details.map(({ task }) => task.id);

describe("tasks", () => {
  it("creates a task once, appends ranks and logs creation and planning", async () => {
    const ws = await workspace();
    const first = await repo.createTask(ws, taskDraft("task-1", { plannedFor: "2026-12-19" }), NOW);
    expect(first).toMatchObject({
      kind: "ok",
      created: true,
      details: {
        task: {
          id: "task-1",
          title: "Task task-1",
          description: null,
          plannedFor: "2026-12-19",
          rank: expect.any(String),
          status: "open",
          timesCarried: 0,
          completedAt: null,
          createdAt: NOW,
          updatedAt: NOW,
        },
        steps: [expect.objectContaining({ content: "Start task-1", completedAt: null })],
      },
    });
    if (first.kind !== "ok") {
      throw new Error("Expected the task to be created");
    }

    const retry = await repo.createTask(ws, taskDraft("task-1", { title: "Changed" }), NOW + 1000);
    expect(retry).toMatchObject({
      kind: "ok",
      created: false,
      details: { task: { id: "task-1", title: "Task task-1", updatedAt: NOW } },
    });

    const second = await repo.createTask(
      ws,
      taskDraft("task-2", { plannedFor: "2026-12-19" }),
      NOW,
    );
    if (
      second.kind !== "ok" ||
      first.details.task.rank === null ||
      second.details.task.rank === null
    ) {
      throw new Error("Expected ranked tasks");
    }
    expect(first.details.task.rank < second.details.task.rank).toBe(true);

    const events = await db.select().from(activityEvents);
    expect(events.map((event) => event.type)).toEqual([
      "task_created",
      "task_planned",
      "task_created",
      "task_planned",
    ]);
  });

  it("sets a task aside as a draft, which needs no step", async () => {
    const ws = await workspace();

    const draft = await repo.createTask(
      ws,
      taskDraft("half-formed", { firstStep: null, status: "draft" }),
      NOW,
    );

    expect(draft).toMatchObject({
      kind: "ok",
      created: true,
      details: { task: { status: "draft" }, steps: [] },
    });
  });

  it("refuses to plan a draft, which belongs to no day", async () => {
    const ws = await workspace();

    await expect(
      repo.createTask(
        ws,
        taskDraft("planned-draft", {
          firstStep: null,
          status: "draft",
          plannedFor: "2026-12-19",
        }),
        NOW,
      ),
    ).resolves.toEqual({ kind: "planned-draft" });
    await expect(db.select().from(tasks)).resolves.toHaveLength(0);
    await expect(db.select().from(activityEvents)).resolves.toHaveLength(0);
  });

  it("refuses to open a task with no first step, and lets a done one have none", async () => {
    const ws = await workspace();

    await expect(
      repo.createTask(ws, taskDraft("no-step", { firstStep: null }), NOW),
    ).resolves.toEqual({ kind: "missing-step" });

    // Finished work has no plan to make, so the step is redundant where it is hardest to write.
    const done = await repo.createTask(
      ws,
      taskDraft("done-no-step", { firstStep: null, status: "done" }),
      NOW,
    );
    expect(done).toMatchObject({ kind: "ok", details: { task: { status: "done" }, steps: [] } });

    const draft = await repo.createTask(
      ws,
      taskDraft("draft-no-step", { firstStep: null, status: "draft" }),
      NOW,
    );
    expect(draft).toMatchObject({ kind: "ok", details: { steps: [] } });
  });

  it("records a task created already complete with both activity events", async () => {
    const ws = await workspace();

    const done = await repo.createTask(ws, taskDraft("quick", { status: "done" }), NOW);

    expect(done).toMatchObject({
      kind: "ok",
      details: {
        task: { status: "done", completedAt: NOW },
        steps: [expect.objectContaining({ completedAt: NOW })],
      },
    });
    const events = await db.select().from(activityEvents);
    expect(events.map((event) => event.type)).toEqual(["task_created", "task_completed"]);
  });

  it("promotes a draft only once it has a step to start on", async () => {
    const ws = await workspace();
    await repo.createTask(ws, taskDraft("draft", { firstStep: null, status: "draft" }), NOW);

    await expect(repo.changeTaskStatus(ws, "draft", "promote", NOW + 1000)).resolves.toEqual({
      kind: "conflict",
    });

    await db.insert(steps).values({
      id: "step-1",
      workspaceId: "ws-1",
      taskId: "draft",
      content: "Begin",
      rank: "a0",
      createdAt: NOW,
      updatedAt: NOW,
    });

    await expect(repo.changeTaskStatus(ws, "draft", "promote", NOW + 2000)).resolves.toMatchObject({
      kind: "ok",
      details: { task: { status: "open", updatedAt: NOW + 2000 } },
    });
    const events = await db.select().from(activityEvents).where(eq(activityEvents.taskId, "draft"));
    expect(events.map((event) => event.type)).toEqual(["task_created"]);
  });

  it("still plans an open task whose steps are all complete", async () => {
    const ws = await workspace();
    await repo.createTask(ws, taskDraft("task"), NOW);
    await db
      .update(steps)
      .set({ completedAt: NOW + 500 })
      .where(eq(steps.taskId, "task"));

    await expect(
      repo.updateTask(ws, "task", { plannedFor: "2026-12-19" }, NOW + 1000),
    ).resolves.toMatchObject({
      kind: "ok",
      details: { task: { status: "open", plannedFor: "2026-12-19" } },
    });
  });

  it("refuses to reopen a task whose steps are all complete", async () => {
    const ws = await workspace();
    await repo.createTask(ws, taskDraft("task"), NOW);
    await repo.changeTaskStatus(ws, "task", "complete", NOW + 1000);
    await db
      .update(steps)
      .set({ completedAt: NOW + 1000 })
      .where(eq(steps.taskId, "task"));

    await expect(repo.changeTaskStatus(ws, "task", "reopen", NOW + 2000)).resolves.toEqual({
      kind: "conflict",
    });
  });

  it("places tasks before and after others using position intent", async () => {
    const ws = await workspace();
    await repo.createTask(ws, taskDraft("a", { plannedFor: "2026-12-19" }), NOW);
    await repo.createTask(ws, taskDraft("b", { plannedFor: "2026-12-19" }), NOW);
    await repo.createTask(
      ws,
      taskDraft("first", {
        plannedFor: "2026-12-19",
        position: { kind: "before", id: "a" },
      }),
      NOW,
    );
    await repo.createTask(
      ws,
      taskDraft("middle", {
        plannedFor: "2026-12-19",
        position: { kind: "after", id: "a" },
      }),
      NOW,
    );
    await repo.createTask(
      ws,
      taskDraft("last", {
        plannedFor: "2026-12-19",
        position: { kind: "end" },
      }),
      NOW,
    );

    const today = await repo.listTasks("ws-1", {
      view: "planned",
      date: "2026-12-19",
      includeDeleted: false,
      limit: 10,
    });
    expect(listed(today)).toEqual(["first", "a", "middle", "b", "last"]);
  });

  it("refuses positions against missing or ineligible tasks", async () => {
    const ws = await workspace();
    await repo.createTask(ws, taskDraft("other-day", { plannedFor: "2026-12-20" }), NOW);
    const missing = await repo.createTask(
      ws,
      taskDraft("new", {
        plannedFor: "2026-12-19",
        position: { kind: "after", id: "nope" },
      }),
      NOW,
    );
    expect(missing).toEqual({ kind: "missing-reference" });

    const otherDay = await repo.createTask(
      ws,
      taskDraft("new", {
        plannedFor: "2026-12-19",
        position: { kind: "after", id: "other-day" },
      }),
      NOW,
    );
    expect(otherDay).toEqual({ kind: "invalid-position" });

    const unplanned = await repo.createTask(
      ws,
      taskDraft("new", { position: { kind: "end" } }),
      NOW,
    );
    expect(unplanned).toEqual({ kind: "invalid-position" });
  });

  it("lists today, the backlog and done with stable cursors", async () => {
    const ws = await workspace();
    await repo.createTask(ws, taskDraft("today-1", { plannedFor: "2026-12-19" }), NOW);
    await repo.createTask(ws, taskDraft("today-2", { plannedFor: "2026-12-19" }), NOW + 1);
    await repo.createTask(ws, taskDraft("unplanned"), NOW + 2);
    await repo.createTask(ws, taskDraft("future", { plannedFor: "2026-12-21" }), NOW + 3);
    await repo.createTask(ws, taskDraft("past", { plannedFor: "2026-12-18" }), NOW + 4);
    await repo.createTask(ws, taskDraft("done-task"), NOW + 5);
    await repo.createTask(ws, taskDraft("dropped-task"), NOW + 6);
    await repo.changeTaskStatus(ws, "done-task", "complete", NOW + 100);
    await repo.changeTaskStatus(ws, "dropped-task", "drop", NOW + 200);

    const todayQuery = {
      view: "planned" as const,
      date: "2026-12-19",
      includeDeleted: false,
    };
    expect(listed(await repo.listTasks("ws-1", { ...todayQuery, limit: 10 }))).toEqual([
      "today-1",
      "today-2",
    ]);

    const todayPage = await repo.listTasks("ws-1", { ...todayQuery, limit: 1 });
    expect(listed(todayPage)).toEqual(["today-1"]);
    const first = todayPage[0];
    if (first === undefined) {
      throw new Error("Expected a first page task");
    }
    const todayNext = await repo.listTasks("ws-1", {
      ...todayQuery,
      limit: 1,
      after: { kind: "rank", rank: first.task.rank, id: first.task.id },
    });
    expect(listed(todayNext)).toEqual(["today-2"]);

    const backlogQuery = { view: "backlog" as const, date: "2026-12-19", includeDeleted: false };
    const backlog = await repo.listTasks("ws-1", { ...backlogQuery, limit: 10 });
    expect(listed(backlog)).toEqual(["past", "unplanned"]);
    const backlogFirst = backlog[0];
    if (backlogFirst === undefined) {
      throw new Error("Expected a backlog task");
    }
    const backlogNext = await repo.listTasks("ws-1", {
      ...backlogQuery,
      limit: 10,
      after: { kind: "time", at: backlogFirst.task.createdAt, id: backlogFirst.task.id },
    });
    expect(listed(backlogNext)).toEqual(["unplanned"]);

    const doneQuery = { view: "done" as const, date: "2026-12-19", includeDeleted: false };
    const done = await repo.listTasks("ws-1", { ...doneQuery, limit: 10 });
    expect(listed(done)).toEqual(["dropped-task", "done-task"]);
    const doneFirst = done[0];
    if (doneFirst === undefined) {
      throw new Error("Expected a done task");
    }
    const doneNext = await repo.listTasks("ws-1", {
      ...doneQuery,
      limit: 10,
      after: { kind: "time", at: doneFirst.task.updatedAt, id: doneFirst.task.id },
    });
    expect(listed(doneNext)).toEqual(["done-task"]);
  });

  it("keeps drafts and the trash in views of their own", async () => {
    const ws = await workspace();
    await repo.createTask(ws, taskDraft("open-task"), NOW);
    await repo.createTask(ws, taskDraft("draft-1", { firstStep: null, status: "draft" }), NOW + 1);
    await repo.createTask(ws, taskDraft("draft-2", { firstStep: null, status: "draft" }), NOW + 2);
    await repo.createTask(ws, taskDraft("binned"), NOW + 3);
    await db
      .update(tasks)
      .set({ deletedAt: NOW + 4 })
      .where(eq(tasks.id, "binned"));

    const query = { date: "2026-12-19", includeDeleted: false, limit: 10 };
    expect(listed(await repo.listTasks("ws-1", { ...query, view: "drafts" }))).toEqual([
      "draft-2",
      "draft-1",
    ]);
    expect(listed(await repo.listTasks("ws-1", { ...query, view: "deleted" }))).toEqual(["binned"]);
    expect(listed(await repo.listTasks("ws-1", { ...query, view: "backlog" }))).toEqual([
      "open-task",
    ]);
  });

  it("sorts null ranks after ranked tasks and paginates through them", async () => {
    const ws = await workspace();
    await repo.createTask(ws, taskDraft("ranked", { plannedFor: "2026-12-19" }), NOW);
    await repo.createTask(ws, taskDraft("unranked", { plannedFor: "2026-12-19" }), NOW);
    await db.update(tasks).set({ rank: null }).where(eq(tasks.id, "unranked"));

    const query = {
      view: "planned" as const,
      date: "2026-12-19",
      includeDeleted: false,
    };
    const first = await repo.listTasks("ws-1", { ...query, limit: 1 });
    expect(listed(first)).toEqual(["ranked"]);
    const firstTask = first[0];
    if (firstTask === undefined) {
      throw new Error("Expected a ranked task");
    }
    const second = await repo.listTasks("ws-1", {
      ...query,
      limit: 1,
      after: { kind: "rank", rank: firstTask.task.rank, id: firstTask.task.id },
    });
    expect(listed(second)).toEqual(["unranked"]);
    const secondTask = second[0];
    if (secondTask === undefined) {
      throw new Error("Expected an unranked task");
    }
    const third = await repo.listTasks("ws-1", {
      ...query,
      limit: 1,
      after: { kind: "rank", rank: null, id: secondTask.task.id },
    });
    expect(third).toEqual([]);
  });

  it("backfills null-ranked planned tasks before positioning against them", async () => {
    const ws = await workspace();
    await repo.createTask(ws, taskDraft("ranked", { plannedFor: "2026-12-19" }), NOW);
    await repo.createTask(ws, taskDraft("anchor", { plannedFor: "2026-12-19" }), NOW);
    await repo.createTask(ws, taskDraft("other", { plannedFor: "2026-12-19" }), NOW);
    await db.update(tasks).set({ rank: null }).where(eq(tasks.id, "anchor"));

    const before = await repo.createTask(
      ws,
      taskDraft("before", {
        plannedFor: "2026-12-19",
        position: { kind: "before", id: "anchor" },
      }),
      NOW,
    );
    expect(before.kind).toBe("ok");
    const after = await repo.createTask(
      ws,
      taskDraft("after", {
        plannedFor: "2026-12-19",
        position: { kind: "after", id: "anchor" },
      }),
      NOW,
    );
    expect(after.kind).toBe("ok");

    const today = await repo.listTasks("ws-1", {
      view: "planned",
      date: "2026-12-19",
      includeDeleted: false,
      limit: 10,
    });
    expect(listed(today)).toEqual(["ranked", "other", "before", "anchor", "after"]);
    expect(today.every(({ task }) => task.rank !== null)).toBe(true);
  });

  it("prevents rank collisions when reopening completed or dropped tasks", async () => {
    const ws = await workspace();
    await repo.createTask(ws, taskDraft("done", { plannedFor: "2026-12-19" }), NOW);
    await repo.changeTaskStatus(ws, "done", "complete", NOW + 1);
    await repo.createTask(ws, taskDraft("dropped", { plannedFor: "2026-12-19" }), NOW + 2);
    await repo.changeTaskStatus(ws, "dropped", "drop", NOW + 3);

    const reopenedDone = await repo.changeTaskStatus(ws, "done", "reopen", NOW + 4);
    const reopenedDropped = await repo.changeTaskStatus(ws, "dropped", "reopen", NOW + 5);
    expect(reopenedDone.kind).toBe("ok");
    expect(reopenedDropped.kind).toBe("ok");

    const extra = await repo.createTask(
      ws,
      taskDraft("extra", {
        plannedFor: "2026-12-19",
        position: { kind: "before", id: "done" },
      }),
      NOW + 6,
    );
    expect(extra.kind).toBe("ok");

    const rows = await db
      .select({ id: tasks.id, rank: tasks.rank })
      .from(tasks)
      .where(eq(tasks.workspaceId, "ws-1"));
    const ranks = rows.map((row) => row.rank);
    expect(ranks.every((rank) => rank !== null)).toBe(true);
    expect(new Set(ranks).size).toBe(ranks.length);
  });

  it("edits, plans, reorders and unplans a task with activity events", async () => {
    const ws = await workspace();
    await repo.createTask(ws, taskDraft("anchor", { plannedFor: "2026-12-19" }), NOW);
    await repo.createTask(ws, taskDraft("task"), NOW);

    const planned = await repo.updateTask(
      ws,
      "task",
      {
        plannedFor: "2026-12-19",
        trigger: "after coffee",
        title: "Renamed",
        description: "Why this matters",
      },
      NOW + 1000,
    );
    expect(planned).toMatchObject({
      kind: "ok",
      details: {
        task: {
          title: "Renamed",
          description: "Why this matters",
          trigger: "after coffee",
          plannedFor: "2026-12-19",
          rank: expect.any(String),
          updatedAt: NOW + 1000,
        },
      },
    });

    const reordered = await repo.updateTask(
      ws,
      "task",
      { position: { kind: "before", id: "anchor" } },
      NOW + 2000,
    );
    expect(reordered.kind).toBe("ok");
    const today = await repo.listTasks("ws-1", {
      view: "planned",
      date: "2026-12-19",
      includeDeleted: false,
      limit: 10,
    });
    expect(listed(today)).toEqual(["task", "anchor"]);

    const unplanned = await repo.updateTask(ws, "task", { plannedFor: null }, NOW + 3000);
    expect(unplanned).toMatchObject({
      kind: "ok",
      details: {
        task: { plannedFor: null, rank: null, trigger: null, updatedAt: NOW + 3000 },
      },
    });

    const events = await db.select().from(activityEvents);
    expect(events.filter((event) => event.taskId === "task").map((event) => event.type)).toEqual([
      "task_created",
      "task_planned",
      "task_unplanned",
    ]);

    const missingReference = await repo.updateTask(
      ws,
      "task",
      { plannedFor: "2026-12-19", position: { kind: "after", id: "nope" } },
      NOW + 4000,
    );
    expect(missingReference).toEqual({ kind: "missing-reference" });

    const unknown = await repo.updateTask(ws, "nope", { title: "x" }, NOW);
    expect(unknown).toEqual({ kind: "missing" });
  });

  it("completes, drops and reopens tasks with activity events", async () => {
    const ws = await workspace();
    await repo.createTask(ws, taskDraft("task"), NOW);

    const completed = await repo.changeTaskStatus(ws, "task", "complete", NOW + 1000);
    expect(completed).toMatchObject({
      kind: "ok",
      details: { task: { status: "done", completedAt: NOW + 1000, updatedAt: NOW + 1000 } },
    });
    expect(await repo.changeTaskStatus(ws, "task", "complete", NOW + 2000)).toEqual({
      kind: "conflict",
    });
    expect(await repo.updateTask(ws, "task", { plannedFor: "2026-12-19" }, NOW + 2000)).toEqual({
      kind: "conflict",
    });

    const reopened = await repo.changeTaskStatus(ws, "task", "reopen", NOW + 3000);
    expect(reopened).toMatchObject({
      kind: "ok",
      details: { task: { status: "open", completedAt: null, updatedAt: NOW + 3000 } },
    });

    const dropped = await repo.changeTaskStatus(ws, "task", "drop", NOW + 4000);
    expect(dropped).toMatchObject({
      kind: "ok",
      details: { task: { status: "dropped", completedAt: null, updatedAt: NOW + 4000 } },
    });
    expect(await repo.changeTaskStatus(ws, "task", "drop", NOW + 5000)).toEqual({
      kind: "conflict",
    });
    expect(await repo.changeTaskStatus(ws, "nope", "complete", NOW)).toEqual({ kind: "missing" });

    const events = await db.select().from(activityEvents).where(eq(activityEvents.taskId, "task"));
    expect(events.map((event) => event.type)).toEqual([
      "task_created",
      "task_completed",
      "task_reopened",
      "task_dropped",
    ]);
  });

  it("hides deleted tasks unless asked", async () => {
    const ws = await workspace();
    await repo.createTask(ws, taskDraft("task"), NOW);
    await db.update(tasks).set({ deletedAt: NOW }).where(eq(tasks.id, "task"));

    await expect(repo.getTask("ws-1", "task", false)).resolves.toBeNull();
    await expect(repo.getTask("ws-1", "task", true)).resolves.toMatchObject({
      task: { id: "task", deletedAt: NOW },
    });
    const query = { view: "backlog" as const, date: "2026-12-19", limit: 10 };
    await expect(repo.listTasks("ws-1", { ...query, includeDeleted: false })).resolves.toEqual([]);
    expect(listed(await repo.listTasks("ws-1", { ...query, includeDeleted: true }))).toEqual([
      "task",
    ]);
  });
});

const stepContents = async (taskId: string) =>
  (await repo.getTask("ws-1", taskId, false))?.steps.map((step) => step.content) ?? [];

describe("steps", () => {
  it("appends a step to the end and leaves an open task where it is", async () => {
    const ws = await workspace();
    await repo.createTask(ws, taskDraft("task"), NOW);

    const added = await repo.addStep(ws, "task", { id: "step-2", content: "Then" }, NOW + 1000);

    expect(added).toMatchObject({
      kind: "ok",
      step: { content: "Then", completedAt: null, taskId: "task" },
      details: { task: { status: "open", updatedAt: NOW } },
    });
    expect(await stepContents("task")).toEqual(["Start task", "Then"]);
  });

  it("reopens a done task that gains a step, and records the reopening", async () => {
    const ws = await workspace();
    await repo.createTask(ws, taskDraft("task", { status: "done" }), NOW);

    const added = await repo.addStep(ws, "task", { id: "step-2", content: "More" }, NOW + 1000);

    expect(added).toMatchObject({
      kind: "ok",
      details: { task: { status: "open", completedAt: null, updatedAt: NOW + 1000 } },
    });
    const events = await db.select().from(activityEvents).where(eq(activityEvents.taskId, "task"));
    expect(events.map((event) => event.type)).toEqual([
      "task_created",
      "task_completed",
      "task_reopened",
    ]);
  });

  it("reopens a done task when a step is unticked, and leaves a dropped one dropped", async () => {
    const ws = await workspace();
    for (const [id, action] of [
      ["finished", "complete"],
      ["abandoned", "drop"],
    ] as const) {
      await repo.createTask(ws, taskDraft(id), NOW);
      await repo.addStep(ws, id, { id: `${id}-step`, content: "More" }, NOW);
      const added = await repo.getTask("ws-1", id, false);
      expect(added?.steps).toHaveLength(2);
      for (const step of added?.steps ?? []) {
        await repo.setStepCompletion(ws, id, step.id, true, NOW + 500);
      }
      await repo.changeTaskStatus(ws, id, action, NOW + 1000);
      const ended = await repo.getTask("ws-1", id, false);
      expect(ended?.steps.map((step) => [step.id, step.completedAt])).toEqual(
        added?.steps.map((step) => [step.id, NOW + 500]),
      );
    }

    await expect(
      repo.setStepCompletion(ws, "finished", "finished-step", false, NOW + 2000),
    ).resolves.toMatchObject({
      kind: "ok",
      step: { completedAt: null },
      details: { task: { status: "open", completedAt: null, updatedAt: NOW + 2000 } },
    });
    await expect(
      repo.setStepCompletion(ws, "abandoned", "abandoned-step", false, NOW + 2000),
    ).resolves.toMatchObject({
      kind: "ok",
      step: { completedAt: null },
      details: { task: { status: "dropped" } },
    });

    await expect(repo.getTask("ws-1", "finished", false)).resolves.toMatchObject({
      task: { status: "open", completedAt: null },
    });
    const events = await db
      .select()
      .from(activityEvents)
      .where(eq(activityEvents.type, "task_reopened"));
    expect(events.map((event) => event.taskId)).toEqual(["finished"]);
  });

  it("leaves a draft a draft and a dropped task dropped when a step arrives", async () => {
    const ws = await workspace();
    await repo.createTask(ws, taskDraft("draft", { firstStep: null, status: "draft" }), NOW);
    await repo.createTask(ws, taskDraft("dropped"), NOW);
    await repo.changeTaskStatus(ws, "dropped", "drop", NOW + 500);

    await expect(
      repo.addStep(ws, "draft", { id: "step-a", content: "Begin" }, NOW + 1000),
    ).resolves.toMatchObject({ kind: "ok", details: { task: { status: "draft" } } });
    await expect(
      repo.addStep(ws, "dropped", { id: "step-b", content: "Begin" }, NOW + 1000),
    ).resolves.toMatchObject({ kind: "ok", details: { task: { status: "dropped" } } });
  });

  it("places a step before and after another using position intent", async () => {
    const ws = await workspace();
    await repo.createTask(ws, taskDraft("task"), NOW);
    const first = await repo.getTask("ws-1", "task", false);
    const firstId = first?.steps[0]?.id ?? "";

    await repo.addStep(
      ws,
      "task",
      { id: "step-2", content: "Before", position: { kind: "before", id: firstId } },
      NOW + 1000,
    );
    await repo.addStep(
      ws,
      "task",
      { id: "step-3", content: "After", position: { kind: "after", id: firstId } },
      NOW + 2000,
    );

    expect(await stepContents("task")).toEqual(["Before", "Start task", "After"]);
  });

  it("reorders a step and edits its content", async () => {
    const ws = await workspace();
    await repo.createTask(ws, taskDraft("task"), NOW);
    await repo.addStep(ws, "task", { id: "step-2", content: "Second" }, NOW + 1000);
    const firstId = (await repo.getTask("ws-1", "task", false))?.steps[0]?.id ?? "";

    await expect(
      repo.updateStep(
        ws,
        "task",
        "step-2",
        { content: "Second, edited", position: { kind: "before", id: firstId } },
        NOW + 2000,
      ),
    ).resolves.toMatchObject({
      kind: "ok",
      step: { content: "Second, edited", updatedAt: NOW + 2000 },
    });
    expect(await stepContents("task")).toEqual(["Second, edited", "Start task"]);
  });

  it("completing the last step leaves the task open and logs the step", async () => {
    const ws = await workspace();
    await repo.createTask(ws, taskDraft("task", { plannedFor: "2026-12-19" }), NOW);
    const stepId = (await repo.getTask("ws-1", "task", false))?.steps[0]?.id ?? "";

    const completed = await repo.setStepCompletion(ws, "task", stepId, true, NOW + 1000);

    expect(completed).toMatchObject({
      kind: "ok",
      step: { completedAt: NOW + 1000 },
      details: { task: { status: "open", completedAt: null } },
    });
    const events = await db
      .select()
      .from(activityEvents)
      .where(eq(activityEvents.type, "step_completed"));
    expect(events).toMatchObject([{ taskId: "task", stepId, day: "2026-12-19" }]);
  });

  it("uncompletes a step and logs nothing for it", async () => {
    const ws = await workspace();
    await repo.createTask(ws, taskDraft("task"), NOW);
    const stepId = (await repo.getTask("ws-1", "task", false))?.steps[0]?.id ?? "";
    await repo.setStepCompletion(ws, "task", stepId, true, NOW + 1000);

    await expect(
      repo.setStepCompletion(ws, "task", stepId, false, NOW + 2000),
    ).resolves.toMatchObject({ kind: "ok", step: { completedAt: null } });
    const events = await db
      .select()
      .from(activityEvents)
      .where(eq(activityEvents.type, "step_completed"));
    expect(events).toHaveLength(1);
  });

  it("repeats a completion without logging it twice", async () => {
    const ws = await workspace();
    await repo.createTask(ws, taskDraft("task"), NOW);
    const stepId = (await repo.getTask("ws-1", "task", false))?.steps[0]?.id ?? "";
    await repo.setStepCompletion(ws, "task", stepId, true, NOW + 1000);

    await expect(
      repo.setStepCompletion(ws, "task", stepId, true, NOW + 2000),
    ).resolves.toMatchObject({ kind: "ok", step: { completedAt: NOW + 1000 } });
    const events = await db
      .select()
      .from(activityEvents)
      .where(eq(activityEvents.type, "step_completed"));
    expect(events).toHaveLength(1);
  });

  it("removes a step outright", async () => {
    const ws = await workspace();
    await repo.createTask(ws, taskDraft("task"), NOW);
    const stepId = (await repo.getTask("ws-1", "task", false))?.steps[0]?.id ?? "";

    await expect(repo.deleteStep(ws, "task", stepId, NOW + 1000)).resolves.toEqual({ kind: "ok" });
    await expect(repo.deleteStep(ws, "task", stepId, NOW + 2000)).resolves.toEqual({
      kind: "missing",
    });
    expect(await stepContents("task")).toEqual([]);
  });

  it("answers for a task that is missing or deleted, and for a step that is not its own", async () => {
    const ws = await workspace();
    await repo.createTask(ws, taskDraft("task"), NOW);
    await repo.createTask(ws, taskDraft("other"), NOW);
    const otherStep = (await repo.getTask("ws-1", "other", false))?.steps[0]?.id ?? "";
    await repo.createTask(ws, taskDraft("gone"), NOW);
    await repo.deleteTask(ws, "gone", NOW + 500);

    await expect(
      repo.addStep(ws, "nope", { id: "step-x", content: "Step" }, NOW + 1000),
    ).resolves.toEqual({ kind: "missing-task" });
    await expect(
      repo.addStep(ws, "gone", { id: "step-x", content: "Step" }, NOW + 1000),
    ).resolves.toEqual({ kind: "missing-task" });
    await expect(
      repo.updateStep(ws, "task", otherStep, { content: "Step" }, NOW + 1000),
    ).resolves.toEqual({ kind: "missing" });
    await expect(repo.deleteStep(ws, "task", otherStep, NOW + 1000)).resolves.toEqual({
      kind: "missing",
    });
  });

  it("separates a position target that does not exist from one it cannot use", async () => {
    const ws = await workspace();
    await repo.createTask(ws, taskDraft("task"), NOW);
    await repo.createTask(ws, taskDraft("other"), NOW);
    const otherStep = (await repo.getTask("ws-1", "other", false))?.steps[0]?.id ?? "";
    const ownStep = (await repo.getTask("ws-1", "task", false))?.steps[0]?.id ?? "";

    await expect(
      repo.addStep(
        ws,
        "task",
        { id: "step-x", content: "Step", position: { kind: "before", id: "nope" } },
        NOW + 1000,
      ),
    ).resolves.toEqual({ kind: "missing-reference" });
    await expect(
      repo.addStep(
        ws,
        "task",
        { id: "step-y", content: "Step", position: { kind: "after", id: otherStep } },
        NOW + 1000,
      ),
    ).resolves.toEqual({ kind: "invalid-position" });
    await expect(
      repo.updateStep(ws, "task", ownStep, { position: { kind: "before", id: ownStep } }, NOW),
    ).resolves.toEqual({ kind: "invalid-position" });
  });

  it("removes a task's steps with the task", async () => {
    const ws = await workspace();
    await repo.createTask(ws, taskDraft("task"), NOW);
    await repo.addStep(ws, "task", { id: "step-2", content: "Then" }, NOW + 1000);

    await db.delete(tasks).where(eq(tasks.id, "task"));

    await expect(db.select().from(steps)).resolves.toHaveLength(0);
  });
});

const MINUTE = 60_000;

describe("sessions", () => {
  it("starts a session once, logs it and refuses another active session", async () => {
    const ws = await workspace();
    await repo.createTask(ws, taskDraft("task-1"), NOW);

    const created = await repo.createSession(
      ws,
      { id: "session-1", taskId: "task-1", plannedFocusMinutes: 25, at: NOW },
      NOW,
    );
    expect(created).toMatchObject({
      kind: "ok",
      created: true,
      details: {
        session: {
          id: "session-1",
          taskId: "task-1",
          plannedFocusMinutes: 25,
          state: "focus",
          startedAt: NOW,
          endedAt: null,
          deletedAt: null,
          createdAt: NOW,
          updatedAt: NOW,
        },
        events: [{ type: "start", at: NOW, captureId: null, createdAt: NOW }],
      },
    });

    const retry = await repo.createSession(
      ws,
      { id: "session-1", taskId: "task-1", plannedFocusMinutes: 10, at: NOW + 1000 },
      NOW + 1000,
    );
    expect(retry).toMatchObject({
      kind: "ok",
      created: false,
      details: { session: { id: "session-1", plannedFocusMinutes: 25, startedAt: NOW } },
    });

    await expect(
      repo.createSession(
        ws,
        { id: "session-2", taskId: "task-1", plannedFocusMinutes: 25, at: NOW },
        NOW,
      ),
    ).resolves.toEqual({ kind: "active" });

    await expect(repo.getActiveSession("ws-1")).resolves.toMatchObject({
      session: { id: "session-1", state: "focus" },
    });
    await expect(repo.getSession("ws-1", "session-1", false)).resolves.toMatchObject({
      session: { id: "session-1" },
    });
    await expect(repo.getSession("ws-1", "nope", false)).resolves.toBeNull();

    const events = await db.select().from(activityEvents);
    expect(events.filter((event) => event.type === "session_started")).toEqual([
      expect.objectContaining({
        workspaceId: "ws-1",
        type: "session_started",
        day: workspaceDay(NOW, ws),
        at: NOW,
        taskId: "task-1",
        sessionId: "session-1",
      }),
    ]);
  });

  it("refuses a session for a missing or non-open task", async () => {
    const ws = await workspace();
    await repo.createTask(ws, taskDraft("done"), NOW);
    await repo.changeTaskStatus(ws, "done", "complete", NOW + 1);

    await expect(
      repo.createSession(
        ws,
        { id: "session-1", taskId: "missing", plannedFocusMinutes: 25, at: NOW },
        NOW,
      ),
    ).resolves.toEqual({ kind: "missing-task" });
    await expect(
      repo.createSession(
        ws,
        { id: "session-1", taskId: "done", plannedFocusMinutes: 25, at: NOW },
        NOW,
      ),
    ).resolves.toEqual({ kind: "task-not-open" });
  });

  it("records interruptions, breaks, resumes and an end with durations", async () => {
    const ws = await workspace();
    await repo.createTask(ws, taskDraft("task-1"), NOW);
    await repo.createSession(
      ws,
      { id: "session-1", taskId: "task-1", plannedFocusMinutes: 25, at: NOW },
      NOW,
    );

    const interrupted = await repo.applySessionEvent(
      ws,
      "session-1",
      { type: "interrupt", note: "Call the bank", noteTitle: null, at: NOW + 10 * MINUTE },
      NOW + 10 * MINUTE,
    );
    expect(interrupted).toMatchObject({
      kind: "ok",
      details: {
        session: { state: "interrupted", updatedAt: NOW + 10 * MINUTE },
        events: [
          { type: "start", at: NOW },
          { type: "interrupt", at: NOW + 10 * MINUTE, captureId: expect.any(String) },
        ],
      },
    });
    if (interrupted.kind !== "ok") {
      throw new Error("Expected the session to be interrupted");
    }
    const note = interrupted.details.events[1]?.captureId;
    const [capture] = await db
      .select()
      .from(captures)
      .where(eq(captures.id, note ?? ""));
    expect(capture).toMatchObject({
      text: "Call the bank",
      source: "interruption",
      processedAt: null,
      payload: null,
      createdAt: NOW + 10 * MINUTE,
      updatedAt: NOW + 10 * MINUTE,
    });

    await repo.applySessionEvent(
      ws,
      "session-1",
      { type: "resume", at: NOW + 12 * MINUTE },
      NOW + 12 * MINUTE,
    );
    await repo.applySessionEvent(
      ws,
      "session-1",
      { type: "break", at: NOW + 30 * MINUTE },
      NOW + 30 * MINUTE,
    );
    await repo.applySessionEvent(
      ws,
      "session-1",
      { type: "resume", at: NOW + 35 * MINUTE },
      NOW + 35 * MINUTE,
    );
    const ended = await repo.applySessionEvent(
      ws,
      "session-1",
      { type: "end", completeTask: false, at: NOW + 50 * MINUTE },
      NOW + 50 * MINUTE,
    );
    expect(ended).toMatchObject({
      kind: "ok",
      details: {
        session: {
          state: "ended",
          endedAt: NOW + 50 * MINUTE,
          updatedAt: NOW + 50 * MINUTE,
        },
        events: [
          { type: "start", at: NOW },
          { type: "interrupt", at: NOW + 10 * MINUTE, captureId: note },
          { type: "resume", at: NOW + 12 * MINUTE },
          { type: "break", at: NOW + 30 * MINUTE },
          { type: "resume", at: NOW + 35 * MINUTE },
          { type: "end", at: NOW + 50 * MINUTE },
        ],
      },
    });

    await expect(repo.getActiveSession("ws-1")).resolves.toBeNull();
    await expect(repo.getTask("ws-1", "task-1", false)).resolves.toMatchObject({
      task: { status: "open" },
    });

    const events = await db.select().from(activityEvents);
    expect(events.filter((event) => event.type === "capture_captured")).toEqual([
      expect.objectContaining({
        captureId: note,
        source: "interruption",
        at: NOW + 10 * MINUTE,
        day: workspaceDay(NOW + 10 * MINUTE, ws),
      }),
    ]);
    expect(
      events.filter((event) => event.sessionId === "session-1").map((event) => event.type),
    ).toEqual([
      "session_started",
      "session_interrupted",
      "session_resumed",
      "session_break",
      "session_resumed",
      "session_ended",
    ]);
    expect(events.find((event) => event.type === "session_ended")).toMatchObject({
      workspaceId: "ws-1",
      type: "session_ended",
      day: workspaceDay(NOW + 50 * MINUTE, ws),
      at: NOW + 50 * MINUTE,
      taskId: "task-1",
      sessionId: "session-1",
      focusMs: 43 * MINUTE,
      interruptedMs: 2 * MINUTE,
      breakMs: 5 * MINUTE,
      interruptions: 1,
    });
  });

  it("keeps append order for events with the same time", async () => {
    const ws = await workspace();
    await repo.createTask(ws, taskDraft("task-1"), NOW);
    await repo.createSession(
      ws,
      { id: "session-1", taskId: "task-1", plannedFocusMinutes: 25, at: NOW },
      NOW,
    );

    await repo.applySessionEvent(
      ws,
      "session-1",
      { type: "interrupt", note: null, noteTitle: null, at: NOW },
      NOW + 1000,
    );
    const resumed = await repo.applySessionEvent(ws, "session-1", { type: "resume", at: NOW }, NOW);
    expect(resumed).toMatchObject({
      kind: "ok",
      details: {
        session: { state: "focus" },
        events: [
          { type: "start", at: NOW },
          { type: "interrupt", at: NOW },
          { type: "resume", at: NOW },
        ],
      },
    });
  });

  it("keeps a task-driven session end after the previous event", async () => {
    const ws = await workspace();
    await repo.createTask(ws, taskDraft("task-1"), NOW);
    await repo.createSession(
      ws,
      { id: "session-1", taskId: "task-1", plannedFocusMinutes: 25, at: NOW },
      NOW,
    );
    await repo.applySessionEvent(
      ws,
      "session-1",
      { type: "break", at: NOW + 5 * MINUTE },
      NOW + 5 * MINUTE,
    );

    const completed = await repo.changeTaskStatus(ws, "task-1", "complete", NOW + MINUTE);
    expect(completed).toMatchObject({
      kind: "ok",
      details: {
        task: { status: "done", completedAt: NOW + 5 * MINUTE, updatedAt: NOW + 5 * MINUTE },
      },
    });
    await expect(repo.getSession("ws-1", "session-1", false)).resolves.toMatchObject({
      session: { state: "ended", endedAt: NOW + 5 * MINUTE },
      events: [
        { type: "start", at: NOW },
        { type: "break", at: NOW + 5 * MINUTE },
        { type: "end", at: NOW + 5 * MINUTE },
      ],
    });

    const events = await db.select().from(activityEvents);
    expect(events.find((event) => event.type === "session_ended")).toMatchObject({
      at: NOW + 5 * MINUTE,
      focusMs: 5 * MINUTE,
      breakMs: 0,
    });
    expect(events.find((event) => event.type === "task_completed")).toMatchObject({
      at: NOW + 5 * MINUTE,
      day: workspaceDay(NOW + 5 * MINUTE, ws),
    });
  });

  it("refuses a session id already used by another workspace", async () => {
    const ws = await workspace();
    await db.insert(workspaces).values({
      id: "ws-2",
      name: "Other",
      createdAt: NOW,
      updatedAt: NOW,
    });
    const other = await repo.workspace("ws-2");
    if (other === null) {
      throw new Error("The second workspace is missing");
    }
    await repo.createTask(ws, taskDraft("task-1"), NOW);
    await repo.createSession(
      ws,
      { id: "session-1", taskId: "task-1", plannedFocusMinutes: 25, at: NOW },
      NOW,
    );
    await repo.createTask(other, taskDraft("task-2"), NOW);

    await expect(
      repo.createSession(
        other,
        { id: "session-1", taskId: "task-2", plannedFocusMinutes: 25, at: NOW },
        NOW,
      ),
    ).resolves.toEqual({ kind: "id-taken" });
  });

  it("rejects earlier event times, invalid transitions and missing sessions", async () => {
    const ws = await workspace();
    await repo.createTask(ws, taskDraft("task-1"), NOW);
    await repo.createSession(
      ws,
      { id: "session-1", taskId: "task-1", plannedFocusMinutes: 25, at: NOW },
      NOW,
    );

    await expect(
      repo.applySessionEvent(ws, "missing", { type: "break", at: NOW }, NOW),
    ).resolves.toEqual({ kind: "missing" });
    await expect(
      repo.applySessionEvent(ws, "session-1", { type: "break", at: NOW - 1 }, NOW),
    ).resolves.toEqual({ kind: "earlier-event" });

    await expect(
      repo.applySessionEvent(ws, "session-1", { type: "break", at: NOW }, NOW),
    ).resolves.toMatchObject({ kind: "ok", details: { session: { state: "break" } } });
    await expect(
      repo.applySessionEvent(ws, "session-1", { type: "break", at: NOW }, NOW),
    ).resolves.toEqual({ kind: "conflict" });
    await expect(
      repo.applySessionEvent(
        ws,
        "session-1",
        { type: "interrupt", note: null, noteTitle: null, at: NOW },
        NOW,
      ),
    ).resolves.toEqual({ kind: "conflict" });
    await expect(
      repo.applySessionEvent(ws, "session-1", { type: "end", completeTask: false, at: NOW }, NOW),
    ).resolves.toMatchObject({ kind: "ok", details: { session: { state: "ended" } } });
    await expect(
      repo.applySessionEvent(ws, "session-1", { type: "end", completeTask: false, at: NOW }, NOW),
    ).resolves.toEqual({ kind: "conflict" });
  });

  it("ends the active session before completing or dropping its task", async () => {
    const ws = await workspace();
    await repo.createTask(ws, taskDraft("task-1"), NOW);
    await repo.createTask(ws, taskDraft("task-2"), NOW);
    await repo.createSession(
      ws,
      { id: "session-1", taskId: "task-1", plannedFocusMinutes: 25, at: NOW },
      NOW,
    );

    const completed = await repo.changeTaskStatus(ws, "task-1", "complete", NOW + 5 * MINUTE);
    expect(completed).toMatchObject({ kind: "ok", details: { task: { status: "done" } } });
    await expect(repo.getSession("ws-1", "session-1", false)).resolves.toMatchObject({
      session: { state: "ended", endedAt: NOW + 5 * MINUTE },
      events: [
        { type: "start", at: NOW },
        { type: "end", at: NOW + 5 * MINUTE },
      ],
    });

    await repo.createSession(
      ws,
      { id: "session-2", taskId: "task-2", plannedFocusMinutes: 25, at: NOW + 10 * MINUTE },
      NOW + 10 * MINUTE,
    );
    const dropped = await repo.changeTaskStatus(ws, "task-2", "drop", NOW + 12 * MINUTE);
    expect(dropped).toMatchObject({ kind: "ok", details: { task: { status: "dropped" } } });
    await expect(repo.getSession("ws-1", "session-2", false)).resolves.toMatchObject({
      session: { state: "ended", endedAt: NOW + 12 * MINUTE },
    });

    const events = await db.select().from(activityEvents).orderBy(activityEvents.at);
    expect(events.map((event) => event.type)).toEqual([
      "task_created",
      "task_created",
      "session_started",
      "session_ended",
      "task_completed",
      "session_started",
      "session_ended",
      "task_dropped",
    ]);
    expect(events[3]).toMatchObject({
      type: "session_ended",
      sessionId: "session-1",
      focusMs: 5 * MINUTE,
    });
  });

  it("completes the task when an end event asks for it", async () => {
    const ws = await workspace();
    await repo.createTask(ws, taskDraft("task-1"), NOW);
    await repo.createSession(
      ws,
      { id: "session-1", taskId: "task-1", plannedFocusMinutes: 25, at: NOW },
      NOW,
    );

    const ended = await repo.applySessionEvent(
      ws,
      "session-1",
      { type: "end", completeTask: true, at: NOW + 20 * MINUTE },
      NOW + 20 * MINUTE,
    );
    expect(ended).toMatchObject({
      kind: "ok",
      details: { session: { state: "ended", endedAt: NOW + 20 * MINUTE } },
    });
    await expect(repo.getTask("ws-1", "task-1", false)).resolves.toMatchObject({
      task: {
        status: "done",
        completedAt: NOW + 20 * MINUTE,
        updatedAt: NOW + 20 * MINUTE,
      },
    });

    const events = await db.select().from(activityEvents).orderBy(activityEvents.at);
    expect(events.map((event) => event.type)).toEqual([
      "task_created",
      "session_started",
      "session_ended",
      "task_completed",
    ]);
    expect(events[2]).toMatchObject({
      sessionId: "session-1",
      focusMs: 20 * MINUTE,
    });
    expect(events[3]).toMatchObject({
      taskId: "task-1",
      day: workspaceDay(NOW + 20 * MINUTE, ws),
    });

    await expect(
      repo.applySessionEvent(
        ws,
        "session-1",
        { type: "end", completeTask: true, at: NOW + 21 * MINUTE },
        NOW + 21 * MINUTE,
      ),
    ).resolves.toEqual({ kind: "conflict" });
    await expect(db.select().from(sessions)).resolves.toHaveLength(1);
  });
});

describe("the daily close and stats", () => {
  it("carries named tasks, returns the rest and snapshots every task assigned to the day", async () => {
    const ws = await workspace();
    await repo.createTask(
      ws,
      taskDraft("carried", { plannedFor: "2026-12-19", trigger: "after coffee" }),
      NOW,
    );
    await repo.createTask(ws, taskDraft("returned", { plannedFor: "2026-12-19" }), NOW);
    await repo.createTask(ws, taskDraft("done", { plannedFor: "2026-12-19" }), NOW);
    await repo.changeTaskStatus(ws, "done", "complete", NOW + 1);

    const result = await repo.closeDay(ws, [{ id: "carried", plannedFor: "2026-12-20" }], NOW + 2);

    expect(result).toEqual({
      kind: "ok",
      summary: {
        day: "2026-12-19",
        tasksPlanned: 3,
        tasksCarried: 1,
        tasksReturned: 1,
      },
    });
    await expect(repo.getTask("ws-1", "carried", false)).resolves.toMatchObject({
      task: {
        plannedFor: "2026-12-20",
        rank: expect.any(String),
        trigger: "after coffee",
        timesCarried: 1,
        updatedAt: NOW + 2,
      },
    });
    await expect(repo.getTask("ws-1", "returned", false)).resolves.toMatchObject({
      task: {
        plannedFor: null,
        rank: null,
        trigger: null,
        timesCarried: 0,
        updatedAt: NOW + 2,
      },
    });

    const events = await db.select().from(activityEvents).orderBy(activityEvents.at);
    expect(events.map((event) => event.type)).toEqual([
      "task_created",
      "task_planned",
      "task_created",
      "task_planned",
      "task_created",
      "task_planned",
      "task_completed",
      "task_carried",
      "task_returned",
      "close",
    ]);
    expect(events.find((event) => event.type === "task_carried")).toMatchObject({
      taskId: "carried",
      timesCarried: 1,
    });
    expect(events.find((event) => event.type === "close")).toMatchObject({
      day: "2026-12-19",
      at: NOW + 2,
      tasksPlanned: 3,
      tasksCarried: 1,
      tasksReturned: 1,
    });
  });

  it("replaces the snapshot with the latest close, ordered by at then append order", async () => {
    const ws = await workspace();
    await repo.createTask(ws, taskDraft("first", { plannedFor: "2026-12-19" }), NOW);
    await repo.createTask(ws, taskDraft("second", { plannedFor: "2026-12-19" }), NOW);
    await repo.closeDay(ws, [{ id: "first", plannedFor: "2026-12-20" }], NOW + 1);

    await repo.createTask(ws, taskDraft("third", { plannedFor: "2026-12-19" }), NOW + 2);
    await repo.closeDay(ws, [{ id: "third", plannedFor: "2026-12-20" }], NOW + 1);

    const [stats] = await repo.dailyStats("ws-1", "2026-12-19", "2026-12-19", NOW + 3);

    expect(stats).toMatchObject({
      day: "2026-12-19",
      tasksPlanned: 1,
      tasksCarried: 1,
      tasksReturned: 0,
      closed: true,
      computedAt: NOW + 3,
    });
  });

  it("marks a day swept once a capture was processed, and not before", async () => {
    const ws = await workspace();
    await repo.createCapture(ws, {
      id: "capture-1",
      title: null,
      text: "Nothing has happened to this yet",
      source: "http",
      payload: null,
      createdAt: NOW,
      updatedAt: NOW,
    });

    const [quiet] = await repo.dailyStats("ws-1", "2026-12-19", "2026-12-19", NOW + 1);
    expect(quiet).toMatchObject({ capturesProcessed: 0, swept: false });

    await repo.processCapture(ws, "capture-1", intoTasks(), NOW + 2);

    const [swept] = await repo.dailyStats("ws-1", "2026-12-19", "2026-12-19", NOW + 3);
    expect(swept).toMatchObject({ capturesProcessed: 1, swept: true });
  });

  it("leaves a day with no inbox to process unswept", async () => {
    const ws = await workspace();
    await repo.createTask(ws, taskDraft("task-1", { plannedFor: "2026-12-19" }), NOW);
    await repo.closeDay(ws, [], NOW + 1);

    const [stats] = await repo.dailyStats("ws-1", "2026-12-19", "2026-12-19", NOW + 2);

    expect(stats).toMatchObject({ closed: true, swept: false });
  });

  it("writes only the days whose reading changed", async () => {
    const computed = async () =>
      (await db.select().from(dailyStats)).map((row) => [row.day, row.computedAt]).sort();
    await repo.dailyStats("ws-1", "2026-12-18", "2026-12-19", NOW + 1);

    await repo.createCapture(await workspace(), {
      id: "capture-1",
      title: null,
      text: "one",
      source: "http",
      payload: null,
      createdAt: NOW,
      updatedAt: NOW,
    });
    const read = await repo.dailyStats("ws-1", "2026-12-18", "2026-12-19", NOW + 2);

    expect(read.map((row) => row.computedAt)).toEqual([NOW + 2, NOW + 2]);
    await expect(computed()).resolves.toEqual([
      ["2026-12-18", NOW + 1],
      ["2026-12-19", NOW + 2],
    ]);
  });

  it("rebuilds every daily metric from activity events and upserts the row", async () => {
    const ws = await workspace();
    await repo.createCapture(ws, {
      id: "capture-1",
      title: null,
      text: "Plan the day",
      source: "http",
      payload: null,
      createdAt: NOW,
      updatedAt: NOW,
    });
    await repo.processCapture(
      ws,
      "capture-1",
      intoTasks([
        {
          id: "task-1",
          title: "Plan",
          description: null,
          firstStep: "Open the calendar",
          deadline: null,
          alreadyDone: false,
        },
      ]),
      NOW + 1000,
    );
    await repo.updateTask(ws, "task-1", { plannedFor: "2026-12-19" }, NOW + 1100);
    await repo.createSession(
      ws,
      { id: "session-1", taskId: "task-1", plannedFocusMinutes: 25, at: NOW + 1500 },
      NOW + 1500,
    );
    await repo.applySessionEvent(
      ws,
      "session-1",
      { type: "interrupt", note: null, noteTitle: null, at: NOW + 1600 },
      NOW + 1600,
    );
    await repo.applySessionEvent(ws, "session-1", { type: "resume", at: NOW + 1700 }, NOW + 1700);
    await repo.applySessionEvent(
      ws,
      "session-1",
      { type: "end", completeTask: false, at: NOW + 1800 },
      NOW + 1800,
    );
    await repo.closeDay(ws, [], NOW + 1900);

    const stats = await repo.dailyStats("ws-1", "2026-12-19", "2026-12-19", NOW + 2000);

    expect(stats).toEqual([
      {
        workspaceId: "ws-1",
        day: "2026-12-19",
        capturesCaptured: 1,
        capturesProcessed: 1,
        tasksCreated: 1,
        tasksPlanned: 1,
        tasksCompleted: 0,
        tasksDropped: 0,
        tasksCarried: 0,
        tasksReturned: 1,
        sessions: 1,
        focusMs: 200,
        breakMs: 0,
        interruptedMs: 100,
        interruptions: 1,
        swept: true,
        closed: true,
        computedAt: NOW + 2000,
      },
    ]);
    await expect(db.select().from(dailyStats)).resolves.toEqual(stats);

    await repo.createTask(ws, taskDraft("task-2"), NOW + 2100);
    await repo.changeTaskStatus(ws, "task-2", "complete", NOW + 2200);
    const rebuilt = await repo.dailyStats("ws-1", "2026-12-19", "2026-12-19", NOW + 3000);

    expect(rebuilt[0]).toMatchObject({ tasksCompleted: 1, computedAt: NOW + 3000 });
    await expect(db.select().from(dailyStats)).resolves.toEqual(rebuilt);
  });

  it("erases the activity log and stats but leaves content alone", async () => {
    const ws = await workspace();
    await repo.createTask(ws, taskDraft("task-1"), NOW);
    await repo.closeDay(ws, [], NOW + 2);
    await repo.dailyStats("ws-1", "2026-12-19", "2026-12-19", NOW + 3);

    await repo.eraseActivity("ws-1");

    await expect(db.select().from(activityEvents)).resolves.toEqual([]);
    await expect(db.select().from(dailyStats)).resolves.toEqual([]);
    await expect(db.select().from(tasks)).resolves.toHaveLength(1);
  });
});

describe("deleting, restoring and clean-up", () => {
  it("deletes and restores a capture with its deletion token", async () => {
    const ws = await workspace();
    await repo.createCapture(ws, {
      id: "capture-1",
      title: null,
      text: "Restore me",
      source: "http",
      payload: null,
      createdAt: NOW,
      updatedAt: NOW,
    });

    await expect(repo.deleteCapture(ws, "capture-1", NOW + 1)).resolves.toEqual({ kind: "ok" });
    await expect(repo.deleteCapture(ws, "capture-1", NOW + 2)).resolves.toEqual({
      kind: "missing",
    });
    await expect(repo.getCapture("ws-1", "capture-1", false)).resolves.toBeNull();
    const tombstone = await repo.getCapture("ws-1", "capture-1", true);
    expect(tombstone).toMatchObject({
      deletedAt: NOW + 1,
      deletionToken: expect.any(String),
    });
    const token = tombstone?.deletionToken;
    if (!token) {
      throw new Error("Expected a deletion token");
    }

    await expect(repo.restoreCapture(ws, "capture-1", "wrong", NOW + 3)).resolves.toEqual({
      kind: "token-mismatch",
    });
    await expect(repo.restoreCapture(ws, "capture-1", token, NOW + 4)).resolves.toMatchObject({
      kind: "ok",
      record: { id: "capture-1", deletedAt: null, deletionToken: null, updatedAt: NOW + 4 },
    });
    await expect(repo.restoreCapture(ws, "capture-1", token, NOW + 5)).resolves.toEqual({
      kind: "not-deleted",
    });
  });

  it("deletes a task and its sessions with one token, then restores them together", async () => {
    const ws = await workspace();
    await repo.createTask(ws, taskDraft("task-1"), NOW);
    await repo.createSession(
      ws,
      { id: "session-1", taskId: "task-1", plannedFocusMinutes: 25, at: NOW + 1000 },
      NOW + 1000,
    );

    await expect(repo.deleteTask(ws, "task-1", NOW + 2000)).resolves.toEqual({ kind: "ok" });

    const task = await repo.getTask("ws-1", "task-1", true);
    const session = await repo.getSession("ws-1", "session-1", true);
    expect(task).toMatchObject({
      task: { deletedAt: NOW + 2000, deletionToken: expect.any(String) },
    });
    expect(session?.session).toMatchObject({
      deletedAt: task?.task.deletedAt,
      deletionToken: task?.task.deletionToken,
      state: "ended",
      endedAt: NOW + 2000,
    });
    const token = task?.task.deletionToken;
    if (!token) {
      throw new Error("Expected a deletion token");
    }

    await expect(repo.restoreSession(ws, "session-1", token, NOW + 3000)).resolves.toEqual({
      kind: "parent-deleted",
    });
    await expect(repo.restoreTask(ws, "task-1", token, NOW + 4000)).resolves.toMatchObject({
      kind: "ok",
      record: {
        task: { id: "task-1", deletedAt: null, deletionToken: null, updatedAt: NOW + 4000 },
      },
    });
    await expect(repo.getSession("ws-1", "session-1", false)).resolves.toMatchObject({
      session: { deletedAt: null, deletionToken: null, updatedAt: NOW + 4000 },
    });
  });

  it("leaves an independently deleted session out of a task restore", async () => {
    const ws = await workspace();
    await repo.createTask(ws, taskDraft("task-1"), NOW);
    await repo.createSession(
      ws,
      { id: "session-1", taskId: "task-1", plannedFocusMinutes: 25, at: NOW + 1000 },
      NOW + 1000,
    );
    await repo.deleteSession(ws, "session-1", NOW + 2000);
    const independent = await repo.getSession("ws-1", "session-1", true);
    const independentToken = independent?.session.deletionToken;
    if (!independentToken) {
      throw new Error("Expected the independent token");
    }
    await repo.createSession(
      ws,
      { id: "session-2", taskId: "task-1", plannedFocusMinutes: 25, at: NOW + 3000 },
      NOW + 3000,
    );
    await repo.deleteTask(ws, "task-1", NOW + 4000);

    const task = await repo.getTask("ws-1", "task-1", true);
    const taskToken = task?.task.deletionToken;
    if (!taskToken) {
      throw new Error("Expected the task token");
    }
    await expect(repo.restoreTask(ws, "task-1", taskToken, NOW + 5000)).resolves.toMatchObject({
      kind: "ok",
    });

    await expect(repo.getSession("ws-1", "session-1", false)).resolves.toBeNull();
    await expect(repo.getSession("ws-1", "session-1", true)).resolves.toMatchObject({
      session: { deletionToken: independentToken },
    });
    await expect(repo.getSession("ws-1", "session-2", false)).resolves.toMatchObject({
      session: { deletedAt: null, deletionToken: null },
    });
  });

  it("leaves the trash alone while no purge window is set", async () => {
    const ws = await workspace();
    expect(ws.purgeAfterDays).toBeNull();
    await repo.createCapture(ws, {
      id: "old-1",
      title: null,
      text: "Old",
      source: "http",
      payload: null,
      createdAt: NOW - 40 * DAY_MS,
      updatedAt: NOW - 40 * DAY_MS,
    });
    await repo.deleteCapture(ws, "old-1", NOW - 31 * DAY_MS);

    await expect(repo.cleanup("ws-1", NOW)).resolves.toMatchObject({ purged: false });
    await expect(db.select().from(captures)).resolves.toHaveLength(1);
    await expect(repo.workspace("ws-1")).resolves.toMatchObject({ lastPurgedAt: null });
  });

  it("purges old deletes, keeps the purge marker monotonic and expires payloads", async () => {
    const ws = await workspace();
    await repo.updateWorkspace("ws-1", { purgeAfterDays: 30 }, NOW);
    await repo.createCapture(ws, {
      id: "old-1",
      title: null,
      text: "Old",
      source: "http",
      payload: { secret: true },
      createdAt: NOW - 40 * DAY_MS,
      updatedAt: NOW - 40 * DAY_MS,
    });
    await repo.deleteCapture(ws, "old-1", NOW - 31 * DAY_MS);

    await expect(repo.cleanup("ws-1", NOW)).resolves.toMatchObject({ purged: true });
    await expect(db.select().from(captures)).resolves.toEqual([]);
    await expect(repo.workspace("ws-1")).resolves.toMatchObject({ lastPurgedAt: NOW });

    await repo.createCapture(ws, {
      id: "old-2",
      title: null,
      text: "Older",
      source: "http",
      payload: null,
      createdAt: NOW - 40 * DAY_MS,
      updatedAt: NOW - 40 * DAY_MS,
    });
    await repo.deleteCapture(ws, "old-2", NOW - 31 * DAY_MS);
    await repo.cleanup("ws-1", NOW);
    await expect(repo.workspace("ws-1")).resolves.toMatchObject({ lastPurgedAt: NOW + 1 });

    await repo.createCapture(ws, {
      id: "payload",
      title: null,
      text: "Payload",
      source: "http",
      payload: { secret: true },
      createdAt: NOW - 50 * DAY_MS,
      updatedAt: NOW - 50 * DAY_MS,
    });
    await expect(repo.cleanup("ws-1", NOW)).resolves.toMatchObject({ payloadsCleared: 1 });
    await expect(repo.getCapture("ws-1", "payload", false)).resolves.toMatchObject({
      payload: null,
      payloadExpiresAt: null,
    });
    await expect(repo.workspace("ws-1")).resolves.toMatchObject({ lastPurgedAt: NOW + 1 });
  });

  it("keeps a payload expiry through a reopen", async () => {
    const ws = await workspace();
    await repo.createCapture(ws, {
      id: "capture-1",
      title: null,
      text: "Keep the deadline",
      source: "http",
      payload: { raw: true },
      createdAt: NOW,
      updatedAt: NOW,
    });
    await expect(
      repo.processCapture(ws, "capture-1", intoTasks(), NOW + 1000),
    ).resolves.toMatchObject({
      kind: "ok",
    });
    const processed = await repo.getCapture("ws-1", "capture-1", false);
    const expiry = processed?.payloadExpiresAt;
    expect(expiry).toBe(NOW + 1000 + 30 * DAY_MS);

    await expect(repo.reopenCapture(ws, "capture-1", NOW + 2000)).resolves.toMatchObject({
      kind: "ok",
    });

    await expect(repo.getCapture("ws-1", "capture-1", false)).resolves.toMatchObject({
      processedAt: null,
      payloadExpiresAt: expiry,
    });
  });
});

describe("permanent deletes", () => {
  it("writes task_deleted and one session_deleted per removed session when a task is deleted permanently", async () => {
    const ws = await workspace();
    await repo.createTask(ws, taskDraft("task-1"), NOW);

    await repo.createSession(
      ws,
      { id: "session-ended", taskId: "task-1", plannedFocusMinutes: 25, at: NOW },
      NOW,
    );
    await repo.applySessionEvent(
      ws,
      "session-ended",
      { type: "end", completeTask: false, at: NOW + MINUTE },
      NOW + MINUTE,
    );

    await repo.createSession(
      ws,
      { id: "session-deleted", taskId: "task-1", plannedFocusMinutes: 25, at: NOW + 2 * MINUTE },
      NOW + 2 * MINUTE,
    );
    await repo.deleteSession(ws, "session-deleted", NOW + 3 * MINUTE);

    await repo.createSession(
      ws,
      { id: "session-running", taskId: "task-1", plannedFocusMinutes: 25, at: NOW + 4 * MINUTE },
      NOW + 4 * MINUTE,
    );

    await expect(repo.deleteTaskPermanently(ws, "task-1", NOW + 5 * MINUTE)).resolves.toEqual({
      kind: "ok",
    });

    const events = await db.select().from(activityEvents);
    const deleted = events.filter(
      (event) => event.type === "task_deleted" || event.type === "session_deleted",
    );
    expect(deleted.filter((event) => event.type === "task_deleted")).toEqual([
      expect.objectContaining({ type: "task_deleted", taskId: "task-1" }),
    ]);
    expect(deleted.filter((event) => event.type === "session_deleted")).toHaveLength(3);
    expect(deleted).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ type: "session_deleted", sessionId: "session-ended" }),
        expect.objectContaining({ type: "session_deleted", sessionId: "session-deleted" }),
        expect.objectContaining({ type: "session_deleted", sessionId: "session-running" }),
      ]),
    );
  });

  it("writes one session_deleted event when a session is deleted permanently directly", async () => {
    const ws = await workspace();
    await repo.createTask(ws, taskDraft("task-1"), NOW);
    await repo.createSession(
      ws,
      { id: "session-1", taskId: "task-1", plannedFocusMinutes: 25, at: NOW },
      NOW,
    );

    await expect(repo.deleteSessionPermanently(ws, "session-1", NOW + MINUTE)).resolves.toEqual({
      kind: "ok",
    });

    const events = await db.select().from(activityEvents);
    expect(events.filter((event) => event.type === "session_deleted")).toEqual([
      expect.objectContaining({ type: "session_deleted", sessionId: "session-1" }),
    ]);
  });

  it("rejects creating a capture with an id that was permanently deleted", async () => {
    const ws = await workspace();
    await repo.createCapture(ws, {
      id: "capture-1",
      title: null,
      text: "Secret",
      source: "http",
      payload: null,
      createdAt: NOW,
      updatedAt: NOW,
    });

    await expect(repo.deleteCapturePermanently(ws, "capture-1", NOW + 1000)).resolves.toEqual({
      kind: "ok",
    });

    const retried = await repo.createCapture(ws, {
      id: "capture-1",
      title: null,
      text: "Replacement",
      source: "http",
      payload: null,
      createdAt: NOW + 2000,
      updatedAt: NOW + 2000,
    });
    expect(retried).toEqual({ kind: "tombstone" });
    await expect(repo.getCapture("ws-1", "capture-1", true)).resolves.toBeNull();
  });

  it("keeps a delayed permanent delete from removing a replacement and rejects reuse of the id", async () => {
    const ws = await workspace();
    await repo.createTask(ws, taskDraft("task-1"), NOW);
    await expect(repo.deleteTaskPermanently(ws, "task-1", NOW + 1000)).resolves.toEqual({
      kind: "ok",
    });

    const recreated = await repo.createTask(ws, taskDraft("task-1"), NOW + 2000);
    expect(recreated.kind).toBe("tombstone");

    await expect(repo.deleteTaskPermanently(ws, "task-1", NOW + 3000)).resolves.toEqual({
      kind: "missing",
    });
  });

  it("does not let a delayed session event affect a tombstoned session id", async () => {
    const ws = await workspace();
    await repo.createTask(ws, taskDraft("task-1"), NOW);
    await repo.createSession(
      ws,
      { id: "session-1", taskId: "task-1", plannedFocusMinutes: 25, at: NOW },
      NOW,
    );
    await expect(repo.deleteSessionPermanently(ws, "session-1", NOW + MINUTE)).resolves.toEqual({
      kind: "ok",
    });

    const recreated = await repo.createSession(
      ws,
      { id: "session-1", taskId: "task-1", plannedFocusMinutes: 25, at: NOW + 2 * MINUTE },
      NOW + 2 * MINUTE,
    );
    expect(recreated).toEqual({ kind: "tombstone" });

    await expect(
      repo.applySessionEvent(
        ws,
        "session-1",
        { type: "end", completeTask: false, at: NOW + 3 * MINUTE },
        NOW + 3 * MINUTE,
      ),
    ).resolves.toEqual({ kind: "missing" });
  });

  it("keeps tombstones when activity history is erased", async () => {
    const ws = await workspace();
    await repo.createCapture(ws, {
      id: "capture-1",
      title: null,
      text: "Gone",
      source: "http",
      payload: null,
      createdAt: NOW,
      updatedAt: NOW,
    });
    await repo.deleteCapturePermanently(ws, "capture-1", NOW + 1000);

    await repo.eraseActivity("ws-1");

    const retried = await repo.createCapture(ws, {
      id: "capture-1",
      title: null,
      text: "Back",
      source: "http",
      payload: null,
      createdAt: NOW + 2000,
      updatedAt: NOW + 2000,
    });
    expect(retried).toEqual({ kind: "tombstone" });
  });
});
