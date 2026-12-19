import { createDatabase, type Database } from "@db/client";
import { createRepository } from "@db/repository";
import { activityEvents, items } from "@db/schema";
import { ensureWorkspace, MIGRATIONS_FOLDER, migrateDatabase } from "@db/setup";
import { createClient } from "@libsql/client";
import { type IdGenerator, type Repository, type Workspace, workspaceDay } from "@oriel/core";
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
      ]),
    );
    expect(events).toHaveLength(3);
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
