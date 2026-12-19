import { writeFileSync } from "node:fs";
import { createApp } from "@api/app";
import { openApiConfig } from "@api/openapi";
import { type Authenticator, fixedClock, nullLogger, type Repository } from "@oriel/core";

const unused = <T extends object>(name: string): T =>
  new Proxy({} as T, {
    get: () => {
      throw new Error(`Generating the OpenAPI document must not touch the ${name}`);
    },
  });

const app = createApp({
  repo: unused<Repository>("repository"),
  auth: unused<Authenticator>("authenticator"),
  clock: fixedClock(0),
  ids: { next: () => "00000000-0000-7000-8000-000000000000" },
  logger: nullLogger,
});

const target = new URL("../openapi.json", import.meta.url);
writeFileSync(target, `${JSON.stringify(app.getOpenAPI31Document(openApiConfig), null, 2)}\n`);
console.log(`wrote ${target.pathname}`);
