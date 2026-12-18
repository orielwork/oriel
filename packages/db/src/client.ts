import * as schema from "@db/schema";
import type { Client } from "@libsql/client";
import { drizzle } from "drizzle-orm/libsql";

export function createDatabase(client: Client) {
  return drizzle(client, { schema });
}

export type Database = ReturnType<typeof createDatabase>;
