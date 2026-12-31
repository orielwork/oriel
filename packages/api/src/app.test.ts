import { createApp } from "@api/app";
import { authorized, TEST_NOW, testAdapters } from "@api/testing";
import type { Adapters } from "@oriel/core";
import { beforeEach, describe, expect, it, vi } from "vitest";

let adapters: Adapters;

beforeEach(async () => {
  adapters = await testAdapters();
});

const connInfo = (address: string) => () => ({ remote: { address } });

describe("createApp", () => {
  it("serves health without a token", async () => {
    const res = await createApp(adapters).request("/v1/health");

    expect(res.status).toBe(200);
    await expect(res.json()).resolves.toEqual({ status: "ok", time: TEST_NOW });
  });

  it("serves the OpenAPI document without a token", async () => {
    const res = await createApp(adapters).request("/v1/openapi.json");
    const doc = (await res.json()) as {
      info: { title: string };
      paths: Record<string, { get?: { security?: unknown[] } }>;
    };

    expect(res.status).toBe(200);
    expect(doc.info.title).toBe("Oriel");
    expect(doc.paths["/v1/health"]?.get?.security).toEqual([]);
    expect(doc.paths["/v1/openapi.json"]?.get?.security).toEqual([]);
  });

  it("answers an unknown route with a problem document", async () => {
    const res = await createApp(adapters).request("/v1/nope", authorized());

    expect(res.status).toBe(404);
    expect(res.headers.get("content-type")).toContain("application/problem+json");
    await expect(res.json()).resolves.toMatchObject({
      status: 404,
      instance: "/v1/nope",
    });
  });

  it("echoes a request id", async () => {
    const res = await createApp(adapters).request("/v1/health");

    expect(res.headers.get("x-request-id")).toBeTruthy();
  });

  it("refuses a request from an address outside the allow list", async () => {
    const app = createApp(adapters, {
      getConnInfo: connInfo("10.0.0.9"),
      allowedIps: ["192.168.0.0/16"],
    });

    const res = await app.request("/v1/health");

    expect(res.status).toBe(403);
    expect(res.headers.get("content-type")).toContain("application/problem+json");
  });

  it("allows an address inside the allow list", async () => {
    const app = createApp(adapters, {
      getConnInfo: connInfo("192.168.1.4"),
      allowedIps: ["192.168.0.0/16"],
    });

    const res = await app.request("/v1/health");

    expect(res.status).toBe(200);
  });

  it("reads the client address from X-Forwarded-For when a proxy is trusted", async () => {
    const app = createApp(adapters, {
      getConnInfo: connInfo("10.0.0.1"),
      trustedProxyHops: 1,
      allowedIps: ["203.0.113.5"],
    });

    const allowed = await app.request("/v1/health", {
      headers: { "x-forwarded-for": "203.0.113.5" },
    });
    const spoofed = await app.request("/v1/health", {
      headers: { "x-forwarded-for": "203.0.113.5, 198.51.100.7" },
    });

    expect(allowed.status).toBe(200);
    expect(spoofed.status).toBe(403);
  });

  it("limits requests per window and says when to retry", async () => {
    const app = createApp(adapters, {
      getConnInfo: connInfo("198.51.100.1"),
      rateLimit: { requests: 2, windowSeconds: 60 },
    });

    const statuses: number[] = [];
    for (let attempt = 0; attempt < 3; attempt += 1) {
      statuses.push((await app.request("/v1/health")).status);
    }
    const limited = await app.request("/v1/health");

    expect(statuses).toEqual([200, 200, 429]);
    expect(limited.headers.get("retry-after")).toBeTruthy();
    await expect(limited.json()).resolves.toMatchObject({ status: 429 });
  });

  it("rejects a body over the limit", async () => {
    const app = createApp(adapters, { bodyLimitBytes: 16 });

    const res = await app.request("/v1/health", {
      method: "POST",
      body: "x".repeat(64),
    });

    expect(res.status).toBe(413);
  });

  it("cleans up before an ordinary request", async () => {
    const cleanup = vi.fn(adapters.repo.cleanup);
    const app = createApp({ ...adapters, repo: { ...adapters.repo, cleanup } });

    await app.request("/v1/tasks", authorized());

    expect(cleanup).toHaveBeenCalledTimes(1);
  });

  it("leaves the clean-up alone where something else runs it", async () => {
    const cleanup = vi.fn(adapters.repo.cleanup);
    const app = createApp(
      { ...adapters, repo: { ...adapters.repo, cleanup } },
      { cleanUpOnRequest: false },
    );

    const res = await app.request("/v1/workspace", authorized());

    expect(res.status).toBe(200);
    expect(cleanup).not.toHaveBeenCalled();
  });

  it("answers 429 to an address the platform's limiter refuses, before checking the token", async () => {
    const seen: string[] = [];
    const app = createApp(adapters, {
      getConnInfo: () => ({ remote: { address: "203.0.113.9" } }),
      allowRequest: async (address) => {
        seen.push(address);
        return false;
      },
    });

    const res = await app.request("/v1/workspace");

    expect(res.status).toBe(429);
    expect(res.headers.get("retry-after")).toBe("60");
    expect(res.headers.get("content-type")).toContain("application/problem+json");
    expect(seen).toEqual(["203.0.113.9"]);
  });

  it("does not clean up before reading the day, which promises to write nothing", async () => {
    const cleanup = vi.fn(adapters.repo.cleanup);
    const app = createApp({ ...adapters, repo: { ...adapters.repo, cleanup } });

    const res = await app.request("/v1/close", authorized());

    expect(res.status).toBe(200);
    expect(cleanup).not.toHaveBeenCalled();
  });
});

describe("createApp with a static handler", () => {
  const shell = () => Promise.resolve(new Response("<!doctype html>", { status: 200 }));

  it("serves a static response without a token", async () => {
    const app = createApp(adapters, { serveStatic: shell });

    const res = await app.request("/");

    expect(res.status).toBe(200);
    await expect(res.text()).resolves.toContain("<!doctype html>");
  });

  it("refuses a static response from an address outside the allow list", async () => {
    const app = createApp(adapters, {
      serveStatic: shell,
      getConnInfo: connInfo("10.0.0.9"),
      allowedIps: ["192.168.0.0/16"],
    });

    const res = await app.request("/");

    expect(res.status).toBe(403);
  });

  it("leaves the API to the routes when the handler declines", async () => {
    const app = createApp(adapters, { serveStatic: () => Promise.resolve(null) });

    const res = await app.request("/v1/health");

    expect(res.status).toBe(200);
  });

  it("keeps the API behind the token even with a static handler", async () => {
    const app = createApp(adapters, { serveStatic: () => Promise.resolve(null) });

    const res = await app.request("/v1/workspace");

    expect(res.status).toBe(401);
  });
});
