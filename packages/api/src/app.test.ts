import { createApp } from "@api/app";
import { type Adapters, fixedClock, nullLogger } from "@oriel/core";
import { describe, expect, it } from "vitest";

const NOW = 1_766_000_000_000;

const adapters: Adapters = {
  clock: fixedClock(NOW),
  ids: { next: () => "0193c0de-0000-7000-8000-000000000000" },
  logger: nullLogger,
};

const connInfo = (address: string) => () => ({ remote: { address } });

describe("createApp", () => {
  it("serves health without a token", async () => {
    const res = await createApp(adapters).request("/v1/health");

    expect(res.status).toBe(200);
    await expect(res.json()).resolves.toEqual({ status: "ok", time: NOW });
  });

  it("serves the OpenAPI document", async () => {
    const res = await createApp(adapters).request("/v1/openapi.json");
    const doc = (await res.json()) as {
      info: { title: string };
      paths: Record<string, unknown>;
    };

    expect(res.status).toBe(200);
    expect(doc.info.title).toBe("Oriel");
    expect(doc.paths).toHaveProperty("/v1/health");
  });

  it("answers an unknown route with a problem document", async () => {
    const res = await createApp(adapters).request("/v1/nope");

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
});
