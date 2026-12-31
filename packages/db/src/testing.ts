import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import type { D1Database } from "@cloudflare/workers-types";
import { createDatabase } from "@db/client";
import { createD1Database } from "@db/d1";
import type { Database } from "@db/database";
import { workspaces } from "@db/schema";
import { MIGRATIONS_FOLDER, migrateDatabase } from "@db/setup";
import { createClient } from "@libsql/client";
import { convertV4MiniflareOptions, Miniflare } from "miniflare";

let d1: Promise<Database> | undefined;

async function startD1(): Promise<Database> {
  const miniflare = new Miniflare(
    convertV4MiniflareOptions({
      modules: true,
      script: "export default {}",
      compatibilityDate: "2026-12-01",
      d1Databases: ["DB"],
    }),
  );
  const binding = (await miniflare.getD1Database("DB")) as unknown as D1Database;
  const files = readdirSync(MIGRATIONS_FOLDER).filter((name) => name.endsWith(".sql"));
  for (const file of files.sort()) {
    const statements = readFileSync(join(MIGRATIONS_FOLDER, file), "utf8")
      .split("--> statement-breakpoint")
      .map((statement) => binding.prepare(statement));
    await binding.batch(statements);
  }
  return createD1Database(binding);
}

// Starting D1 takes seconds, so a file shares one database and empties it: every table hangs off
// the workspace.
async function emptyD1(): Promise<Database> {
  d1 ??= startD1();
  const db = await d1;
  await db.delete(workspaces);
  return db;
}

export async function emptyDatabase(): Promise<Database> {
  if (process.env.ORIEL_TEST_DRIVER === "d1") {
    return emptyD1();
  }
  const db = await createDatabase(createClient({ url: ":memory:" }));
  await migrateDatabase(db, MIGRATIONS_FOLDER);
  return db;
}
