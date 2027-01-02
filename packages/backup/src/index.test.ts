import { mkdtemp, readdir, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
  backupName,
  moveTogether,
  newKeys,
  readSettings,
  saveBackup,
  seal,
  staleBackups,
  unseal,
} from "./index";

const NOW = new Date("2027-01-02T03:15:09Z");
const bytes = (text: string) => new TextEncoder().encode(text);

describe("a sealed backup", () => {
  it("opens with its own key and no other", async () => {
    const [mine, other] = [await newKeys(), await newKeys()];
    const sealed = await seal(bytes("kept"), mine.publicKey);

    expect(Buffer.from(sealed).includes("kept")).toBe(false);
    expect(Buffer.from(await unseal(sealed, mine.privateKey)).toString()).toBe("kept");
    await expect(unseal(sealed, other.privateKey)).rejects.toThrow("did not open");
  });

  it("does not open once it is damaged", async () => {
    const { privateKey, publicKey } = await newKeys();
    const sealed = await seal(bytes("kept"), publicKey);

    await expect(unseal(sealed.slice(0, -4), privateKey)).rejects.toThrow("did not open");
  });
});

describe("the settings", () => {
  it("refuses to run without a public key, or with the private one", async () => {
    const { privateKey } = await newKeys();

    expect(() => readSettings({})).toThrow("Set ORIEL_BACKUP_KEY");
    expect(() => readSettings({ ORIEL_BACKUP_KEY: privateKey })).toThrow("Take it out");
  });

  it("keeps backups for thirty days unless told otherwise", () => {
    expect(readSettings({ ORIEL_BACKUP_KEY: "age1x" }).keepDays).toBe(30);
    expect(() => readSettings({ ORIEL_BACKUP_KEY: "age1x", ORIEL_BACKUP_KEEP_DAYS: "0" })).toThrow(
      "1 or more",
    );
  });
});

describe("saving a backup", () => {
  let folder: string;
  beforeEach(async () => {
    folder = await mkdtemp(join(tmpdir(), "oriel-backup-"));
  });
  afterEach(() => rm(folder, { recursive: true }));

  it("is named after when it was made and the version that made it", () => {
    expect(backupName(NOW, "v0.1.1", "db")).toBe("oriel-2027-01-02-031509-v0.1.1.db.gz.age");
    expect(backupName(NOW, "", "sql")).toBe("oriel-2027-01-02-031509.sql.gz.age");
  });

  it("deletes only backups past their time", async () => {
    const old = "oriel-2026-12-01-031500-v0.1.1.db.gz.age";
    const recent = "oriel-2026-12-30-031500-v0.1.1.db.gz.age";
    for (const name of [old, recent, "key.pub", "oriel-notes.txt"]) {
      await writeFile(join(folder, name), "");
    }
    const { privateKey, publicKey } = await newKeys();
    const name = backupName(NOW, "v0.1.1", "db");

    const path = await saveBackup(folder, name, bytes("kept"), { publicKey, keepDays: 30 }, NOW);

    expect((await readdir(folder)).sort()).toEqual(
      ["key.pub", "oriel-notes.txt", recent, name].sort(),
    );
    expect(Buffer.from(await unseal(await readFile(path), privateKey)).toString()).toBe("kept");
  });

  it("saves nothing and deletes nothing when the key is wrong", async () => {
    const old = "oriel-2026-12-01-031500.db.gz.age";
    await writeFile(join(folder, old), "");

    await expect(
      saveBackup(folder, "new", bytes("kept"), { publicKey: "age1nope", keepDays: 30 }, NOW),
    ).rejects.toThrow("not a public key");
    expect(await readdir(folder)).toEqual([old]);
    expect(staleBackups([old], NOW, 30)).toEqual([old]);
  });

  it("keeps two saves of the same name apart", async () => {
    const { privateKey, publicKey } = await newKeys();
    const settings = { publicKey, keepDays: 30 };

    const [path] = await Promise.all([
      saveBackup(folder, "same", bytes("kept"), settings, NOW),
      saveBackup(folder, "same", bytes("kept"), settings, NOW),
    ]);

    expect(await readdir(folder)).toEqual(["same"]);
    expect(Buffer.from(await unseal(await readFile(path), privateKey)).toString()).toBe("kept");
  });

  it("puts back what it moved when a later move fails", async () => {
    const at = (name: string) => join(folder, name);
    await writeFile(at("db"), "old");
    await writeFile(at("db-wal"), "log");

    await expect(
      moveTogether([
        [at("db"), at("db.before")],
        [at("db-wal"), at("db.before-wal")],
        [at("missing"), at("db")],
      ]),
    ).rejects.toThrow("ENOENT");

    expect((await readdir(folder)).sort()).toEqual(["db", "db-wal"]);
    expect(await readFile(at("db"), "utf8")).toBe("old");
  });
});
