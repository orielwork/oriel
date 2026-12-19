import type { OpenAPIHono } from "@hono/zod-openapi";
import { version } from "../package.json";

export const BEARER = "bearer";

type OpenAPIObjectConfig = Parameters<OpenAPIHono["getOpenAPI31Document"]>[0];

export const openApiConfig: OpenAPIObjectConfig = {
  openapi: "3.1.0",
  info: {
    title: "Oriel",
    version,
    description: "Capture, process, plan, execute, close.",
  },
  security: [{ [BEARER]: [] }],
};

export const OPENAPI_PATH = "/v1/openapi.json";
