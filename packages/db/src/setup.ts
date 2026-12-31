import { fileURLToPath } from "node:url";
import type { Database } from "@db/database";
import type { LibSQLDatabase } from "drizzle-orm/libsql";
import { migrate } from "drizzle-orm/libsql/migrator";

export const MIGRATIONS_FOLDER = fileURLToPath(new URL("../drizzle", import.meta.url));

// Drizzle reads the journal before it applies anything, so two starts can both pick the same
// pending migration and the slower one fails on the tables the faster one just created.
// Reading the journal again settles it: whatever is still pending then is a real failure.
export async function migrateDatabase(db: Database, folder: string): Promise<void> {
  const libsql = db as unknown as LibSQLDatabase;
  try {
    await migrate(libsql, { migrationsFolder: folder });
  } catch {
    await migrate(libsql, { migrationsFolder: folder });
  }
}
