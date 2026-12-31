import type { Database } from "@db/database";
import { workspaces } from "@db/schema";
import { eq, type SQL, sql } from "drizzle-orm";
import type { BatchItem } from "drizzle-orm/batch";
import type {
  SQLiteColumn,
  SQLiteInsertValue,
  SQLiteTable,
  SQLiteUpdateSetSource,
} from "drizzle-orm/sqlite-core";

const ATTEMPTS = 8;

// Requests that collided once would collide again if they all retried at the same moment.
const pause = (attempt: number): Promise<void> =>
  new Promise((resolve) => setTimeout(resolve, Math.random() * Math.min(10 * 2 ** attempt, 500)));

export type Reader = Pick<Database, "select">;

// Writes are queued until the work returns, so nothing a unit reads ever shows its own writes:
// whatever a later step needs from an earlier one has to be carried forward in code.
export interface Unit extends Reader {
  insert<T extends SQLiteTable>(table: T, values: SQLiteInsertValue<T>): void;
  update<T extends SQLiteTable>(
    table: T,
    changes: SQLiteUpdateSetSource<T>,
    where: SQL | undefined,
  ): void;
  amend<T extends SQLiteTable & { id: SQLiteColumn }>(
    table: T,
    row: T["$inferSelect"] & { id: string },
    changes: Partial<T["$inferSelect"]>,
  ): T["$inferSelect"];
  delete(table: SQLiteTable, where: SQL | undefined): void;
  write(statement: BatchItem<"sqlite">): void;
}

// D1 commits a list of statements together but has no transaction to read inside, so the reads
// happen first and the batch opens by checking that the workspace is still at the revision they
// saw. An update matching no row would not stop a batch; setting a required column to null does.
export async function atomically<T>(
  db: Database,
  workspaceId: string,
  work: (tx: Unit) => Promise<T>,
): Promise<T> {
  const currentRevision = async (): Promise<number | null> => {
    const [row] = await db
      .select({ revision: workspaces.revision })
      .from(workspaces)
      .where(eq(workspaces.id, workspaceId));
    return row?.revision ?? null;
  };
  for (let attempt = 1; ; attempt += 1) {
    const seen = await currentRevision();
    const writes: BatchItem<"sqlite">[] = [];
    const result = await work(unitOver(db, writes));
    if (writes.length === 0) {
      if ((await currentRevision()) === seen) {
        return result;
      }
      if (attempt === ATTEMPTS) {
        throw new Error("The workspace changed during every attempt to read it");
      }
      await pause(attempt);
      continue;
    }
    const guard = db
      .update(workspaces)
      .set({
        revision: sql`case when ${workspaces.revision} = ${seen} then ${workspaces.revision} + 1 end`,
      })
      .where(eq(workspaces.id, workspaceId));
    try {
      await db.batch([guard, ...writes]);
      return result;
    } catch (error) {
      if (!isStale(error) || attempt === ATTEMPTS) {
        throw error;
      }
      await pause(attempt);
    }
  }
}

function unitOver(db: Database, writes: BatchItem<"sqlite">[]): Unit {
  const write = (statement: BatchItem<"sqlite">): void => {
    writes.push(statement);
  };
  return {
    select: db.select.bind(db) as Database["select"],
    write,
    insert: (table, values) => write(db.insert(table).values(values)),
    update: (table, changes, where) => write(db.update(table).set(changes).where(where)),
    amend: (table, row, changes) => {
      write(
        db
          .update(table)
          .set(changes as SQLiteUpdateSetSource<typeof table>)
          .where(eq(table.id, row.id)),
      );
      return { ...row, ...changes };
    },
    delete: (table, where) => write(db.delete(table).where(where)),
  };
}

function isStale(error: unknown): boolean {
  for (let cause = error; cause instanceof Error; cause = cause.cause) {
    if (cause.message.includes("NOT NULL constraint failed: workspaces.revision")) {
      return true;
    }
  }
  return false;
}
