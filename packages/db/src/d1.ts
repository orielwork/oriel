import type { D1Database } from "@cloudflare/workers-types";
import type { Database } from "@db/database";
import * as schema from "@db/schema";
import { drizzle } from "drizzle-orm/d1";

export type { Database } from "@db/database";
export { createRepository } from "@db/repository";
export { ensureWorkspace, type NewWorkspace } from "@db/workspace";

export function createD1Database(binding: Pick<D1Database, "prepare" | "batch">): Database {
  return drizzle(binding as D1Database, { schema }) as unknown as Database;
}
