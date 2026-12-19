import { createDatabase, type Database } from "@db/client";
import { workspaces } from "@db/schema";
import { ensureWorkspace, MIGRATIONS_FOLDER, migrateDatabase } from "@db/setup";
import { createClient } from "@libsql/client";
import { beforeEach, describe, expect, it } from "vitest";

const NOW = Date.parse("2026-12-19T09:00:00Z");

let db: Database;

beforeEach(async () => {
  db = await createDatabase(createClient({ url: ":memory:" }));
});

describe("migrateDatabase", () => {
  it("can run again on a database that is already up to date", async () => {
    await migrateDatabase(db, MIGRATIONS_FOLDER);
    await migrateDatabase(db, MIGRATIONS_FOLDER);

    await expect(db.select().from(workspaces)).resolves.toEqual([]);
  });

  it("refuses a folder without migrations", async () => {
    await expect(migrateDatabase(db, "/nonexistent")).rejects.toThrow();
  });
});

describe("ensureWorkspace", () => {
  beforeEach(async () => {
    await migrateDatabase(db, MIGRATIONS_FOLDER);
  });

  it("creates the workspace on first start, with the default settings", async () => {
    const workspace = await ensureWorkspace(db, { id: "ws-1", name: "My Workspace", now: NOW });

    expect(workspace).toMatchObject({
      id: "ws-1",
      name: "My Workspace",
      timeZone: "UTC",
      dayStartHour: 4,
      createdAt: NOW,
    });
  });

  it("returns the existing workspace on every later start", async () => {
    await ensureWorkspace(db, { id: "ws-1", name: "My Workspace", now: NOW });

    const again = await ensureWorkspace(db, { id: "ws-2", name: "Renamed", now: NOW + 1 });

    expect(again).toMatchObject({ id: "ws-1", name: "My Workspace" });
    await expect(db.select().from(workspaces)).resolves.toHaveLength(1);
  });
});
