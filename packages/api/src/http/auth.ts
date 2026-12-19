import type { AppEnv } from "@api/http/env";
import { problem, titleFor } from "@api/http/problem";
import { OPENAPI_PATH } from "@api/openapi";
import type { Context, MiddlewareHandler } from "hono";
import { bearerAuth } from "hono/bearer-auth";

export const PUBLIC_PATHS: ReadonlySet<string> = new Set(["/v1/health", OPENAPI_PATH]);

const refuse = (status: 400 | 401, detail: string) => ({
  message: (c: Context) =>
    problem(c as Context<AppEnv>, { title: titleFor(status), status, detail }),
});

export function authentication(): MiddlewareHandler<AppEnv> {
  const verify = bearerAuth<AppEnv>({
    verifyToken: async (token, c) => {
      const workspaceId = await c.var.adapters.auth.workspaceFor(token);
      if (workspaceId === null) {
        return false;
      }
      c.set("workspaceId", workspaceId);
      return true;
    },
    noAuthenticationHeader: refuse(401, "Send the token as Authorization: Bearer <token>"),
    invalidAuthenticationHeader: refuse(400, "The Authorization header is not a bearer token"),
    invalidToken: refuse(401, "The token is not valid"),
  });

  return (c, next) => (PUBLIC_PATHS.has(c.req.path) ? next() : verify(c, next));
}
