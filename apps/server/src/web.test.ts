import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { serveWeb } from "./web";

let parent: string;
let root: string;

beforeEach(async () => {
  parent = await mkdtemp(join(tmpdir(), "oriel-web-"));
  root = join(parent, "web");
  await mkdir(join(root, "assets"), { recursive: true });
  await writeFile(join(parent, "secret.txt"), "not for the client");
  await writeFile(join(root, "index.html"), "<!doctype html><title>Oriel</title>");
  await writeFile(join(root, "assets", "app.js"), "console.log('oriel')");
});

afterEach(async () => {
  await rm(parent, { recursive: true, force: true });
});

const get = (path: string, method = "GET") =>
  serveWeb(new Request(`http://localhost${path}`, { method }), root);

describe("serveWeb", () => {
  it("serves the index for the root and for deep links", async () => {
    for (const path of ["/", "/today", "/settings"]) {
      const response = await get(path);
      expect(response?.status).toBe(200);
      expect(await response?.text()).toContain("Oriel");
    }
  });

  it("serves hashed assets with a long cache", async () => {
    const response = await get("/assets/app.js");
    expect(response?.status).toBe(200);
    expect(response?.headers.get("content-type")).toContain("text/javascript");
    expect(response?.headers.get("cache-control")).toContain("immutable");
  });

  it("answers a missing asset with 404 instead of the index", async () => {
    const response = await get("/assets/missing.js");
    expect(response?.status).toBe(404);
  });

  it("leaves the API to the app", async () => {
    expect(await get("/v1/workspace")).toBeNull();
    expect(
      await serveWeb(new Request("http://localhost/v1/items", { method: "POST" }), root),
    ).toBeNull();
  });

  it("does not serve a file that exists outside the web root", async () => {
    const response = await get("/..%2Fsecret.txt");

    expect(response?.status).toBe(404);
    expect(await response?.text()).not.toContain("not for the client");
  });

  it("skips the static handler when there is no web build", async () => {
    const empty = await mkdtemp(join(tmpdir(), "oriel-empty-"));
    try {
      expect(await serveWeb(new Request("http://localhost/"), empty)).toBeNull();
    } finally {
      await rm(empty, { recursive: true, force: true });
    }
  });
});
