import { atomically } from "@db/atomically";
import type { Database } from "@db/database";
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

    expect(attempts).toBe(5);
    await expect(stored()).resolves.toEqual([]);
  });

  it("leaves the revision alone when there is nothing to write", async () => {
    await atomically(db, WORKSPACE, async (tx) => tx.select().from(captures));

    const [row] = await db.select({ revision: workspaces.revision }).from(workspaces);
    expect(row?.revision).toBe(0);
  });
});
