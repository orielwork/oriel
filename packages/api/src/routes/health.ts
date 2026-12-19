import type { AppEnv } from "@api/http/env";
import { createRoute, OpenAPIHono, z } from "@hono/zod-openapi";

const HealthResponse = z
  .object({
    status: z.literal("ok"),
    time: z.int().openapi({ description: "Server time, UTC milliseconds" }),
  })
  .openapi("Health");

const health = createRoute({
  method: "get",
  path: "/health",
  summary: "Liveness check",
  description: "Monitor overall server status and health",
  security: [],
  responses: {
    200: {
      description: "The server is up",
      content: { "application/json": { schema: HealthResponse } },
    },
  },
});

export function healthRoute() {
  return new OpenAPIHono<AppEnv>().openapi(health, (c) =>
    c.json({ status: "ok", time: c.var.adapters.clock.now() } as const, 200),
  );
}
