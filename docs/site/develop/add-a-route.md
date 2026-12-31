---
title: "Add a route"
description: "From the rule to the generated client types."
---

1. **Check that it is decided.** Behaviour comes from the [specification](https://github.com/orielwork/oriel/blob/develop/docs/spec/v0.1.md). If it is not there, open an issue first.
2. **Put the rule in `packages/core`** if there is one, such as which status may follow which. Test it there.
3. **Add the repository method** to the port in `packages/core/src/repository.ts` and write it in `packages/db/src/repository.ts`. Wrap a change in `atomically`.
4. **Define the route** in `packages/api/src/routes` with `createRoute`. The schemas validate requests and produce the documentation, so list every status it can answer.
5. **Test it through the app**, beside the route.
6. **Regenerate the contract**, and commit both files with the change:

   ```sh
   pnpm openapi
   pnpm --filter @oriel/web api:types
   ```

7. **Run `pnpm check`.** It is what CI runs.

If you change the schema, run `pnpm db:generate` and never write a migration file by hand. One that rebuilds a table also has to be tried on a D1 database with data in it, because D1 ignores the setting that protects the rows hanging off it.
