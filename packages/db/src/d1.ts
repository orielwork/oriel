import type { D1Database } from "@cloudflare/workers-types";
import type { Database } from "@db/database";
import * as schema from "@db/schema";
import { drizzle } from "drizzle-orm/d1";

export type { Database } from "@db/database";
export { createRepository } from "@db/repository";
export { ensureWorkspace, type NewWorkspace } from "@db/workspace";

export function createD1Database(binding: D1Database): Database {
  return drizzle(binding, { schema }) as unknown as Database;
}
