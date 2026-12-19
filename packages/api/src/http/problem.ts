import type { AppEnv } from "@api/http/env";
import { z } from "@hono/zod-openapi";
import type { Context } from "hono";
import { HTTPException } from "hono/http-exception";
import type { ContentfulStatusCode } from "hono/utils/http-status";

const PROBLEM_CONTENT_TYPE = "application/problem+json";

export const ProblemJson = z
  .object({
    type: z.string(),
    title: z.string(),
    status: z.int(),
    detail: z.string().optional(),
    instance: z.string(),
    request_id: z.string().optional(),
  })
  .openapi("Problem");

export const problemResponse = (description: string) => ({
  description,
  content: { [PROBLEM_CONTENT_TYPE]: { schema: ProblemJson } },
});

export interface Problem {
  type?: string;
  title: string;
  status: ContentfulStatusCode;
  detail?: string;
}

export function problem(
  c: Context<AppEnv>,
  { type = "about:blank", title, status, detail }: Problem,
) {
  const body: Record<string, unknown> = {
    type,
    title,
    status,
    instance: c.req.path,
  };
  if (detail !== undefined) {
    body.detail = detail;
  }
  const requestId = c.get("requestId");
  if (requestId !== undefined) {
    body.request_id = requestId;
  }

  return c.json(body, status, { "content-type": PROBLEM_CONTENT_TYPE });
}

const TITLES: Record<number, string> = {
  400: "Invalid request",
  401: "Unauthorized",
  403: "Forbidden",
  404: "Not found",
  409: "Conflict",
  413: "Payload too large",
  429: "Too many requests",
  504: "Request timed out",
};

export function titleFor(status: number): string {
  return TITLES[status] ?? "Error";
}

export function errorHandler(error: Error, c: Context<AppEnv>) {
  if (error instanceof HTTPException) {
    if (error.res) {
      return error.getResponse();
    }
    const status = error.status as ContentfulStatusCode;
    return problem(c, {
      title: titleFor(status),
      status,
      detail: error.message,
    });
  }

  c.var.logger?.error({ err: error }, "unhandled error");
  return problem(c, { title: "Internal server error", status: 500 });
}

export function notFoundHandler(c: Context<AppEnv>) {
  return problem(c, {
    title: titleFor(404),
    status: 404,
    detail: `No route for ${c.req.path}`,
  });
}
