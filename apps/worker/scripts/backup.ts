import { execFileSync, spawnSync } from "node:child_process";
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
  try {
    const output = join(work, "export.sql");
    const wrangler = join(
      dirname(createRequire(import.meta.url).resolve("wrangler")),
      "../bin/wrangler.js",
    );
    // wrangler prints a link that downloads the unencrypted export without signing in, and this
    // output usually ends up in a log, so what it says is kept back unless it fails.
    const answer = spawnSync(
      process.execPath,
      [wrangler, "d1", "export", "DB", "--remote", "--no-schema", "--output", output],
      {
        cwd: worker,
        encoding: "utf8",
        stdio: ["inherit", "pipe", "pipe"],
        // Its own log would hold that link too, so the log goes with the folder.
        env: { ...process.env, WRANGLER_LOG_PATH: join(work, "logs") },
      },
    );
    if (answer.status !== 0) {
      const said = `${answer.stdout}\n${answer.stderr}`.replace(
        /https?:\/\/\S+/g,
        "<link removed>",
      );
      throw new BackupError(`The export failed.\n${said.trim()}`);
    }
    const data = await readFile(output);
    if (!data.includes('INSERT INTO "workspaces"')) {
      throw new BackupError("The export is empty.");
    }
    return data;
  } finally {
    await rm(work, { recursive: true, force: true });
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
  await writeFile(path, await unseal(sealed, await askPrivateKey()), { mode: 0o600 });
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
