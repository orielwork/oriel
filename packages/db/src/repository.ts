import type { Database } from "@db/client";
import { workspaces } from "@db/schema";
import type { Repository } from "@oriel/core";
import { eq } from "drizzle-orm";

export function createRepository(db: Database): Repository {
  return {
    async workspace(id) {
      const [row] = await db.select().from(workspaces).where(eq(workspaces.id, id));
      return row ?? null;
    },

    async updateWorkspace(id, changes, at) {
      const [row] = await db
        .update(workspaces)
        .set({ ...changes, updatedAt: at })
        .where(eq(workspaces.id, id))
        .returning();
      return row ?? null;
    },
  };
}
