import { createClient } from "@libsql/client";
import { type Adapters, fixedClock, nullLogger } from "@oriel/core";
import {
  createDatabase,
  createRepository,
  type Database,
  ensureWorkspace,
  MIGRATIONS_FOLDER,
  migrateDatabase,
} from "@oriel/db";

export const TEST_NOW = Date.parse("2026-12-19T09:00:00Z");
export const TEST_TOKEN = "test-token";
export const TEST_WORKSPACE = "0193c0de-0000-7000-8000-000000000001";

export async function testAdapters(): Promise<Adapters & { db: Database }> {
  const db = await createDatabase(createClient({ url: ":memory:" }));
  await migrateDatabase(db, MIGRATIONS_FOLDER);
  await ensureWorkspace(db, { id: TEST_WORKSPACE, name: "My Workspace", now: TEST_NOW });
  let nextId = 1;
  const ids: Adapters["ids"] = {
    next: () => `0193c0de-0000-7000-8000-${String(nextId++).padStart(12, "0")}`,
  };

  return {
    db,
    repo: createRepository(db, ids),
    auth: { workspaceFor: async (token) => (token === TEST_TOKEN ? TEST_WORKSPACE : null) },
    clock: fixedClock(TEST_NOW),
    ids,
    logger: nullLogger,
  };
}

export const authorized = (init: RequestInit = {}): RequestInit => {
  const headers = new Headers(init.headers);
  headers.set("authorization", `Bearer ${TEST_TOKEN}`);
  return { ...init, headers };
};
