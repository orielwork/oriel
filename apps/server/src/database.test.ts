import { spawn } from "node:child_process";
import { once } from "node:events";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { MIGRATIONS_FOLDER } from "@oriel/db";
import { createDatabaseClient, migrationsFolder } from "@server/database";
import { describe, expect, it } from "vitest";

describe("createDatabaseClient", () => {
  it("waits for another process to let go of the file, then writes", async () => {
    const path = join(mkdtempSync(join(tmpdir(), "oriel-busy-")), "oriel.db");
    const client = createDatabaseClient({ url: `file:${path}` });
    await client.execute("create table notes (text text)");

    const holder = spawn(process.execPath, [
      "-e",
      `const { DatabaseSync } = require("node:sqlite");
       const db = new DatabaseSync(process.argv[1]);
       db.exec("BEGIN IMMEDIATE");
       console.log("locked");
       setTimeout(() => { db.exec("COMMIT"); db.close(); }, 300);`,
      path,
    ]);
    const released = once(holder, "exit");
    await once(holder.stdout, "data");

    await client.execute("insert into notes values ('kept')");
    await released;
    const { rows } = await client.execute("select text from notes");
    client.close();

    expect(rows.map((row) => row.text)).toEqual(["kept"]);
  });
});

describe("migrationsFolder", () => {
  it("uses the folder beside the bundle when the build put one there", () => {
    const besideBundle = mkdtempSync(join(tmpdir(), "oriel-drizzle-"));

    expect(migrationsFolder(pathToFileURL(besideBundle))).toBe(besideBundle);
  });

  it("falls back to packages/db when running from source", () => {
    const missing = pathToFileURL(join(tmpdir(), "oriel-no-such-folder"));

    expect(migrationsFolder(missing)).toBe(MIGRATIONS_FOLDER);
  });
});
