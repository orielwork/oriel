import { type ChildProcess, execFileSync, spawn } from "node:child_process";
import { once } from "node:events";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { homedir, tmpdir } from "node:os";
import { basename, dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import {
  askPrivateKey,
  BackupError,
  backupName,
  printKeys,
  readSettings,
  run,
  saveBackup,
  unseal,
} from "@oriel/backup";

const worker = join(dirname(fileURLToPath(import.meta.url)), "..");
const folder = process.env.ORIEL_BACKUP_DIR?.trim() || join(homedir(), "oriel-backups");

async function exported(): Promise<Uint8Array> {
  const work = await mkdtemp(join(tmpdir(), "oriel-"));
  let wrangler: ChildProcess | undefined;
  let stopped = false;
  // Stopping here rather than at once, because the export is not encrypted and has to go first.
  const stop = () => {
    stopped = true;
    wrangler?.kill();
  };
  process.on("SIGINT", stop);
  process.on("SIGTERM", stop);
  try {
    const output = join(work, "export.sql");
    const program = join(
      dirname(createRequire(import.meta.url).resolve("wrangler")),
      "../bin/wrangler.js",
    );
    // wrangler prints a link that downloads the unencrypted export without signing in, and this
    // output usually ends up in a log, so what it says is kept back unless it fails.
    wrangler = spawn(
      process.execPath,
      [program, "d1", "export", "DB", "--remote", "--no-schema", "--output", output],
      {
        cwd: worker,
        stdio: ["inherit", "pipe", "pipe"],
        // Its own log would hold that link too, so the log goes with the folder.
        env: { ...process.env, WRANGLER_LOG_PATH: join(work, "logs") },
      },
    );
    let said = "";
    for (const stream of [wrangler.stdout, wrangler.stderr]) {
      stream?.setEncoding("utf8").on("data", (text: string) => {
        said += text;
      });
    }
    const [code] = await once(wrangler, "close");
    if (stopped) {
      throw new BackupError("Stopped. Nothing was saved.");
    }
    if (code !== 0) {
      const safe = said.replace(/https?:\/\/\S+/g, "<link removed>").trim();
      throw new BackupError(`The export failed.\n${safe}`);
    }
    const data = await readFile(output);
    if (!data.includes('INSERT INTO "workspaces"')) {
      throw new BackupError("The export is empty.");
    }
    return data;
  } finally {
    await rm(work, { recursive: true, force: true });
    process.off("SIGINT", stop);
    process.off("SIGTERM", stop);
  }
}

async function make(): Promise<void> {
  const settings = readSettings(process.env);
  const version = execFileSync("git", ["rev-parse", "--short", "HEAD"], {
    cwd: worker,
    encoding: "utf8",
  }).trim();
  const now = new Date();
  const name = backupName(now, version, "sql");
  console.log(`Saved ${await saveBackup(folder, name, await exported(), settings, now)}`);
}

async function open(name: string | undefined): Promise<void> {
  if (name === undefined) {
    throw new BackupError("Say which backup, by its file name.");
  }
  const sealed = await readFile(join(folder, basename(name))).catch(() => {
    throw new BackupError(`There is no ${basename(name)} in ${folder}.`);
  });
  const path = join(folder, "restore.sql");
  const data = await unseal(sealed, await askPrivateKey());
  // A file that is already there would keep the permissions it has.
  await rm(path, { force: true });
  await writeFile(path, data, { mode: 0o600, flag: "wx" });
  console.log(`Opened as ${path}. It is not encrypted, so delete it when you are done.`);
}

await run(async () => {
  const [command = "make", name] = process.argv.slice(2);
  switch (command) {
    case "keys":
      return await printKeys();
    case "make":
      return await make();
    case "open":
      return await open(name);
    default:
      throw new BackupError("Use one of: keys, make, open <name>.");
  }
});
