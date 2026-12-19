import { existsSync, mkdirSync } from "node:fs";
import { dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { type Client, createClient } from "@libsql/client";
import { MIGRATIONS_FOLDER } from "@oriel/db";
import type { Config } from "@server/config";

export function ensureDatabaseDirectory(url: string): void {
  if (url.startsWith("file:")) {
    mkdirSync(dirname(url.slice("file:".length)), { recursive: true });
  }
}

export function createDatabaseClient(config: Config["database"]): Client {
  return createClient({
    url: config.url,
    ...(config.authToken ? { authToken: config.authToken } : {}),
  });
}

// Bundling points every import.meta.url at the bundle, so packages/db's own path only holds
// when running from source; `pnpm build` copies the folder beside the bundle for that case.
export function migrationsFolder(besideEntry = new URL("./drizzle", import.meta.url)): string {
  const bundled = fileURLToPath(besideEntry);
  return existsSync(bundled) ? bundled : MIGRATIONS_FOLDER;
}
