import { Database } from "bun:sqlite";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import {
  askPrivateKey,
  BackupError,
  backupName,
  moveTogether,
  printKeys,
  readSettings,
  run,
  saveBackup,
  unseal,
} from "@oriel/backup";
import { ConfigError, readConfig } from "@server/config";
import { version } from "../package.json";

const COUNTED = ["captures", "tasks", "steps", "sessions"];

function locations(): { database: string; folder: string } {
  try {
    const { database, dataDir } = readConfig(process.env);
    if (!database.url.startsWith("file:")) {
      throw new BackupError(
        "The database is hosted somewhere else, so use that service's own backups.",
      );
    }
    return { database: database.url.slice("file:".length), folder: join(dataDir, "backups") };
  } catch (error) {
    throw error instanceof ConfigError ? new BackupError(error.message) : error;
  }
}

// Reading through SQLite takes in what is still in the write-ahead log, which copying the file
// would miss.
function snapshot(path: string): Uint8Array {
  const db = new Database(path, { readwrite: true, create: false });
  try {
    db.run("PRAGMA busy_timeout = 10000");
    if (db.query("SELECT id FROM workspaces").get() === null) {
      throw new BackupError("The database holds no workspace, so there is nothing to back up.");
    }
    return db.serialize();
  } finally {
    db.close();
  }
}

async function make(): Promise<void> {
  const settings = readSettings(process.env);
  const { database, folder } = locations();
  const now = new Date();
  const name = backupName(now, `v${version}`, "db");
  await saveBackup(folder, name, snapshot(database), settings, now);
  console.log(`Saved ${name}`);
}

// What was opened is not encrypted, and has a folder to itself.
async function discard(path: string): Promise<void> {
  await rm(dirname(path), { recursive: true, force: true });
}

/** Opens a backup into a file of its own and reads it through, so a bad one is never put in use. */
async function opened(name: string | undefined, folder: string): Promise<string> {
  if (name === undefined) {
    throw new BackupError("Say which backup, by its file name.");
  }
  const from = resolve(folder, name);
  let sealed: Uint8Array;
  try {
    sealed = await readFile(from);
  } catch {
    throw new BackupError(`Could not read ${from}.`);
  }
  const data = await unseal(sealed, await askPrivateKey());
  const path = join(await mkdtemp(join(tmpdir(), "oriel-")), "check.db");
  await writeFile(path, data, { mode: 0o600 });

  let db: Database | undefined;
  try {
    db = new Database(path);
    const check = db.query("PRAGMA integrity_check").get() as { integrity_check: string };
    if (check.integrity_check !== "ok") {
      throw new BackupError(`The database in it is damaged: ${check.integrity_check}`);
    }
    for (const table of COUNTED) {
      const { n } = db.query(`SELECT count(*) AS n FROM ${table}`).get() as { n: number };
      console.log(`${table}: ${n}`);
    }
  } catch (error) {
    await discard(path);
    throw error;
  } finally {
    db?.close();
  }
  return path;
}

async function restore(name: string | undefined): Promise<void> {
  const { database, folder } = locations();
  const path = await opened(name, folder);
  const partial = `${database}.partial`;
  await writeFile(partial, await readFile(path), { mode: 0o600 });
  await discard(path);

  // Moved without being opened, because a damaged database is a reason to restore.
  const suffix = `.before-restore-${Date.now()}`;
  const moves: [string, string][] = [];
  for (const part of ["", "-wal", "-shm"]) {
    if (await Bun.file(`${database}${part}`).exists()) {
      moves.push([`${database}${part}`, `${database}${suffix}${part}`]);
    }
  }
  try {
    await moveTogether([...moves, [partial, database]]);
  } catch (error) {
    await rm(partial, { force: true });
    throw error;
  }
  console.log(`What was there before is kept beside it, with ${suffix} in its name.`);
  console.log("Restored. Start Oriel again.");
}

await run(async () => {
  const [command = "make", name] = process.argv.slice(2);
  switch (command) {
    case "keys":
      return await printKeys();
    case "make":
      return await make();
    case "check":
      await discard(await opened(name, locations().folder));
      console.log("The backup is good.");
      return;
    case "restore":
      return await restore(name);
    default:
      throw new BackupError("Use one of: keys, make, check <name>, restore <name>.");
  }
});
