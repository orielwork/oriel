# @oriel/web

The responsive Oriel web client: React, Vite, TypeScript, Tailwind CSS and
shadcn/ui. It talks to the API with `openapi-fetch` and TanStack Query.

## Development

`pnpm dev` at the repo root runs the Bun server and the Vite dev server together.
Vite proxies `/v1` to `http://127.0.0.1:8787`, so the app keeps one origin.

In production, `apps/server` serves `apps/web/dist` at `/` with an SPA fallback.
The server build copies the web build beside its own bundle, so deep links such as
`/today` return `index.html`.

## API types

`src/api/schema.d.ts` is generated from `packages/api/openapi.json` and committed.
After an API route changes, run `pnpm openapi` at the root, then:

```
pnpm --filter @oriel/web api:types
```

Commit the contract and the regenerated types together.

The script runs `openapi-typescript` with TypeScript 6 through `pnpm dlx` because
the repo's TypeScript 7 is the native port and exposes no compiler API.

## Token handling

`src/lib/token.ts` keeps the bearer token in `localStorage` under `oriel.session`
with an expiry timestamp, 30 days after login. An expired or malformed entry is
discarded, and logout or a 401 removes it. Login stores it only after
`GET /v1/workspace` accepts it. The expiry is enforced by the client; the API token
itself does not expire on the server.
