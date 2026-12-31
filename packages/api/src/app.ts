import { authentication, PUBLIC_PATHS } from "@api/http/auth";
import { createClientIp } from "@api/http/client-ip";
import type { AppEnv } from "@api/http/env";
import { requestLogging } from "@api/http/logging";
import { errorHandler, notFoundHandler, problem, titleFor } from "@api/http/problem";
import { rateLimit } from "@api/http/rate-limit";
import { BEARER, OPENAPI_PATH, openApiConfig, openApiDocumentRoute } from "@api/openapi";
import { activityRoutes } from "@api/routes/activity";
import { capturesRoutes } from "@api/routes/captures";
import { healthRoute } from "@api/routes/health";
import { sessionsRoutes } from "@api/routes/sessions";
import { stepsRoutes } from "@api/routes/steps";
import { tasksRoutes } from "@api/routes/tasks";
import { trashRoutes } from "@api/routes/trash";
import { workspaceRoutes } from "@api/routes/workspace";
import { OpenAPIHono } from "@hono/zod-openapi";
import type { Adapters } from "@oriel/core";
import { bodyLimit } from "hono/body-limit";
import type { GetConnInfo } from "hono/conninfo";
import { HTTPException } from "hono/http-exception";
import { ipRestriction } from "hono/ip-restriction";
import { requestId } from "hono/request-id";
import { secureHeaders } from "hono/secure-headers";
import { timeout } from "hono/timeout";

export interface HttpOptions {
  getConnInfo?: GetConnInfo;
  trustedProxyHops?: number;
  requestTimeoutMs?: number;
  bodyLimitBytes?: number;
  rateLimit?: { requests: number; windowSeconds: number };
  allowRequest?: (address: string) => Promise<boolean>;
  // Off where something else runs the clean-up on a schedule.
  cleanUpOnRequest?: boolean;
  allowedIps?: string[];
  deniedIps?: string[];
  serveStatic?: (request: Request) => Promise<Response | null>;
}

export function createApp(adapters: Adapters, options: HttpOptions = {}) {
  const app = new OpenAPIHono<AppEnv>({
    defaultHook: (result, c) => {
      if (!result.success) {
        const detail = result.error.issues
          .map((issue) => `${issue.path.join(".") || "body"}: ${issue.message}`)
          .join("; ");
        return problem(c, { title: titleFor(400), status: 400, detail });
      }
    },
  });

  const clientIp = createClientIp(options.trustedProxyHops ?? 0, options.getConnInfo);

  app.use("*", requestId());
  app.use("*", secureHeaders());
  app.use("*", requestLogging(adapters.logger));

  app.use("*", async (c, next) => {
    c.set("adapters", adapters);
    await next();
  });

  const allowList = options.allowedIps ?? [];
  const denyList = options.deniedIps ?? [];
  if (allowList.length > 0 || denyList.length > 0) {
    app.use(
      "*",
      ipRestriction(clientIp, { allowList, denyList }, (_remote, c) =>
        problem(c, {
          title: titleFor(403),
          status: 403,
          detail: "Address not allowed",
        }),
      ),
    );
  }

  if (options.rateLimit && options.rateLimit.requests > 0) {
    app.use("*", rateLimit({ ...options.rateLimit, clientIp }));
  }

  if (options.allowRequest) {
    const { allowRequest } = options;
    app.use("*", async (c, next) => {
      if (!(await allowRequest(clientIp(c) || "unknown"))) {
        c.header("Retry-After", "60");
        return problem(c, { title: titleFor(429), status: 429, detail: "Try again in a minute." });
      }
      await next();
    });
  }

  if (options.serveStatic) {
    const { serveStatic } = options;
    app.use("*", async (c, next) => {
      const response = await serveStatic(c.req.raw);
      if (response) {
        return response;
      }
      await next();
    });
  }

  app.use("*", authentication());

  if (options.requestTimeoutMs !== undefined) {
    const { requestTimeoutMs } = options;
    app.use(
      "*",
      timeout(
        requestTimeoutMs,
        new HTTPException(504, { message: `Exceeded ${requestTimeoutMs}ms` }),
      ),
    );
  }

  const cleanUpOnRequest = options.cleanUpOnRequest ?? true;
  let lastCleanupAt = 0;
  app.use("*", async (c, next) => {
    // Reading the day answers for what a close would record and writes nothing, so it must not be
    // the request that happens to carry an hour's retention work.
    const readsTheDay = c.req.method === "GET" && c.req.path === "/v1/close";
    if (cleanUpOnRequest && !PUBLIC_PATHS.has(c.req.path) && !readsTheDay) {
      const now = adapters.clock.now();
      if (now - lastCleanupAt >= 3_600_000) {
        lastCleanupAt = now;
        try {
          await adapters.repo.cleanup(c.var.workspaceId, now);
        } catch (error) {
          adapters.logger.error({ err: error }, "cleanup failed");
        }
      }
    }
    await next();
  });

  if (options.bodyLimitBytes !== undefined) {
    const { bodyLimitBytes } = options;
    app.use(
      "*",
      bodyLimit({
        maxSize: bodyLimitBytes,
        onError: (c) =>
          problem(c, {
            title: titleFor(413),
            status: 413,
            detail: `Body larger than ${bodyLimitBytes} bytes`,
          }),
      }),
    );
  }

  app.onError(errorHandler);
  app.notFound(notFoundHandler);

  app.openAPIRegistry.registerComponent("securitySchemes", BEARER, {
    type: "http",
    scheme: "bearer",
  });
  app.openAPIRegistry.registerPath(openApiDocumentRoute);
  app.route("/v1", healthRoute());
  app.route("/v1", workspaceRoutes());
  app.route("/v1", capturesRoutes());
  app.route("/v1", tasksRoutes());
  app.route("/v1", stepsRoutes());
  app.route("/v1", sessionsRoutes());
  app.route("/v1", trashRoutes());
  app.route("/v1", activityRoutes());
  app.doc31(OPENAPI_PATH, openApiConfig);

  return app;
}

export type App = ReturnType<typeof createApp>;
