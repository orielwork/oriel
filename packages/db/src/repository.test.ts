import { createDatabase, type Database } from "@db/client";
import { createRepository } from "@db/repository";
import { activityEvents, dailyStats, items, sessions, tasks, workspaces } from "@db/schema";
import { ensureWorkspace, MIGRATIONS_FOLDER, migrateDatabase } from "@db/setup";
import { createClient } from "@libsql/client";
import {
  DAY_MS,
  type IdGenerator,
  type Repository,
  type Workspace,
  workspaceDay,
} from "@oriel/core";
import { eq } from "drizzle-orm";
import { beforeEach, describe, expect, it } from "vitest";

const NOW = Date.parse("2026-12-19T09:00:00Z");

let db: Database;
let repo: Repository;

beforeEach(async () => {
  db = await createDatabase(createClient({ url: ":memory:" }));
  await migrateDatabase(db, MIGRATIONS_FOLDER);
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
      archiveAfterDays: 14,
      createdAt: NOW,
      updatedAt: NOW + 1000,
    });
    await expect(repo.workspace("ws-1")).resolves.toEqual(updated);
  });
});

describe("items", () => {
  it("captures once and logs item_captured in the workspace day", async () => {
    const ws = await workspace();
    const createdAt = NOW - 30 * 60 * 60 * 1000;

    const first = await repo.createItem(ws, {
      id: "item-1",
      text: "Hello https://example.com",
      source: "share",
      payload: { shared: true },
      createdAt,
      updatedAt: NOW,
    });
    expect(first.created).toBe(true);
    expect(first.item).toMatchObject({
      id: "item-1",
      outcome: null,
      createdAt,
      updatedAt: NOW,
    });

    const retry = await repo.createItem(ws, {
      id: "item-1",
      text: "Different",
      source: "http",
      payload: null,
      createdAt: NOW,
      updatedAt: NOW,
    });
    expect(retry.created).toBe(false);
    expect(retry.item.text).toBe("Hello https://example.com");

    const events = await db.select().from(activityEvents);
    expect(events).toHaveLength(1);
    expect(events[0]).toMatchObject({
      workspaceId: "ws-1",
      type: "item_captured",
      day: workspaceDay(createdAt, ws),
      at: createdAt,
      itemId: "item-1",
      source: "share",
    });
  });

  it("processes an item into tasks with activity events in the same transaction", async () => {
    const ws = await workspace();
    await repo.createItem(ws, {
      id: "item-1",
      text: "Project",
      source: "share",
      payload: null,
      createdAt: NOW - 60_000,
      updatedAt: NOW - 60_000,
    });

    const result = await repo.processItem(
      ws,
      "item-1",
      "task",
      [
        {
          id: "task-1",
          title: "Do it",
          nextAction: "Start",
          trigger: "morning",
          deadline: "2026-12-20",
          plannedFor: "2026-12-20",
        },
      ],
      NOW,
    );

    expect(result.kind).toBe("ok");
    if (result.kind !== "ok") {
      throw new Error("Expected the item to be processed");
    }
    expect(result.item).toMatchObject({
      outcome: "task",
      processedAt: NOW,
      updatedAt: NOW,
      createdAt: NOW - 60_000,
    });
    expect(result.tasks).toEqual([
      expect.objectContaining({
        id: "task-1",
        itemId: "item-1",
        title: "Do it",
        nextAction: "Start",
        trigger: "morning",
        deadline: "2026-12-20",
        plannedFor: "2026-12-20",
        status: "open",
        timesCarried: 0,
        createdAt: NOW,
        updatedAt: NOW,
      }),
    ]);

    const events = await db.select().from(activityEvents);
    expect(events).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          type: "item_captured",
          itemId: "item-1",
        }),
        expect.objectContaining({
          type: "item_processed",
          itemId: "item-1",
          source: "share",
          outcome: "task",
          ageMs: 60_000,
          count: 1,
          day: workspaceDay(NOW, ws),
          at: NOW,
        }),
        expect.objectContaining({
          type: "task_created",
          itemId: "item-1",
          taskId: "task-1",
          day: workspaceDay(NOW, ws),
          at: NOW,
        }),
        expect.objectContaining({
          type: "task_planned",
          itemId: "item-1",
          taskId: "task-1",
          day: workspaceDay(NOW, ws),
          at: NOW,
        }),
      ]),
    );
    expect(events).toHaveLength(4);
    await expect(repo.processItem(ws, "item-1", "reference", [], NOW)).resolves.toEqual({
      kind: "conflict",
    });
    await expect(repo.reopenItem(ws, "item-1", NOW)).resolves.toEqual({ kind: "conflict" });
    await expect(repo.getItem("ws-1", "item-1", false)).resolves.toMatchObject({
      item: { id: "item-1", outcome: "task" },
      tasks: [{ id: "task-1" }],
    });
  });

  it("reopens processed items and logs what changed", async () => {
    const ws = await workspace();
    await repo.createItem(ws, {
      id: "item-2",
      text: "Read this",
      source: "http",
      payload: null,
      createdAt: NOW,
      updatedAt: NOW,
    });
    await repo.processItem(ws, "item-2", "reference", [], NOW + 1000);

    const reopened = await repo.reopenItem(ws, "item-2", NOW + 2000);
    expect(reopened).toEqual({
      kind: "ok",
      item: expect.objectContaining({
        id: "item-2",
        outcome: null,
        processedAt: null,
        updatedAt: NOW + 2000,
      }),
      tasks: [],
    });

    const events = await db
      .select()
      .from(activityEvents)
      .where(eq(activityEvents.type, "item_reopened"));
    expect(events).toEqual([
      expect.objectContaining({
        itemId: "item-2",
        source: "http",
        outcome: "reference",
        day: workspaceDay(NOW + 2000, ws),
        at: NOW + 2000,
      }),
    ]);
    await expect(repo.reopenItem(ws, "missing", NOW)).resolves.toEqual({ kind: "missing" });
  });

  it("rolls back processing when writing the activity event fails", async () => {
    const ws = await workspace();
    await repo.createItem(ws, {
      id: "item-rollback",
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
      failingRepo.processItem(ws, "item-rollback", "reference", [], NOW + 1000),
    ).rejects.toThrow();

    const stored = await db.select().from(items).where(eq(items.id, "item-rollback"));
    expect(stored[0]).toMatchObject({
      outcome: null,
      processedAt: null,
      updatedAt: NOW,
    });
    const events = await db.select().from(activityEvents);
    expect(events.filter((event) => event.itemId === "item-rollback")).toHaveLength(1);
  });

  it("hides deleted items unless asked, in reads and lists", async () => {
    const ws = await workspace();
    await repo.createItem(ws, {
      id: "item-3",
      text: "Deleted later",
      source: "http",
      payload: null,
      createdAt: NOW,
      updatedAt: NOW,
    });
    await db.update(items).set({ deletedAt: NOW }).where(eq(items.id, "item-3"));

    await expect(repo.getItem("ws-1", "item-3", false)).resolves.toBeNull();
    await expect(repo.getItem("ws-1", "item-3", true)).resolves.toMatchObject({
      item: { id: "item-3", deletedAt: NOW },
    });
    const query = { view: "inbox" as const, cutoff: NOW - 14 * 86_400_000, limit: 10 };
    await expect(repo.listItems("ws-1", { ...query, includeDeleted: false })).resolves.toEqual([]);
    await expect(repo.listItems("ws-1", { ...query, includeDeleted: true })).resolves.toEqual([
      expect.objectContaining({ id: "item-3" }),
    ]);
  });
});

function taskDraft(id: string, extra: Partial<Parameters<Repository["createTask"]>[1]> = {}) {
  return {
    id,
    title: `Task ${id}`,
    nextAction: `Start ${id}`,
    trigger: null,
    deadline: null,
    plannedFor: null,
    ...extra,
  };
}

describe("tasks", () => {
  it("creates a task once, appends ranks and logs creation and planning", async () => {
    const ws = await workspace();
    const first = await repo.createTask(ws, taskDraft("task-1", { plannedFor: "2026-12-19" }), NOW);
    expect(first).toMatchObject({
      kind: "ok",
      created: true,
      task: {
        id: "task-1",
        title: "Task task-1",
        nextAction: "Start task-1",
        plannedFor: "2026-12-19",
        rank: expect.any(String),
        status: "open",
        timesCarried: 0,
        completedAt: null,
        createdAt: NOW,
        updatedAt: NOW,
      },
    });
    if (first.kind !== "ok") {
      throw new Error("Expected the task to be created");
    }

    const retry = await repo.createTask(ws, taskDraft("task-1", { title: "Changed" }), NOW + 1000);
    expect(retry).toMatchObject({
      kind: "ok",
      created: false,
      task: { id: "task-1", title: "Task task-1", updatedAt: NOW },
    });

    const second = await repo.createTask(
      ws,
      taskDraft("task-2", { plannedFor: "2026-12-19" }),
      NOW,
    );
    if (second.kind !== "ok" || first.task.rank === null || second.task.rank === null) {
      throw new Error("Expected ranked tasks");
    }
    expect(first.task.rank < second.task.rank).toBe(true);

    const events = await db.select().from(activityEvents);
    expect(events.map((event) => event.type)).toEqual([
      "task_created",
      "task_planned",
      "task_created",
      "task_planned",
    ]);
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

    const listed = await repo.listTasks("ws-1", {
      view: "today",
      today: "2026-12-19",
      includeDeleted: false,
      limit: 10,
    });
    expect(listed.map((task) => task.id)).toEqual(["first", "a", "middle", "b", "last"]);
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

  it("lists today, backlog and done views with stable cursors", async () => {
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
      view: "today" as const,
      today: "2026-12-19",
      includeDeleted: false,
    };
    const today = await repo.listTasks("ws-1", { ...todayQuery, limit: 10 });
    expect(today.map((task) => task.id)).toEqual(["today-1", "today-2"]);

    const todayPage = await repo.listTasks("ws-1", { ...todayQuery, limit: 1 });
    expect(todayPage.map((task) => task.id)).toEqual(["today-1"]);
    const first = todayPage[0];
    if (first === undefined) {
      throw new Error("Expected a first page task");
    }
    const todayNext = await repo.listTasks("ws-1", {
      ...todayQuery,
      limit: 1,
      after: { kind: "rank", rank: first.rank, id: first.id },
    });
    expect(todayNext.map((task) => task.id)).toEqual(["today-2"]);

    const backlogQuery = { view: "backlog" as const, today: "2026-12-19", includeDeleted: false };
    const backlog = await repo.listTasks("ws-1", { ...backlogQuery, limit: 10 });
    expect(backlog.map((task) => task.id)).toEqual(["unplanned", "future", "past"]);
    const backlogFirst = backlog[0];
    if (backlogFirst === undefined) {
      throw new Error("Expected a backlog task");
    }
    const backlogNext = await repo.listTasks("ws-1", {
      ...backlogQuery,
      limit: 10,
      after: { kind: "time", at: backlogFirst.createdAt, id: backlogFirst.id },
    });
    expect(backlogNext.map((task) => task.id)).toEqual(["future", "past"]);

    const doneQuery = { view: "done" as const, today: "2026-12-19", includeDeleted: false };
    const done = await repo.listTasks("ws-1", { ...doneQuery, limit: 10 });
    expect(done.map((task) => task.id)).toEqual(["dropped-task", "done-task"]);
    const doneFirst = done[0];
    if (doneFirst === undefined) {
      throw new Error("Expected a done task");
    }
    const doneNext = await repo.listTasks("ws-1", {
      ...doneQuery,
      limit: 10,
      after: { kind: "time", at: doneFirst.updatedAt, id: doneFirst.id },
    });
    expect(doneNext.map((task) => task.id)).toEqual(["done-task"]);
  });

  it("sorts null ranks after ranked tasks and paginates through them", async () => {
    const ws = await workspace();
    await repo.createTask(ws, taskDraft("ranked", { plannedFor: "2026-12-19" }), NOW);
    await repo.createTask(ws, taskDraft("unranked", { plannedFor: "2026-12-19" }), NOW);
    await db.update(tasks).set({ rank: null }).where(eq(tasks.id, "unranked"));

    const query = {
      view: "today" as const,
      today: "2026-12-19",
      includeDeleted: false,
    };
    const first = await repo.listTasks("ws-1", { ...query, limit: 1 });
    expect(first.map((task) => task.id)).toEqual(["ranked"]);
    const firstTask = first[0];
    if (firstTask === undefined) {
      throw new Error("Expected a ranked task");
    }
    const second = await repo.listTasks("ws-1", {
      ...query,
      limit: 1,
      after: { kind: "rank", rank: firstTask.rank, id: firstTask.id },
    });
    expect(second.map((task) => task.id)).toEqual(["unranked"]);
    const secondTask = second[0];
    if (secondTask === undefined) {
      throw new Error("Expected an unranked task");
    }
    const third = await repo.listTasks("ws-1", {
      ...query,
      limit: 1,
      after: { kind: "rank", rank: null, id: secondTask.id },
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

    const listed = await repo.listTasks("ws-1", {
      view: "today",
      today: "2026-12-19",
      includeDeleted: false,
      limit: 10,
    });
    expect(listed.map((task) => task.id)).toEqual(["ranked", "other", "before", "anchor", "after"]);
    expect(listed.every((task) => task.rank !== null)).toBe(true);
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
      { plannedFor: "2026-12-19", trigger: "after coffee", title: "Renamed" },
      NOW + 1000,
    );
    expect(planned).toMatchObject({
      kind: "ok",
      task: {
        title: "Renamed",
        trigger: "after coffee",
        plannedFor: "2026-12-19",
        rank: expect.any(String),
        updatedAt: NOW + 1000,
      },
    });

    const reordered = await repo.updateTask(
      ws,
      "task",
      { position: { kind: "before", id: "anchor" } },
      NOW + 2000,
    );
    expect(reordered.kind).toBe("ok");
    const listed = await repo.listTasks("ws-1", {
      view: "today",
      today: "2026-12-19",
      includeDeleted: false,
      limit: 10,
    });
    expect(listed.map((task) => task.id)).toEqual(["task", "anchor"]);

    const unplanned = await repo.updateTask(ws, "task", { plannedFor: null }, NOW + 3000);
    expect(unplanned).toMatchObject({
      kind: "ok",
      task: { plannedFor: null, rank: null, trigger: null, updatedAt: NOW + 3000 },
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
      task: { status: "done", completedAt: NOW + 1000, updatedAt: NOW + 1000 },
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
      task: { status: "open", completedAt: null, updatedAt: NOW + 3000 },
    });

    const dropped = await repo.changeTaskStatus(ws, "task", "drop", NOW + 4000);
    expect(dropped).toMatchObject({
      kind: "ok",
      task: { status: "dropped", completedAt: null, updatedAt: NOW + 4000 },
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
      id: "task",
      deletedAt: NOW,
    });
    const query = { view: "backlog" as const, today: "2026-12-19", limit: 10 };
    await expect(repo.listTasks("ws-1", { ...query, includeDeleted: false })).resolves.toEqual([]);
    await expect(repo.listTasks("ws-1", { ...query, includeDeleted: true })).resolves.toEqual([
      expect.objectContaining({ id: "task" }),
    ]);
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
        events: [{ type: "start", at: NOW, itemId: null, createdAt: NOW }],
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
      { type: "interrupt", note: "Call the bank", at: NOW + 10 * MINUTE },
      NOW + 10 * MINUTE,
    );
    expect(interrupted).toMatchObject({
      kind: "ok",
      details: {
        session: { state: "interrupted", updatedAt: NOW + 10 * MINUTE },
        events: [
          { type: "start", at: NOW },
          { type: "interrupt", at: NOW + 10 * MINUTE, itemId: expect.any(String) },
        ],
      },
    });
    if (interrupted.kind !== "ok") {
      throw new Error("Expected the session to be interrupted");
    }
    const note = interrupted.details.events[1]?.itemId;
    const [item] = await db
      .select()
      .from(items)
      .where(eq(items.id, note ?? ""));
    expect(item).toMatchObject({
      text: "Call the bank",
      source: "interruption",
      outcome: null,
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
          { type: "interrupt", at: NOW + 10 * MINUTE, itemId: note },
          { type: "resume", at: NOW + 12 * MINUTE },
          { type: "break", at: NOW + 30 * MINUTE },
          { type: "resume", at: NOW + 35 * MINUTE },
          { type: "end", at: NOW + 50 * MINUTE },
        ],
      },
    });

    await expect(repo.getActiveSession("ws-1")).resolves.toBeNull();
    await expect(repo.getTask("ws-1", "task-1", false)).resolves.toMatchObject({
      status: "open",
    });

    const events = await db.select().from(activityEvents);
    expect(events.filter((event) => event.type === "item_captured")).toEqual([
      expect.objectContaining({
        itemId: note,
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
      { type: "interrupt", note: null, at: NOW },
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
      task: { status: "done", completedAt: NOW + 5 * MINUTE, updatedAt: NOW + 5 * MINUTE },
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
      repo.applySessionEvent(ws, "session-1", { type: "interrupt", note: null, at: NOW }, NOW),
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
    expect(completed).toMatchObject({ kind: "ok", task: { status: "done" } });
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
    expect(dropped).toMatchObject({ kind: "ok", task: { status: "dropped" } });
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
      status: "done",
      completedAt: NOW + 20 * MINUTE,
      updatedAt: NOW + 20 * MINUTE,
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
      plannedFor: "2026-12-20",
      rank: expect.any(String),
      trigger: "after coffee",
      timesCarried: 1,
      updatedAt: NOW + 2,
    });
    await expect(repo.getTask("ws-1", "returned", false)).resolves.toMatchObject({
      plannedFor: null,
      rank: null,
      trigger: null,
      timesCarried: 0,
      updatedAt: NOW + 2,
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

  it("rebuilds every daily metric from activity events and upserts the row", async () => {
    const ws = await workspace();
    await repo.createItem(ws, {
      id: "item-1",
      text: "Plan the day",
      source: "http",
      payload: null,
      createdAt: NOW,
      updatedAt: NOW,
    });
    await repo.processItem(
      ws,
      "item-1",
      "task",
      [
        {
          id: "task-1",
          title: "Plan",
          nextAction: "Open the calendar",
          trigger: null,
          deadline: null,
          plannedFor: "2026-12-19",
        },
      ],
      NOW + 1000,
    );
    await repo.createSession(
      ws,
      { id: "session-1", taskId: "task-1", plannedFocusMinutes: 25, at: NOW + 1500 },
      NOW + 1500,
    );
    await repo.applySessionEvent(
      ws,
      "session-1",
      { type: "interrupt", note: null, at: NOW + 1600 },
      NOW + 1600,
    );
    await repo.applySessionEvent(ws, "session-1", { type: "resume", at: NOW + 1700 }, NOW + 1700);
    await repo.applySessionEvent(
      ws,
      "session-1",
      { type: "end", completeTask: false, at: NOW + 1800 },
      NOW + 1800,
    );
    await repo.recordActivity(ws, "sweep", NOW + 1900);
    const review = await repo.recordActivity(ws, "review", NOW + 1900);
    expect(review).toMatchObject({
      workspaceId: "ws-1",
      type: "review",
      day: "2026-12-19",
      at: NOW + 1900,
    });
    await repo.closeDay(ws, [], NOW + 1900);

    const stats = await repo.dailyStats("ws-1", "2026-12-19", "2026-12-19", NOW + 2000);

    expect(stats).toEqual([
      {
        workspaceId: "ws-1",
        day: "2026-12-19",
        itemsCaptured: 1,
        itemsProcessed: 1,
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
    await repo.recordActivity(ws, "sweep", NOW + 1);
    await repo.closeDay(ws, [], NOW + 2);
    await repo.dailyStats("ws-1", "2026-12-19", "2026-12-19", NOW + 3);

    await repo.eraseActivity("ws-1");

    await expect(db.select().from(activityEvents)).resolves.toEqual([]);
    await expect(db.select().from(dailyStats)).resolves.toEqual([]);
    await expect(db.select().from(tasks)).resolves.toHaveLength(1);
  });
});

describe("deleting, restoring and clean-up", () => {
  it("deletes and restores an item with its deletion token", async () => {
    const ws = await workspace();
    await repo.createItem(ws, {
      id: "item-1",
      text: "Restore me",
      source: "http",
      payload: null,
      createdAt: NOW,
      updatedAt: NOW,
    });

    await expect(repo.deleteItem(ws, "item-1", NOW + 1)).resolves.toEqual({ kind: "ok" });
    await expect(repo.deleteItem(ws, "item-1", NOW + 2)).resolves.toEqual({ kind: "missing" });
    await expect(repo.getItem("ws-1", "item-1", false)).resolves.toBeNull();
    const tombstone = await repo.getItem("ws-1", "item-1", true);
    expect(tombstone?.item).toMatchObject({
      deletedAt: NOW + 1,
      deletionToken: expect.any(String),
    });
    const token = tombstone?.item.deletionToken;
    if (!token) {
      throw new Error("Expected a deletion token");
    }

    await expect(repo.restoreItem(ws, "item-1", "wrong", NOW + 3)).resolves.toEqual({
      kind: "token-mismatch",
    });
    await expect(repo.restoreItem(ws, "item-1", token, NOW + 4)).resolves.toMatchObject({
      kind: "ok",
      record: { id: "item-1", deletedAt: null, deletionToken: null, updatedAt: NOW + 4 },
    });
    await expect(repo.restoreItem(ws, "item-1", token, NOW + 5)).resolves.toEqual({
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
    expect(task).toMatchObject({ deletedAt: NOW + 2000, deletionToken: expect.any(String) });
    expect(session?.session).toMatchObject({
      deletedAt: task?.deletedAt,
      deletionToken: task?.deletionToken,
      state: "ended",
      endedAt: NOW + 2000,
    });
    const token = task?.deletionToken;
    if (!token) {
      throw new Error("Expected a deletion token");
    }

    await expect(repo.restoreSession(ws, "session-1", token, NOW + 3000)).resolves.toEqual({
      kind: "parent-deleted",
    });
    await expect(repo.restoreTask(ws, "task-1", token, NOW + 4000)).resolves.toMatchObject({
      kind: "ok",
      record: { id: "task-1", deletedAt: null, deletionToken: null, updatedAt: NOW + 4000 },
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
    const taskToken = task?.deletionToken;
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

  it("purges old deletes, keeps the purge marker monotonic and expires payloads", async () => {
    const ws = await workspace();
    await repo.createItem(ws, {
      id: "old-1",
      text: "Old",
      source: "http",
      payload: { secret: true },
      createdAt: NOW - 40 * DAY_MS,
      updatedAt: NOW - 40 * DAY_MS,
    });
    await repo.deleteItem(ws, "old-1", NOW - 31 * DAY_MS);

    await expect(repo.cleanup("ws-1", NOW)).resolves.toMatchObject({ purged: true });
    await expect(db.select().from(items)).resolves.toEqual([]);
    await expect(repo.workspace("ws-1")).resolves.toMatchObject({ lastPurgedAt: NOW });

    await repo.createItem(ws, {
      id: "old-2",
      text: "Older",
      source: "http",
      payload: null,
      createdAt: NOW - 40 * DAY_MS,
      updatedAt: NOW - 40 * DAY_MS,
    });
    await repo.deleteItem(ws, "old-2", NOW - 31 * DAY_MS);
    await repo.cleanup("ws-1", NOW);
    await expect(repo.workspace("ws-1")).resolves.toMatchObject({ lastPurgedAt: NOW + 1 });

    await repo.createItem(ws, {
      id: "payload",
      text: "Payload",
      source: "http",
      payload: { secret: true },
      createdAt: NOW - 50 * DAY_MS,
      updatedAt: NOW - 50 * DAY_MS,
    });
    await expect(repo.cleanup("ws-1", NOW)).resolves.toMatchObject({ payloadsCleared: 1 });
    await expect(repo.getItem("ws-1", "payload", false)).resolves.toMatchObject({
      item: { payload: null, payloadExpiresAt: null },
    });
    await expect(repo.workspace("ws-1")).resolves.toMatchObject({ lastPurgedAt: NOW + 1 });
  });

  it("keeps a payload expiry through a reopen", async () => {
    const ws = await workspace();
    await repo.createItem(ws, {
      id: "item-1",
      text: "Keep the deadline",
      source: "http",
      payload: { raw: true },
      createdAt: NOW,
      updatedAt: NOW,
    });
    await expect(
      repo.processItem(ws, "item-1", "reference", [], NOW + 1000),
    ).resolves.toMatchObject({ kind: "ok" });
    const processed = await repo.getItem("ws-1", "item-1", false);
    const expiry = processed?.item.payloadExpiresAt;
    expect(expiry).toBe(NOW + 1000 + 30 * DAY_MS);

    await expect(repo.reopenItem(ws, "item-1", NOW + 2000)).resolves.toMatchObject({ kind: "ok" });

    await expect(repo.getItem("ws-1", "item-1", false)).resolves.toMatchObject({
      item: { processedAt: null, payloadExpiresAt: expiry },
    });
  });
});
