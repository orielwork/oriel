import { fileURLToPath } from "node:url";
import type { Database } from "@db/client";
import { type WorkspaceRow, workspaces } from "@db/schema";
import { asc } from "drizzle-orm";
import { migrate } from "drizzle-orm/libsql/migrator";

export const MIGRATIONS_FOLDER = fileURLToPath(new URL("../drizzle", import.meta.url));

export async function migrateDatabase(db: Database, folder: string): Promise<void> {
  await migrate(db, { migrationsFolder: folder });
}

export interface NewWorkspace {
  id: string;
  name: string;
  now: number;
}

export async function ensureWorkspace(db: Database, fresh: NewWorkspace): Promise<WorkspaceRow> {
  return db.transaction(
    async (tx) => {
      const [existing] = await tx
        .select()
        .from(workspaces)
        .orderBy(asc(workspaces.createdAt))
        .limit(1);
      if (existing) {
        return existing;
      }
      const [created] = await tx
        .insert(workspaces)
        .values({ id: fresh.id, name: fresh.name, createdAt: fresh.now, updatedAt: fresh.now })
        .returning();
      if (!created) {
        throw new Error("The workspace insert returned no row");
      }
      return created;
    },
    { behavior: "immediate" },
  );
}
