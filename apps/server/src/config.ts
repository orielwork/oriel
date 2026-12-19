import { isAbsolute, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { z } from "zod";

export class ConfigError extends Error {}

const LOG_LEVELS = ["trace", "debug", "info", "warn", "error", "fatal", "silent"] as const;

const count = z.coerce.number().int().positive();
const countOrZero = z.coerce.number().int().nonnegative();
const BEARER_TOKEN = /^[A-Za-z0-9._~+/-]+=*$/;

const EnvSchema = z.object({
  ORIEL_TOKEN: z
    .string()
    .trim()
    .min(1, "is required; generate one with `openssl rand -hex 32`")
    .regex(
      BEARER_TOKEN,
      "must use bearer-token characters: letters, digits, . _ ~ + / - and trailing =",
    ),

  ORIEL_DATABASE_URL: z.string().trim().min(1).default("file:oriel.db"),
  ORIEL_DATABASE_AUTH_TOKEN: z.string().trim().min(1).optional(),
  ORIEL_DATA_DIR: z.string().trim().min(1).default("./data"),

  ORIEL_WORKSPACE_NAME: z.string().trim().min(1).default("My Workspace"),

  ORIEL_HOST: z.string().trim().min(1).default("127.0.0.1"),
  ORIEL_PORT: z.coerce.number().int().min(1).max(65535).default(8787),

  ORIEL_LOG_LEVEL: z.enum(LOG_LEVELS).default("info"),
  ORIEL_LOG_FORMAT: z.enum(["json", "pretty"]).default("json"),

  ORIEL_REQUEST_TIMEOUT_MS: count.default(30_000),
  ORIEL_IDLE_TIMEOUT_SECONDS: z.coerce.number().int().min(1).max(255).default(30),
  ORIEL_SHUTDOWN_TIMEOUT_MS: count.default(10_000),
  ORIEL_BODY_LIMIT_BYTES: count.default(1_048_576),

  ORIEL_RATE_LIMIT_REQUESTS: countOrZero.default(600),
  ORIEL_RATE_LIMIT_WINDOW_SECONDS: count.default(60),

  ORIEL_TRUSTED_PROXY_HOPS: countOrZero.default(0),
  ORIEL_ALLOWED_IPS: z.string().optional(),
  ORIEL_DENIED_IPS: z.string().optional(),
});

export type LogLevel = (typeof LOG_LEVELS)[number];

export interface Config {
  token: string;
  dataDir: string;
  database: { url: string; authToken?: string };
  workspace: { name: string };
  log: { level: LogLevel; format: "json" | "pretty" };
  server: {
    host: string;
    port: number;
    idleTimeoutSeconds: number;
    shutdownTimeoutMs: number;
  };
  http: {
    requestTimeoutMs: number;
    bodyLimitBytes: number;
    rateLimit: { requests: number; windowSeconds: number };
    trustedProxyHops: number;
    allowedIps: string[];
    deniedIps: string[];
  };
}

const list = (value: string | undefined): string[] =>
  (value ?? "")
    .split(",")
    .map((entry) => entry.trim())
    .filter(Boolean);

export function resolveDatabaseUrl(url: string, dataDir: string): string {
  if (!url.startsWith("file:")) {
    return url;
  }

  const raw = url.slice("file:".length);
  const path = raw.startsWith("//") ? fileURLToPath(url) : raw;
  return `file:${isAbsolute(path) ? path : resolve(dataDir, path)}`;
}

export function readConfig(env: Record<string, string | undefined>): Config {
  const parsed = EnvSchema.safeParse(env);

  if (!parsed.success) {
    const detail = parsed.error.issues
      .map((issue) => `${issue.path.join(".")} ${issue.message}`)
      .join("; ");
    throw new ConfigError(detail);
  }

  const value = parsed.data;
  const dataDir = resolve(value.ORIEL_DATA_DIR);

  return {
    token: value.ORIEL_TOKEN,
    dataDir,
    database: {
      url: resolveDatabaseUrl(value.ORIEL_DATABASE_URL, dataDir),
      ...(value.ORIEL_DATABASE_AUTH_TOKEN ? { authToken: value.ORIEL_DATABASE_AUTH_TOKEN } : {}),
    },
    workspace: { name: value.ORIEL_WORKSPACE_NAME },
    log: { level: value.ORIEL_LOG_LEVEL, format: value.ORIEL_LOG_FORMAT },
    server: {
      host: value.ORIEL_HOST,
      port: value.ORIEL_PORT,
      idleTimeoutSeconds: value.ORIEL_IDLE_TIMEOUT_SECONDS,
      shutdownTimeoutMs: value.ORIEL_SHUTDOWN_TIMEOUT_MS,
    },
    http: {
      requestTimeoutMs: value.ORIEL_REQUEST_TIMEOUT_MS,
      bodyLimitBytes: value.ORIEL_BODY_LIMIT_BYTES,
      rateLimit: {
        requests: value.ORIEL_RATE_LIMIT_REQUESTS,
        windowSeconds: value.ORIEL_RATE_LIMIT_WINDOW_SECONDS,
      },
      trustedProxyHops: value.ORIEL_TRUSTED_PROXY_HOPS,
      allowedIps: list(value.ORIEL_ALLOWED_IPS),
      deniedIps: list(value.ORIEL_DENIED_IPS),
    },
  };
}
