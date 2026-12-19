import { fileURLToPath } from "node:url";
import type { Database } from "@db/client";
import { workspaces } from "@db/schema";
import type { Workspace } from "@oriel/core";
import { asc } from "drizzle-orm";
import { migrate } from "drizzle-orm/libsql/migrator";

export const MIGRATIONS_FOLDER = fileURLToPath(new URL("../drizzle", import.meta.url));

// Drizzle reads the journal before it applies anything, so two starts can both pick the same
// pending migration and the slower one fails on the tables the faster one just created.
// Reading the journal again settles it: whatever is still pending then is a real failure.
export async function migrateDatabase(db: Database, folder: string): Promise<void> {
  try {
    await migrate(db, { migrationsFolder: folder });
  } catch {
    await migrate(db, { migrationsFolder: folder });
  }
}

export interface NewWorkspace {
  id: string;
  name: string;
  now: number;
}

export async function ensureWorkspace(db: Database, fresh: NewWorkspace): Promise<Workspace> {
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
