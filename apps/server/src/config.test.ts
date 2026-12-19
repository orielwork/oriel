import { resolve } from "node:path";
import { ConfigError, readConfig, resolveDatabaseUrl } from "@server/config";
import { describe, expect, it } from "vitest";

const minimal = { ORIEL_TOKEN: "secret" };

describe("readConfig", () => {
  it("fills in the documented defaults", () => {
    const config = readConfig(minimal);

    expect(config.database.url).toBe(`file:${resolve("./data", "oriel.db")}`);
    expect(config.log).toEqual({ level: "info", format: "json" });
    expect(config.server).toEqual({
      host: "127.0.0.1",
      port: 8787,
      idleTimeoutSeconds: 30,
      shutdownTimeoutMs: 10_000,
    });
    expect(config.http).toEqual({
      requestTimeoutMs: 30_000,
      bodyLimitBytes: 1_048_576,
      rateLimit: { requests: 600, windowSeconds: 60 },
      trustedProxyHops: 0,
      allowedIps: [],
      deniedIps: [],
    });
  });

  it("refuses to start without a token", () => {
    expect(() => readConfig({})).toThrow(ConfigError);
    expect(() => readConfig({ ORIEL_TOKEN: "  " })).toThrow(ConfigError);
  });

  it("refuses a token a bearer header cannot carry", () => {
    expect(() => readConfig({ ORIEL_TOKEN: "secret:123" })).toThrow(/ORIEL_TOKEN/);
    expect(() => readConfig({ ORIEL_TOKEN: "has space" })).toThrow(/ORIEL_TOKEN/);
    expect(() => readConfig({ ORIEL_TOKEN: "=secret" })).toThrow(/ORIEL_TOKEN/);
    expect(readConfig({ ORIEL_TOKEN: "a.b_c~d+e/f-" }).token).toBe("a.b_c~d+e/f-");
    expect(readConfig({ ORIEL_TOKEN: "secret=" }).token).toBe("secret=");
  });

  it("names the variable it rejected", () => {
    expect(() => readConfig({ ...minimal, ORIEL_PORT: "70000" })).toThrow(/ORIEL_PORT/);
    expect(() => readConfig({ ...minimal, ORIEL_LOG_LEVEL: "chatty" })).toThrow(/ORIEL_LOG_LEVEL/);
    expect(() => readConfig({ ...minimal, ORIEL_IDLE_TIMEOUT_SECONDS: "999" })).toThrow(
      /ORIEL_IDLE_TIMEOUT_SECONDS/,
    );
  });

  it("reads lists and disables the limiter at zero", () => {
    const config = readConfig({
      ...minimal,
      ORIEL_ALLOWED_IPS: "192.168.0.0/16, 10.0.0.1",
      ORIEL_DENIED_IPS: "",
      ORIEL_RATE_LIMIT_REQUESTS: "0",
    });

    expect(config.http.allowedIps).toEqual(["192.168.0.0/16", "10.0.0.1"]);
    expect(config.http.deniedIps).toEqual([]);
    expect(config.http.rateLimit.requests).toBe(0);
  });

  it("carries a hosted database URL and its auth token through", () => {
    const config = readConfig({
      ...minimal,
      ORIEL_DATABASE_URL: "libsql://oriel.turso.io",
      ORIEL_DATABASE_AUTH_TOKEN: "hosted-token",
    });

    expect(config.database).toEqual({
      url: "libsql://oriel.turso.io",
      authToken: "hosted-token",
    });
  });

  it("names the first workspace My Workspace unless told otherwise", () => {
    expect(readConfig(minimal).workspace).toEqual({ name: "My Workspace" });
    expect(readConfig({ ...minimal, ORIEL_WORKSPACE_NAME: " Home " }).workspace).toEqual({
      name: "Home",
    });
    expect(() => readConfig({ ...minimal, ORIEL_WORKSPACE_NAME: " " })).toThrow(
      /ORIEL_WORKSPACE_NAME/,
    );
  });
});

describe("resolveDatabaseUrl", () => {
  it("resolves a relative file URL against the data directory", () => {
    expect(resolveDatabaseUrl("file:oriel.db", "/var/lib/oriel")).toBe(
      "file:/var/lib/oriel/oriel.db",
    );
  });

  it("leaves an absolute file path alone", () => {
    expect(resolveDatabaseUrl("file:/srv/oriel.db", "/var/lib/oriel")).toBe("file:/srv/oriel.db");
    expect(resolveDatabaseUrl("file:///srv/oriel.db", "/var/lib/oriel")).toBe("file:/srv/oriel.db");
  });

  it("leaves a hosted URL alone", () => {
    expect(resolveDatabaseUrl("libsql://oriel.turso.io", "/var/lib/oriel")).toBe(
      "libsql://oriel.turso.io",
    );
  });
});
