import { fileURLToPath } from "node:url";
import type { Database } from "@db/database";
import { sql } from "drizzle-orm";
import type { LibSQLDatabase } from "drizzle-orm/libsql";
import { migrate } from "drizzle-orm/libsql/migrator";
import { readMigrationFiles } from "drizzle-orm/migrator";

export const MIGRATIONS_FOLDER = fileURLToPath(new URL("../drizzle", import.meta.url));

export class NewerDatabaseError extends Error {
  constructor() {
    super(
      "a newer version of Oriel has already updated this database. Run that version or a later one, or restore a backup made before the update.",
    );
    this.name = "NewerDatabaseError";
  }
}

// Drizzle skips migrations it does not recognise, so an older server would start and misread
// whatever the newer one changed.
async function refuseNewerDatabase(db: LibSQLDatabase, folder: string): Promise<void> {
  const known = Math.max(
    ...readMigrationFiles({ migrationsFolder: folder }).map((m) => m.folderMillis),
  );
  const [table] = await db.all(
    sql`select 1 from sqlite_master where type = 'table' and name = '__drizzle_migrations'`,
  );
  if (table === undefined) {
    return;
  }
  const [applied] = await db.all<{ newest: number | null }>(
    sql`select max(created_at) as newest from __drizzle_migrations`,
  );
  if (Number(applied?.newest ?? 0) > known) {
    throw new NewerDatabaseError();
  }
}

// Drizzle reads the journal before it applies anything, so two starts can both pick the same
// pending migration and the slower one fails on the tables the faster one just created.
// Reading the journal again settles it: whatever is still pending then is a real failure.
export async function migrateDatabase(db: Database, folder: string): Promise<void> {
  const libsql = db as unknown as LibSQLDatabase;
  await refuseNewerDatabase(libsql, folder);
  try {
    await migrate(libsql, { migrationsFolder: folder });
  } catch {
    await migrate(libsql, { migrationsFolder: folder });
  }
  // A newer server starting beside this one may have migrated since the first look.
  await refuseNewerDatabase(libsql, folder);
}
