---
title: "How Oriel is built"
description: "How Oriel is built: a TypeScript monorepo with a pure core, one Hono API, and two servers, on Bun with SQLite and on Cloudflare Workers with D1."
"og:title": "Architecture: one codebase on Bun and Cloudflare Workers | Oriel"
keywords: ["TypeScript monorepo", "Hono", "Bun", "Drizzle", "SQLite", "Cloudflare Workers", "software architecture"]
---

Oriel is a TypeScript monorepo. To set it up, follow [DEVELOPERS.md](https://github.com/orielwork/oriel/blob/develop/DEVELOPERS.md). The rules for contributing are in [AGENTS.md](https://github.com/orielwork/oriel/blob/develop/AGENTS.md).

| Folder | Holds |
| --- | --- |
| `packages/core` | Domain types, state changes, and day and time rules. No input or output |
| `packages/db` | The Drizzle schema, migrations and the repository |
| `packages/api` | Routes, validation and the OpenAPI document |
| `apps/server` | The self-hosted server, on Bun with a SQLite file |
| `apps/worker` | The Cloudflare server, on Workers with D1 |
| `apps/web` | The React web client |

## One app, two servers

`createApp` in `packages/api` builds the whole API from the adapters it is given: a repository, a clock, an ID generator, a logger and a way to check the token. Each server only supplies those and starts it. Anything that works on Bun or Cloudflare alone stays in its own app.

## Writing to the database

D1 has no transaction that can read and then write, so Oriel does not use one anywhere. A change reads first, collects its writes, and commits them together. If something else changed the workspace in between, nothing is written and the change runs again. A step therefore never sees its own writes, and has to carry forward what a later one needs.

The database tests run twice, on SQLite and on D1.

## Where decisions live

The [specification](https://github.com/orielwork/oriel/blob/develop/docs/spec/v0.1.md) says what Oriel does. The [decision log](https://github.com/orielwork/oriel/blob/develop/docs/decisions.md) says why. If this site disagrees with them, they are right.
