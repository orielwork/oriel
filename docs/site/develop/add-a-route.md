---
title: "Add a route"
description: "Add an API route to Oriel step by step, from the rule in the core package to the OpenAPI document and the generated client types."
"og:title": "Add an API route, from rule to generated types | Oriel"
keywords: ["Hono OpenAPI", "zod-openapi", "contribute to Oriel", "TypeScript API route"]
---

1. **Check that it is decided.** Behaviour comes from the [specification](https://github.com/orielwork/oriel/blob/develop/docs/spec/v0.1.md). If it is not there, open an issue first.
2. **Put the rule in `packages/core`** if there is one, such as which status may follow which. Test it there.
3. **Add the repository method** to the port in `packages/core/src/repository.ts` and write it in `packages/db/src/repository.ts`. Wrap a change in `atomically`.
4. **Define the route** in `packages/api/src/routes` with `createRoute`. The schemas validate requests and produce the documentation, so list every status it can answer. Then register it with its handler through `.openapi`, and mount a new group of routes in `packages/api/src/app.ts`, or it answers 404 and is missing from the contract.
5. **Test it through the app**, beside the route.
6. **Regenerate the contract**, and commit both files with the change:

   ```sh
   pnpm openapi
   pnpm --filter @oriel/web api:types
   ```

7. **Run `pnpm check`**, which lints, typechecks and tests. CI also runs `pnpm build` and `scripts/smoke-worker.sh`, and fails if either generated file is out of date.

If you change the schema, run `pnpm db:generate` and never write a migration file by hand. One that rebuilds a table also has to be tried on a D1 database with data in it, because D1 ignores the setting that protects the rows hanging off it.
