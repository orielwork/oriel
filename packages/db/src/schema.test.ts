import { fileURLToPath } from "node:url";
import { createDatabase, type Database } from "@db/client";
import { items, rhythmEvents, sessionEvents, sessions, tasks, workspaces } from "@db/schema";
import { createClient } from "@libsql/client";
import type { Item, RhythmEvent, Session, SessionEvent, Task, Workspace } from "@oriel/core";
import type { InferSelectModel } from "drizzle-orm";
import { migrate } from "drizzle-orm/libsql/migrator";
import { beforeEach, describe, expect, expectTypeOf, it } from "vitest";

const MIGRATIONS = fileURLToPath(new URL("../drizzle", import.meta.url));

const NOW = Date.parse("2026-12-19T09:00:00Z");
const WORKSPACE = "0193c0de-0000-7000-8000-000000000000";

const written = { createdAt: NOW, updatedAt: NOW };

let db: Database;

// Drizzle reports the failing statement and leaves SQLite's own reason in the cause.
async function refusal(write: Promise<unknown>): Promise<string> {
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
  const database = createDatabase(createClient({ url: ":memory:" }));
  await migrate(database, { migrationsFolder: MIGRATIONS });
  return database;
}

beforeEach(async () => {
  db = await migrated();
  await db.insert(workspaces).values({ id: WORKSPACE, name: "Oriel", ...written });
});

describe("the schema", () => {
  it("defaults a workspace to UTC, a 04:00 day start and a 14-day Attic", async () => {
    const [workspace] = await db.select().from(workspaces);

    expect(workspace).toMatchObject({
      timeZone: "UTC",
      dayStartHour: 4,
      atticAfterDays: 14,
    });
  });

  it("round-trips a captured item, including its raw payload", async () => {
    await db.insert(items).values({
      id: "item-1",
      workspaceId: WORKSPACE,
      text: "Book the dentist",
      source: "share",
      payload: { from: "shortcuts" },
      ...written,
    });

    const [item] = await db.select().from(items);

    expect(item).toMatchObject({
      text: "Book the dentist",
      source: "share",
      payload: { from: "shortcuts" },
      url: null,
      outcome: null,
      processedAt: null,
    });
  });

  it("opens a task with its next action and no dates", async () => {
    await db.insert(tasks).values({
      id: "task-1",
      workspaceId: WORKSPACE,
      title: "Book the dentist",
      nextAction: "Find the number",
      ...written,
    });

    const [task] = await db.select().from(tasks);

    expect(task).toMatchObject({
      status: "open",
      itemId: null,
      deadline: null,
      plannedFor: null,
      rank: null,
      completedAt: null,
    });
  });

  it("starts a session at the default planned focus length", async () => {
    await db.insert(tasks).values({
      id: "task-1",
      workspaceId: WORKSPACE,
      title: "Book the dentist",
      nextAction: "Find the number",
      ...written,
    });
    await db.insert(sessions).values({
      id: "session-1",
      workspaceId: WORKSPACE,
      taskId: "task-1",
      state: "focus",
      startedAt: NOW,
      ...written,
    });
    await db.insert(sessionEvents).values({
      id: "event-1",
      workspaceId: WORKSPACE,
      sessionId: "session-1",
      type: "start",
      at: NOW,
      ...written,
    });

    const [session] = await db.select().from(sessions);
    const [event] = await db.select().from(sessionEvents);

    expect(session).toMatchObject({ plannedFocusMinutes: 25, endedAt: null });
    expect(event).toMatchObject({ type: "start", note: null, itemId: null });
  });

  it("allows one unended session per workspace", async () => {
    const task = async (id: string) => {
      await db.insert(tasks).values({
        id,
        workspaceId: WORKSPACE,
        title: id,
        nextAction: id,
        ...written,
      });
    };
    const session = async (id: string, state: "focus" | "ended") => {
      await db.insert(sessions).values({
        id,
        workspaceId: WORKSPACE,
        taskId: id,
        state,
        startedAt: NOW,
        ...written,
      });
    };

    await task("task-1");
    await task("task-2");
    await session("task-1", "focus");

    await expect(refusal(session("task-2", "focus"))).resolves.toMatch(/UNIQUE constraint failed/);
  });

  it("lets a workspace start a session again once the last one ended", async () => {
    const task = async (id: string) => {
      await db.insert(tasks).values({
        id,
        workspaceId: WORKSPACE,
        title: id,
        nextAction: id,
        ...written,
      });
    };

    await task("task-1");
    await task("task-2");
    await db.insert(sessions).values({
      id: "task-1",
      workspaceId: WORKSPACE,
      taskId: "task-1",
      state: "ended",
      startedAt: NOW,
      endedAt: NOW,
      ...written,
    });
    await db.insert(sessions).values({
      id: "task-2",
      workspaceId: WORKSPACE,
      taskId: "task-2",
      state: "focus",
      startedAt: NOW,
      ...written,
    });

    await expect(db.select().from(sessions)).resolves.toHaveLength(2);
  });

  it("records one close a day, and any number of sweeps", async () => {
    const rhythm = async (id: string, kind: "close" | "sweep") => {
      await db.insert(rhythmEvents).values({
        id,
        workspaceId: WORKSPACE,
        kind,
        day: "2026-12-19",
        at: NOW,
        stats: { focusMinutes: 50 },
        ...written,
      });
    };

    await rhythm("close-1", "close");
    await expect(refusal(rhythm("close-2", "close"))).resolves.toMatch(/UNIQUE constraint failed/);

    await rhythm("sweep-1", "sweep");
    await expect(rhythm("sweep-2", "sweep")).resolves.toBeUndefined();
  });
});

describe("the schema rows", () => {
  it("are the core types", () => {
    expectTypeOf<InferSelectModel<typeof workspaces>>().toExtend<Workspace>();
    expectTypeOf<InferSelectModel<typeof items>>().toExtend<Item>();
    expectTypeOf<InferSelectModel<typeof tasks>>().toExtend<Task>();
    expectTypeOf<InferSelectModel<typeof sessions>>().toExtend<Session>();
    expectTypeOf<InferSelectModel<typeof sessionEvents>>().toExtend<SessionEvent>();
    expectTypeOf<InferSelectModel<typeof rhythmEvents>>().toExtend<RhythmEvent>();
  });
});
