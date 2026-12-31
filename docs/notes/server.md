# Server and deployment notes

What a change to the database, a server or a release has to know. Read the section you are about to
change.

## Database

- **There are no interactive transactions in `packages/db`, and none may be added**: D1 has none.
  A write goes through `atomically`, which queues writes behind the reads and commits them as one
  batch, guarded by `workspaces.revision` and run again if it moved. So **a unit never reads its
  own writes**, and a later step takes what it needs from memory. `test:d1` runs the db and api
  suites a second time on D1 itself.

## Cloudflare

- **The app is built while the Worker starts, not in a
  request**, because the free plan allows a request 10 ms of CPU; that still has to be measured on
  a deployed instance for long stats ranges.

## Container

- **The container image is built and proven, and not published until a release.** One image holds
  the server and the web client. `docker-check.yml` builds it on amd64 and arm64 and runs
  `scripts/smoke-image.sh`, which covers the token, the web client, a clean stop, a restart, and a
  backup restored. The publish is a job inside `tag.yml`, because a release made with the workflow
  token starts no other workflow. The last stage of the `Dockerfile` has no `RUN`, which is what
  lets arm64 build without emulation. **`ORIEL_LOG_FORMAT=pretty` crashes the bundled server**,
  since `pino-pretty` is a development dependency, so Compose pins `json`.
  `docs/site/guides/self-hosting.md` is the guide.

## Repository

- **Repo furniture.** The README opens with `assets/banner.png`. CI fails when either generated
  file is stale, `packages/api/openapi.json` or `apps/web/src/api/schema.d.ts`; regenerate the
  second with `pnpm --filter @oriel/web api:types`. Deferred work lives on the project board,
  never in a file here. `pnpm branches:tidy` clears merged local branches. **`apps/web` and
  `packages/db` set their own 15s test timeout** and `apps/web` caps its worker pool at four; a
  timeout there means contention, so raise nothing further without reading the failure.
