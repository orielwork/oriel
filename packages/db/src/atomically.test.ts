import { atomically } from "@db/atomically";
import type { Database } from "@db/database";
import { createRepository } from "@db/repository";
import { captures, workspaces } from "@db/schema";
import { emptyDatabase } from "@db/testing";
import { ensureWorkspace } from "@db/workspace";
import { eq } from "drizzle-orm";
import { beforeEach, describe, expect, it } from "vitest";

const WORKSPACE = "ws-1";

let db: Database;

const capture = (id: string) => ({
  id,
  workspaceId: WORKSPACE,
  text: id,
  createdAt: 1,
  updatedAt: 1,
});

const stored = async () =>
  (await db.select({ id: captures.id }).from(captures)).map((row) => row.id);

beforeEach(async () => {
  db = await emptyDatabase();
  await ensureWorkspace(db, { id: WORKSPACE, name: "My Workspace", now: 1 });
});

describe("atomically", () => {
  it("writes nothing when one statement in the batch fails", async () => {
    await expect(
      atomically(db, WORKSPACE, async (tx) => {
        tx.insert(captures, capture("a"));
        tx.insert(captures, capture("a"));
      }),
    ).rejects.toThrow();

    await expect(stored()).resolves.toEqual([]);
  });

  it("starts again when the workspace changed after it was read", async () => {
    const seen: string[][] = [];

    await atomically(db, WORKSPACE, async (tx) => {
      const rows = await tx.select({ id: captures.id }).from(captures);
      seen.push(rows.map((row) => row.id));
      if (seen.length === 1) {
        await atomically(db, WORKSPACE, async (other) => other.insert(captures, capture("first")));
      }
      tx.insert(captures, capture(`after-${rows.length}`));
    });

    expect(seen).toEqual([[], ["first"]]);
    await expect(stored()).resolves.toEqual(expect.arrayContaining(["first", "after-1"]));
    await expect(stored()).resolves.toHaveLength(2);
  });

  it("gives up, and writes nothing, when it never gets a quiet moment", async () => {
    let attempts = 0;

    await expect(
      atomically(db, WORKSPACE, async (tx) => {
        attempts += 1;
        await atomically(db, WORKSPACE, async (other) =>
          other.update(workspaces, { updatedAt: attempts }, eq(workspaces.id, WORKSPACE)),
        );
        tx.insert(captures, capture("never"));
      }),
    ).rejects.toThrow();

    expect(attempts).toBe(8);
    await expect(stored()).resolves.toEqual([]);
  });

  it("lets as many writers through at once as it has attempts", async () => {
    const ids = Array.from({ length: 8 }, (_, index) => `capture-${index}`);

    await Promise.all(
      ids.map((id) =>
        atomically(db, WORKSPACE, async (tx) => {
          await tx.select().from(captures);
          tx.insert(captures, capture(id));
        }),
      ),
    );

    expect((await stored()).sort()).toEqual(ids);
  });

  it("reads again when the workspace changed between two reads that write nothing", async () => {
    let attempts = 0;

    const read = await atomically(db, WORKSPACE, async (tx) => {
      attempts += 1;
      const before = await tx.select().from(captures);
      if (attempts === 1) {
        await atomically(db, WORKSPACE, async (other) => other.insert(captures, capture("a")));
      }
      const after = await tx.select().from(captures);
      return [before.length, after.length];
    });

    expect(read).toEqual([1, 1]);
  });

  it("notices a change to the workspace's settings", async () => {
    const repo = createRepository(db, { next: () => "unused" });
    let attempts = 0;

    await atomically(db, WORKSPACE, async (tx) => {
      attempts += 1;
      if (attempts === 1) {
        await repo.updateWorkspace(WORKSPACE, { purgeAfterDays: null }, 2);
      }
      tx.insert(captures, capture("a"));
    });

    expect(attempts).toBe(2);
  });

  it("leaves the revision alone when there is nothing to write", async () => {
    await atomically(db, WORKSPACE, async (tx) => tx.select().from(captures));

    const [row] = await db.select({ revision: workspaces.revision }).from(workspaces);
    expect(row?.revision).toBe(0);
  });
});
