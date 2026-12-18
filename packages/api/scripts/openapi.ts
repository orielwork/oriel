import { writeFileSync } from "node:fs";
import { createApp } from "@api/app";
import { openApiConfig } from "@api/openapi";
import { fixedClock, nullLogger } from "@oriel/core";

const app = createApp({
  clock: fixedClock(0),
  ids: { next: () => "00000000-0000-7000-8000-000000000000" },
  logger: nullLogger,
});

const target = new URL("../openapi.json", import.meta.url);
writeFileSync(target, `${JSON.stringify(app.getOpenAPI31Document(openApiConfig), null, 2)}\n`);
console.log(`wrote ${target.pathname}`);
