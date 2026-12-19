import { createDatabase } from "@db/client";
import { createRepository } from "@db/repository";
import { ensureWorkspace, MIGRATIONS_FOLDER, migrateDatabase } from "@db/setup";
import { createClient } from "@libsql/client";
import type { Repository } from "@oriel/core";
import { beforeEach, describe, expect, it } from "vitest";

const NOW = Date.parse("2026-12-19T09:00:00Z");

let repo: Repository;

beforeEach(async () => {
  const db = await createDatabase(createClient({ url: ":memory:" }));
  await migrateDatabase(db, MIGRATIONS_FOLDER);
  await ensureWorkspace(db, { id: "ws-1", name: "My Workspace", now: NOW });
  repo = createRepository(db);
});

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
