# Developing Oriel

- [Developing Oriel](#developing-oriel)
  - [Getting started](#getting-started)
    - [Prerequisites](#prerequisites)
  - [Local development](#local-development)
    - [Fork the repo](#fork-the-repo)
    - [Clone the repo](#clone-the-repo)
    - [Install workspace dependencies](#install-workspace-dependencies)
    - [Environment variables](#environment-variables)
    - [Running locally](#running-locally)
  - [Project structure](#project-structure)
  - [Testing](#testing)
  - [Linting and type checking](#linting-and-type-checking)
  - [Database](#database)
  - [Managing dependencies](#managing-dependencies)
  - [Create a pull request](#create-a-pull-request)

## Getting started

Thank you for your interest in Oriel and your willingness to contribute.

Please read our [Code of Conduct](./CODE_OF_CONDUCT.md) to ensure a positive
and inclusive environment. You can also explore the existing
[issues](https://github.com/orielwork/oriel/issues) to see where help is
useful. This document will help you set up your development environment.

### Prerequisites

You will need the following on your machine to build and run Oriel:

- [Git](https://git-scm.com/)
- [Node.js](https://nodejs.org) `>=24`
- [Bun](https://bun.sh) (the server runtime)
- [pnpm](https://pnpm.io/) `11.21.0`. The easiest way to get the right
  version is via [Corepack](https://nodejs.org/api/corepack.html):

  ```sh
  corepack enable
  corepack prepare pnpm@11.21.0 --activate
  ```

Alternatively, Oriel ships a `flake.nix` that pins Bun, Node, pnpm and SQLite.
If you use [Nix](https://nixos.org/) with flakes enabled and
[direnv](https://direnv.net/), just `cd` into the repo and the environment
will activate automatically via `.envrc`.

## Local development

Oriel is a [Turborepo](https://turbo.build/repo) + pnpm monorepo. Every
workspace is in TypeScript.

### Fork the repo

To contribute code to Oriel, fork the
[Oriel repo](https://github.com/orielwork/oriel) on GitHub.

### Clone the repo

1. Clone your fork:

   ```sh
   git clone https://github.com/<your_github_username>/oriel.git
   ```

2. Navigate into the repo:

   ```sh
   cd oriel
   ```

3. Add the upstream remote so you can pull in future changes:

   ```sh
   git remote add upstream https://github.com/orielwork/oriel.git
   ```

### Install workspace dependencies

Install all workspace dependencies from the repo root:

```sh
pnpm install
```

This installs everything across all workspaces in one pass. pnpm manages the
workspace graph and lockfile.

### Environment variables

The server reads its configuration from the root `.env` file (loaded by
`apps/server`). Copy the example file and set a token:

```sh
cp .env.example .env
```

Then replace `ORIEL_TOKEN` with a random secret:

```sh
openssl rand -hex 32
# Paste the output into .env as ORIEL_TOKEN
```

`ORIEL_TOKEN` is the only required variable. Every other setting (database URL,
logging, timeouts, rate limit, IP rules) has a default; the names and defaults
are in [`.env.example`](./.env.example) and the table with the reasoning behind
each one is in section 8 of the [spec](./docs/spec/v0.1.md). An invalid value
names itself and the server refuses to start.

To work against hosted SQLite instead of a local file, set
`ORIEL_DATABASE_URL=libsql://…` and `ORIEL_DATABASE_AUTH_TOKEN`.

### Running locally

Start the server and web client in watch mode:

```sh
pnpm dev
```

This runs `turbo run dev`, which starts:

- the API server on `http://127.0.0.1:8787` (Bun, reloads on changes)
- the web client on `http://127.0.0.1:5173` (Vite, proxies `/v1` to the API)

The health check is at `GET /v1/health` and the OpenAPI document is at
`GET /v1/openapi.json`. Logs are JSON; `ORIEL_LOG_FORMAT=pretty` makes them
readable in a terminal.

After changing a route, regenerate the committed contract and web types:

```sh
pnpm openapi
pnpm --filter @oriel/web api:types
```

Commit `packages/api/openapi.json` and `apps/web/src/api/schema.d.ts` in the
same change.

To build:

```sh
pnpm build
```

This builds the web client and the server bundle. The server bundle is
`apps/server/dist/index.js`, with migrations and the web build copied into
`apps/server/dist/`.

## Project structure

```
oriel/
├── apps/
│   ├── server/         # @oriel/server: Bun entry point, config, wiring
│   ├── worker/         # @oriel/worker: Cloudflare entry point, D1, scheduled clean-up
│   └── web/            # @oriel/web: React web client (Vite, Tailwind, TanStack Query)
├── packages/
│   ├── core/           # @oriel/core: domain types, state machines, day/duration logic (pure, no I/O)
│   ├── db/             # @oriel/db: Drizzle schema, migrations, SQLite repository
│   └── api/            # @oriel/api: Hono routes, Zod schemas, OpenAPI, createApp(adapters)
├── docs/
│   ├── README.md       # docs index
│   ├── site/           # the public docs site, with the guides and the FAQ
│   ├── spec/           # product and API specs
│   ├── decisions.md    # backend and product decisions
│   ├── frontend-decisions.md
│   └── research.md     # evidence behind the product behaviour
└── assets/             # images the README and the docs point at
```

`packages/core` is pure: no I/O, no framework imports, no runtime-specific
APIs. Runtime-specific code lives behind adapter interfaces. Within a package,
import through its own alias (`@core/*`, `@db/*`, `@api/*`, `@server/*`); across
packages, import the `@oriel/*` name. See [AGENTS.md](./AGENTS.md) for the full
working rules and the spec/decisions that define the product.

## Testing

Oriel uses [Vitest](https://vitest.dev/). Tests live next to their source
files as `*.test.ts`.

```sh
# Run tests in every workspace
pnpm test

# Run tests in watch mode across all packages
pnpm test:watch

# Run tests in a single workspace
pnpm -C packages/core test

# Filter by file or test name
pnpm -C packages/core test src/ids.test.ts
pnpm -C packages/core test -t "should generate"
```

## Linting and type checking

Oriel uses [Biome](https://biomejs.dev/) for linting and formatting. The root
`biome.json` applies to the whole repo.

```sh
pnpm lint          # report lint + format issues (no changes made)
pnpm lint:fix      # auto-fix everything Biome can fix
pnpm typecheck     # tsc --noEmit across all workspaces
pnpm check         # lint + typecheck + test (the same gate as CI)
```

Your editor will pick up `biome.json` automatically if you have the
[Biome extension](https://biomejs.dev/guides/editors/first-party-plugins/)
installed. Enable "format on save" and you'll rarely need to run `lint:fix`
manually.

Run `pnpm check` before opening a pull request.

## Database

Oriel uses [Drizzle ORM](https://orm.drizzle.team/) with SQLite. The schema
lives in `packages/db/src/schema.ts` and the Drizzle config is in
`packages/db/drizzle.config.ts`.

To generate SQL migrations from schema changes:

```sh
pnpm db:generate
```

The server applies pending migrations on every start, so after generating one,
restarting `pnpm dev` is enough.

## Managing dependencies

Avoid hand-editing `dependencies` or `devDependencies` in `package.json`.
pnpm keeps the lockfile, workspace graph, and `node_modules` in sync.

```sh
pnpm -C packages/api add zod
pnpm -C packages/core add -D some-package
pnpm -C apps/server add @oriel/core --workspace
pnpm -C packages/api remove some-package
pnpm up some-package -r
```

After any dependency change, commit both `package.json` and the updated
`pnpm-lock.yaml` together. Versions are pinned exactly; bumping one means
adding a matching `minimumReleaseAgeExclude` entry in `pnpm-workspace.yaml`
(see [AGENTS.md](./AGENTS.md)).

## Create a pull request

After making your changes, open a pull request against the `develop` branch of
`orielwork/oriel`. `main` only ever receives release pull requests, so a pull
request from anywhere else is rejected by CI. Before you open it:

- run `pnpm check` and make sure it passes
- keep the change consistent with the spec and decisions in `docs/`
- update the **Status** section in [AGENTS.md](./AGENTS.md) in the same PR

If the spec is ambiguous or a settled decision looks wrong, flag it in the PR
description rather than resolving it silently.

Once it merges, delete the branch on your fork if it is still there (GitHub may not
delete a branch in a fork automatically). Clear out your local copy with:

```sh
pnpm branches:tidy
```

It deletes local branches whose remote is gone and whose commits are all in the
project's `develop`, and tells you about any it keeps.
