import { randomUUID } from "node:crypto";
import { mkdir, readdir, rename, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { gunzipSync, gzipSync } from "node:zlib";
import { Decrypter, Encrypter, generateX25519Identity, identityToRecipient } from "age-encryption";

export class BackupError extends Error {}

const DAY_MS = 86_400_000;

export async function newKeys(): Promise<{ privateKey: string; publicKey: string }> {
  // Any version of the age program opens these. The newer post-quantum keys need a recent one.
  const privateKey = await generateX25519Identity();
  return { privateKey, publicKey: await identityToRecipient(privateKey) };
}

export async function seal(data: Uint8Array, publicKey: string): Promise<Uint8Array> {
  const encrypter = new Encrypter();
  try {
    encrypter.addRecipient(publicKey);
  } catch {
    throw new BackupError("ORIEL_BACKUP_KEY is not a public key. It starts with age1.");
  }
  return await encrypter.encrypt(gzipSync(data));
}

export async function unseal(sealed: Uint8Array, privateKey: string): Promise<Uint8Array> {
  const decrypter = new Decrypter();
  try {
    decrypter.addIdentity(privateKey);
  } catch {
    throw new BackupError("That is not a private key. It starts with AGE-SECRET-KEY-.");
  }
  try {
    return gunzipSync(await decrypter.decrypt(sealed));
  } catch {
    throw new BackupError("The backup did not open. The key is the wrong one, or it is damaged.");
  }
}

export function backupName(at: Date, version: string, kind: "db" | "sql"): string {
  const [day = "", time = ""] = at.toISOString().split("T");
  const label = version === "" ? "" : `-${version}`;
  return `oriel-${day}-${time.slice(0, 8).replaceAll(":", "")}${label}.${kind}.gz.age`;
}

export function staleBackups(names: readonly string[], now: Date, keepDays: number): string[] {
  const oldest = now.getTime() - keepDays * DAY_MS;
  return names.filter((name) => {
    const made = /^oriel-(\d{4}-\d{2}-\d{2})-(\d{2})(\d{2})(\d{2}).*\.age$/.exec(name);
    if (made === null) {
      return false;
    }
    const [, day, hours, minutes, seconds] = made;
    return Date.parse(`${day}T${hours}:${minutes}:${seconds}Z`) < oldest;
  });
}

export interface BackupSettings {
  publicKey: string;
  keepDays: number;
}

export function readSettings(env: Record<string, string | undefined>): BackupSettings {
  const publicKey = env.ORIEL_BACKUP_KEY?.trim() ?? "";
  if (publicKey === "") {
    throw new BackupError(
      "Set ORIEL_BACKUP_KEY in .env to your public key. The keys command makes a pair.",
    );
  }
  if (publicKey.startsWith("AGE-SECRET-KEY-")) {
    throw new BackupError(
      "ORIEL_BACKUP_KEY holds the private key. Take it out, and use the public one.",
    );
  }
  const keepDays = Number(env.ORIEL_BACKUP_KEEP_DAYS ?? 30);
  if (!Number.isInteger(keepDays) || keepDays < 1) {
    throw new BackupError("ORIEL_BACKUP_KEEP_DAYS must be a whole number of days, 1 or more.");
  }
  return { publicKey, keepDays };
}

/** Saves a complete backup or nothing, and only then deletes the ones past their time. */
export async function saveBackup(
  folder: string,
  name: string,
  data: Uint8Array,
  { publicKey, keepDays }: BackupSettings,
  now: Date,
): Promise<string> {
  const sealed = await seal(data, publicKey);
  await mkdir(folder, { recursive: true, mode: 0o700 });
  const path = join(folder, name);
  const partial = `${path}.${randomUUID()}.partial`;
  try {
    // Readable, because a copy brought into a container arrives owned by root. It is encrypted, and
    // the folder is not open to others.
    await writeFile(partial, sealed, { mode: 0o644 });
    await rename(partial, path);
  } catch (error) {
    await rm(partial, { force: true });
    throw error;
  }
  for (const stale of staleBackups(await readdir(folder), now, keepDays)) {
    await rm(join(folder, stale), { force: true });
  }
  return path;
}

/** Renames every file, or puts back the ones it had renamed when one of them fails. */
export async function moveTogether(moves: readonly (readonly [string, string])[]): Promise<void> {
  const done: (readonly [string, string])[] = [];
  try {
    for (const move of moves) {
      await rename(...move);
      done.unshift(move);
    }
  } catch (error) {
    for (const [from, to] of done) {
      await rename(to, from);
    }
    throw error;
  }
}

/** Reads the private key without showing it, or from a pipe when nobody is at the keyboard. */
export async function askPrivateKey(): Promise<string> {
  const { stdin, stderr } = process;
  const typing = stdin.isTTY === true;
  if (typing) {
    stderr.write("Paste the private key and press Enter. It will not show: ");
    stdin.setRawMode(true);
  }
  stdin.setEncoding("utf8");
  let text = "";
  try {
    for await (const chunk of stdin) {
      text += chunk;
      if (text.includes("\u0003")) {
        throw new BackupError("Stopped.");
      }
      if (/[\r\n]/.test(text.trimStart())) {
        break;
      }
    }
  } finally {
    if (typing) {
      stdin.setRawMode(false);
      stderr.write("\n");
    }
  }
  return text.trim().split(/\s/)[0] ?? "";
}

export async function printKeys(): Promise<void> {
  const { privateKey, publicKey } = await newKeys();
  console.log(`Private key, for your password manager and nowhere else:\n\n  ${privateKey}\n`);
  console.log(`Public key, for .env:\n\n  ORIEL_BACKUP_KEY=${publicKey}\n`);
  console.log("The private key opens your backups. If you lose it, nobody can open them.");
}

export async function run(main: () => Promise<void>): Promise<void> {
  try {
    await main();
  } catch (error) {
    if (!(error instanceof BackupError)) {
      throw error;
    }
    console.error(error.message);
    process.exitCode = 1;
  }
  // A terminal that was asked for a key is otherwise still being read, which holds the process.
  process.stdin.destroy();
}
