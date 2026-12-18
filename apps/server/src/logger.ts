import type { Logger } from "@oriel/core";
import type { Config } from "@server/config";
import { pino } from "pino";

export function createLogger(config: Config["log"]): Logger {
  return pino({
    level: config.level,
    redact: {
      paths: ["req.headers.authorization", "token", "authToken"],
      censor: "[redacted]",
    },
    ...(config.format === "pretty"
      ? {
          transport: {
            target: "pino-pretty",
            options: { translateTime: "SYS:standard" },
          },
        }
      : {}),
  });
}
