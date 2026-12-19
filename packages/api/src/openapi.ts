import { createRoute, type OpenAPIHono, z } from "@hono/zod-openapi";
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

const OpenApiDocument = z
  .looseObject({ openapi: z.string().openapi({ description: "The OpenAPI version" }) })
  .openapi("OpenApiDocument");

export const openApiDocumentRoute = createRoute({
  method: "get",
  path: OPENAPI_PATH,
  summary: "Read the API contract",
  security: [],
  responses: {
    200: {
      description: "The OpenAPI 3.1 document",
      content: { "application/json": { schema: OpenApiDocument } },
    },
  },
});
