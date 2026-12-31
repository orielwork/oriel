import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createDatabase } from "@db/client";
import type { Database } from "@db/database";
import { workspaces } from "@db/schema";
import { MIGRATIONS_FOLDER, migrateDatabase, NewerDatabaseError } from "@db/setup";
import { ensureWorkspace } from "@db/workspace";
import { createClient } from "@libsql/client";
import { sql } from "drizzle-orm";
import type { LibSQLDatabase } from "drizzle-orm/libsql";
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

  it("lets two starts migrate the same database at once", async () => {
    const url = `file:${join(mkdtempSync(join(tmpdir(), "oriel-migrate-")), "oriel.db")}`;
    const first = await createDatabase(createClient({ url }));
    const second = await createDatabase(createClient({ url }));

    await expect(
      Promise.all([
        migrateDatabase(first, MIGRATIONS_FOLDER),
        migrateDatabase(second, MIGRATIONS_FOLDER),
      ]),
    ).resolves.toBeDefined();
    await expect(first.select().from(workspaces)).resolves.toEqual([]);
  });

  it("refuses a database that a newer version has already migrated, and leaves it alone", async () => {
    await migrateDatabase(db, MIGRATIONS_FOLDER);
    await ensureWorkspace(db, { id: "ws-1", name: "Kept", now: NOW });
    const raw = db as unknown as LibSQLDatabase;
    const applied = () => raw.all(sql`select hash, created_at from __drizzle_migrations`);
    await raw.run(
      sql`insert into __drizzle_migrations (hash, created_at) values ('later', ${NOW * 2})`,
    );

    const before = await applied();

    await expect(migrateDatabase(db, MIGRATIONS_FOLDER)).rejects.toThrow(NewerDatabaseError);
    await expect(db.select().from(workspaces)).resolves.toMatchObject([{ name: "Kept" }]);
    await expect(applied()).resolves.toEqual(before);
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
