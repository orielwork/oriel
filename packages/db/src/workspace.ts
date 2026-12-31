import type { Database } from "@db/database";
import { workspaces } from "@db/schema";
import type { Workspace } from "@oriel/core";
import { asc, getTableColumns, sql } from "drizzle-orm";

const { revision: _, ...columns } = getTableColumns(workspaces);

export const workspaceColumns = columns;

export interface NewWorkspace {
  id: string;
  name: string;
  now: number;
}

export async function ensureWorkspace(db: Database, fresh: NewWorkspace): Promise<Workspace> {
  const oldest = () =>
    db.select(workspaceColumns).from(workspaces).orderBy(asc(workspaces.createdAt)).limit(1);
  const [existing] = await oldest();
  if (existing) {
    return existing;
  }
  // Two starts can both find nothing, so the insert asks again as it writes.
  await db.run(sql`
    insert into workspaces (id, name, created_at, updated_at)
    select ${fresh.id}, ${fresh.name}, ${fresh.now}, ${fresh.now}
    where not exists (select 1 from workspaces)
  `);
  const [created] = await oldest();
  if (!created) {
    throw new Error("The workspace insert left no row");
  }
  return created;
}
