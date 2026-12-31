import type * as schema from "@db/schema";
import type { LibSQLDatabase } from "drizzle-orm/libsql";
import type { BaseSQLiteDatabase } from "drizzle-orm/sqlite-core";

// What both drivers can do. Interactive transactions are missing on purpose: D1 has none, so a
// write that needs to be all or nothing goes through `atomically`.
export type Database = Omit<
  BaseSQLiteDatabase<"async", unknown, typeof schema>,
  "transaction" | "batch"
> &
  Pick<LibSQLDatabase<typeof schema>, "batch">;
