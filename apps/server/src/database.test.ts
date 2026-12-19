import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { MIGRATIONS_FOLDER } from "@oriel/db";
import { migrationsFolder } from "@server/database";
import { describe, expect, it } from "vitest";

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
