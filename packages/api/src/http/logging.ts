import type { AppEnv } from "@api/http/env";
import type { Logger } from "@oriel/core";
import type { MiddlewareHandler } from "hono";

export function requestLogging(logger: Logger): MiddlewareHandler<AppEnv> {
  return async (c, next) => {
    const started = performance.now();
    const requestLogger = logger.child({ request_id: c.get("requestId") });
    c.set("logger", requestLogger);

    await next();

    requestLogger.info(
      {
        method: c.req.method,
        path: c.req.path,
        status: c.res.status,
        duration_ms: Math.round(performance.now() - started),
      },
      "request",
    );
  };
}
