import * as schema from "@db/schema";
import type { Client } from "@libsql/client";
import { drizzle } from "drizzle-orm/libsql";

// A pragma reaches only the connection that ran it, and the client pools its connections.
// libSQL turns foreign keys on for each one it opens; reading the value back makes a
// driver that doesn't fail at startup instead of silently skipping every delete rule.
export async function createDatabase(client: Client) {
  await client.execute("PRAGMA foreign_keys = ON");
  const { rows } = await client.execute("PRAGMA foreign_keys");
  if (Number(rows[0]?.[0]) !== 1) {
    throw new Error("The database refused to enforce foreign keys");
  }
  return drizzle(client, { schema });
}

export type Database = Awaited<ReturnType<typeof createDatabase>>;
