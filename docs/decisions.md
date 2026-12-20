# Decisions

All v0.1 decisions, settled 2026-12-18. Later changes are in [Changes](#changes). The spec (`docs/spec/v0.1.md`) cites these IDs in brackets.

Frontend decisions use their own `F##` IDs in [`frontend-decisions.md`](frontend-decisions.md). A decision that affects both surfaces is written once and cross-referenced from the other log.

To change a decision, don't edit its row. Add an entry under [Changes](#changes) with a new ID, the ID it replaces, and why, then update the spec in the same PR.

## Project and scope

| ID | Decision | Choice | Why |
| --- | --- | --- | --- |
| D01 | What v0.1 covers | Capture, Process, Plan (today), Execute (sessions), Daily close. One user. | The agreed pipeline at the smallest size usable daily. |
| D02 | What v0.1 leaves out | Nudges and notifications; weekly review screens; collectors beyond HTTP capture; agents; multi-user; billing; Cloudflare deploy; real-time sync; priorities, projects and tags. | None are needed to run the loop. |
| D03 | Name | Product: Oriel. GitHub org: `orielwork`. Repo: `oriel`. Packages: `@oriel/core`, `@oriel/db`, `@oriel/api`. | Lowercase names for repo and packages. |
| D04 | Core license | AGPL-3.0. Hosted-only code (`ee/`) gets its own license later. | OSI open source that blocks closed SaaS clones. |
| D05 | Contributor terms | A lightweight CLA, in place before the first outside PR. | Allows contributed code to be reused in `ee/` or the hosted product. |

## Stack and repo

| ID | Decision | Choice | Why |
| --- | --- | --- | --- |
| D06 | Language | TypeScript | One codebase for Workers and the self-hosted server. |
| D07 | HTTP framework | Hono | Same app on Workers, Bun and Node; only the entry file differs. |
| D08 | Database and ORM | Drizzle, SQLite dialect: a SQLite file self-hosted, D1 hosted. | One schema and one set of migrations for both editions. |
| D09 | Self-host runtime | Bun + bun:sqlite | Hono runs natively; Drizzle supports bun:sqlite; no native build step. |
| D10 | Monorepo tooling | pnpm workspaces; Turborepo only if builds get slow. | Simple and standard. |
| D11 | Package layout | `packages/core`, `packages/db`, `packages/api`, `apps/server`. `apps/worker` and `apps/web` later. | Core stays free of I/O; editions differ only by entry point. |
| D12 | Tests, lint, format | Vitest; Biome | Fast, little config, works across packages. |

## API and auth

| ID | Decision | Choice | Why |
| --- | --- | --- | --- |
| D13 | Contract and validation | Each route defined once with `@hono/zod-openapi`: the same definition validates requests, gives types and generates the OpenAPI document. No separate generator. | Non-TypeScript clients can generate from OpenAPI without extra code to maintain. |
| D14 | Style | JSON over REST under `/v1` | Callable from shortcuts, curl and any client. |
| D15 | Errors | RFC 9457 `application/problem+json` | One predictable error shape. |
| D16 | Pagination | Cursor-based (opaque cursor + limit) | Stable while items are being added. |
| D17 | Self-host auth | One bearer token from config; no accounts. Per-device tokens in v0.2. | A single user needs no login; accounts belong to the hosted edition. |

## Data

| ID | Decision | Choice | Why |
| --- | --- | --- | --- |
| D18 | Tenancy | `workspace_id` on every table; one default workspace in v0.1. | Adding tenancy later is a painful migration. |
| D19 | IDs | UUIDv7 strings; clients may supply them on create. | Sortable by time; client-supplied IDs make retries safe. |
| D20 | Timestamps | UTC, integer milliseconds | Durations are simple arithmetic. |
| D21 | What "today" means | Workspace settings: IANA time zone + day-start hour, default 04:00. | Working past midnight still counts as the same day. |
| D22 | Deleting | No hard deletes in v0.1; discard and drop are statuses. | Everything can be undone. |

## Items and tasks

| ID | Decision | Choice | Why |
| --- | --- | --- | --- |
| D23 | Item fields | text, optional url, source (`http`, `share`, `interruption`, …), optional raw JSON payload, created_at, processed_at. | Enough for any future collector. |
| D24 | Processing outcomes | task(s), reference, discarded, done now. | The four choices of the sweep. |
| D25 | One item, several tasks | Allowed; each task keeps `item_id`. | One captured message often holds several things to do. |
| D26 | Attic | No background job. The inbox hides unprocessed items older than N days (default 14); the Attic lists those plus references. | Keeps the inbox short without a scheduler. |
| D27 | Direct tasks | Tasks can be created without an item; `item_id` is optional. | Not everything needs to pass through the inbox. |
| D28 | Next action | Required; on direct create it defaults to the title if left out. | The strongest-evidence step, without friction. |
| D29 | When/where trigger | Optional free text in v0.1. | Captures the if-then plan; structured times later. |
| D30 | Dates | `deadline` (set by the outside world) is separate from `planned_for` (your choice). | Mixing them creates the overdue pile. |
| D31 | Status and "today" | `status`: open, done, dropped. Today = open tasks with `planned_for` equal to today. A future `planned_for` acts as snooze. Past-planned unfinished tasks are part of the backlog; nothing is ever "overdue". | No separate today status to keep in sync, and no job needed. |
| D32 | Order within today | A sortable `rank` string per task. | Manual order without renumbering. |
| D33 | Priority, projects, tags | None in v0.1. | The today list is the priority. |

## Sessions

| ID | Decision | Choice | Why |
| --- | --- | --- | --- |
| D34 | Model | A `sessions` row (task, planned focus minutes) + append-only `session_events`. | Durations and stats are computed from events. |
| D35 | Event types | start, interrupt, break, resume, end. `resume` ends either an interruption or a break. | Five events cover all states. |
| D36 | Timer | The server stores the planned length (default 25 min) and timestamps; clients run the countdown. | Keeps the server simple. |
| D37 | Active sessions | At most one active session per workspace. | Single-tasking; simple state. |
| D38 | Session needs a task | Yes. | Sessions feed task progress; creating a task is one call. |
| D39 | Interruption note | An `interrupt` event may carry a note, which also creates an inbox item (source `interruption`). | Get it out of your head and back to work. |
| D40 | Ending a session | `end` takes an optional `complete_task` flag. With it, the task is marked done; without it, the task stays open. | Supports both "finished" and "stopping for now". |

## Daily close and operations

| ID | Decision | Choice | Why |
| --- | --- | --- | --- |
| D41 | Daily close | Explicit `POST /v1/close`. It records the day and takes new dates for any unfinished tasks; the rest return to the backlog. | Nothing runs on a schedule in v0.1. |
| D42 | Rhythm log | `rhythm_events` (sweep, close, review) with daily stats, written by endpoints. | The basis for later nudges and consistency views. |
| D43 | Running it | A Bun process with a SQLite file; a Nix flake dev shell; a Dockerfile on the `oven/bun` image. NixOS module later. | Covers Nix and everyone else. |
| D44 | Migrations | drizzle-kit generated SQL, applied when the server starts. | Upgrading is a restart. |
| D45 | Backups | Documented: SQLite online backup, or copy the file while stopped. JSON export later. | Enough for one user. |
| D46 | Cloudflare in v0.1 | Adapter interfaces only; SQLite implemented. Worker entry and D1 tests in v0.2. | Ship the usable version first without boxing in the hosted one. |

## Changes

Format: `D47 · replaces D31 · YYYY-MM-DD · new choice · why`. `new` in Replaces
(a dash in the older rows) means the row adds a decision rather than changing one.

| ID | Replaces | Date | Choice | Why |
| --- | --- | --- | --- | --- |
| D47 | D10 | 2026-12-18 | pnpm workspaces **with Turborepo from the start**, rather than adding it only once builds get slow. | The task graph and local cache are cheap to adopt while there are four packages and three scripts, and awkward to retrofit later. `turbo run lint typecheck test` is also what CI runs, so a clean local run means a clean CI run. |
| D48 | D43 | 2026-12-18 | A Bun process with a SQLite file and a Nix flake dev shell, **with no container image in v0.1**. The Dockerfile and `.dockerignore` are removed; a container image and a NixOS module both come later. | Nothing in v0.1 needs a container: the author runs it from the Nix shell, and there are no outside self-hosters yet. An untested Dockerfile that nothing in CI builds is a maintenance cost and a claim the repo can't back up. Packaging is easier to get right once the server does something worth packaging. |
| D49 | — | 2026-12-18 | **Depend, don't hand-write.** Anything a maintained, widely used library already does well — id generation, schema validation, logging, rate limiting, SQLite access — is a dependency, not repo code. Writing it here needs a reason in its own row. | Hand-written primitives are where the subtle bugs live, and they are the code nobody reviews again. The hand-rolled UUIDv7 generator in `apps/server` is replaced by the `uuid` package under this row. |
| D50 | D09 | 2026-12-18 | **One database URL.** `ORIEL_DATABASE_URL` selects the database: `file:` for a local SQLite file, `libsql://` or `https://` for hosted SQLite. `@libsql/client` with `drizzle-orm/libsql` is the only driver; `ORIEL_DATA_DIR` is the directory a relative `file:` URL resolves against. | One driver and one code path serve both the self-hosted file and a hosted database, which `bun:sqlite` cannot reach. Separating the directory from the URL keeps the data path a deployment concern: a container or a NixOS module sets `ORIEL_DATA_DIR` and leaves the URL alone. |
| D51 | — | 2026-12-18 | **Configuration is a validated schema.** Every variable is `ORIEL_`-prefixed (`HOST` and `PORT` become `ORIEL_HOST` and `ORIEL_PORT`), parsed with Zod at startup, and the server exits with the offending variable named rather than starting half-configured. The full table lives in spec section 8. | One prefix means no collisions with whatever else is in the environment. Validating at the boundary with the library already used for request validation keeps one way of describing shapes, and turns a typo into a startup error instead of a runtime surprise. |
| D52 | — | 2026-12-18 | **Structured logging with pino** from the first commit: JSON to stdout, `pino-pretty` only in development, level from `ORIEL_LOG_LEVEL`. Every request gets a request id and a child logger, and one completion line with method, path, status and duration. `packages/core` defines the `Logger` port; pino is constructed in `apps/server`. | A self-hosted server is debugged from its logs. Deciding the shape afterwards means a rewrite of every call site. The port keeps `packages/api` free of a Node-only logger, so the Cloudflare entry point stays possible. |
| D53 | — | 2026-12-18 | **Hardening defaults in the entry point:** per-request timeout answering 504, Bun socket idle timeout, request body limit, security headers, and a graceful shutdown that stops accepting connections, drains in-flight requests up to a timeout, then closes the database. All are Hono's own middleware; all have defaults and an environment variable. | These are the failures a long-running single process actually hits: a stuck handler, a slow client, an oversized body, a restart that drops requests. Defaults make the safe behaviour the one you get without reading the docs. |
| D54 | — | 2026-12-18 | **Rate limiting is on by default**, implemented with `rate-limiter-flexible`'s in-memory limiter keyed by client IP, with the window and the allowance set by environment variables and `0` disabling it. A shared store arrives with the first multi-instance deployment. | An exposed bearer token is worth guessing, and a limiter is the cheap answer. `hono-rate-limiter` supports Hono 4 only, so the framework-agnostic limiter plus a few lines of middleware is the trusted option available [D49]. Edge-scale limiting stays the reverse proxy's job. |
| D55 | — | 2026-12-18 | **IP allow and deny lists** through Hono's `ip-restriction` middleware, empty by default, with `ORIEL_TRUSTED_PROXY_HOPS` naming how many proxies sit in front so the client IP is read from the right position in `X-Forwarded-For`. | Binding to localhost is the default protection, but anyone putting Oriel on a network wants a list. Counting hops is the only safe way to read a forwarded IP: trusting the whole header lets a client spoof it. |
| D56 | — | 2026-12-18 | **The OpenAPI document is a committed artefact.** `packages/api/openapi.json` is regenerated by `pnpm openapi` and CI fails when it is stale. | The routes stay defined once in code [D13], while docs tooling, client generators and reviewers get a file they can read at a stable path without running the server. A failing check is what keeps the file honest. |
| D57 | — | 2026-12-18 | **`@/` imports inside a package:** each package maps `@/*` to its own `src/*`, while anything crossing a package boundary keeps the `@oriel/*` name. | Deep relative paths are the first thing to rot when files move. Keeping the alias package-local means an import still says plainly whether it crosses a boundary. |
| D58 | D22 | 2026-12-19 | **Deleting is real.** A user delete sets `deleted_at`: the record is hidden everywhere and can be restored. It is purged for good after the workspace's `purge_after_days` (default 30). Discard and drop stay workflow statuses, not deletes. | Users must be able to truly delete their data. |
| D59 | D23 | 2026-12-19 | **Items are text, source and payload, with no `url` column.** Links stay in the text and the API returns them as a parsed `links` array. Capture still accepts an optional `url` input, which the server appends to the text. | An item can hold several links, and the text stays the one source of truth for them. |
| D60 | new | 2026-12-19 | **Payloads expire.** An item's `payload` is cleared `payload_retention_days` (default 30) after the item is processed, or after it has been in the archive that long. | Payloads often hold other people's data. |
| D61 | D39 | 2026-12-19 | **An interruption note lives only on the item it creates.** The `interrupt` event stores no note; `session_events.item_id` points at the item. | One copy of the text to delete. |
| D62 | D42 | 2026-12-19 | **`rhythm_events` is removed.** In its place, a content-free `activity_events` log with no foreign keys to items, tasks or sessions, so it survives their deletion, and a `daily_stats` rollup that can be rebuilt from the log. The snapshot-only columns `tasks_planned`, `tasks_carried` and `tasks_returned` are null for days that were never closed. | Enables year-in-review style stats, and deleting content doesn't rewrite history. |
| D63 | new | 2026-12-19 | **What a delete takes with it.** A workspace takes everything. An item sets `tasks.item_id` and `session_events.item_id` to null. A task takes its sessions and their events, and an active session on it is ended first. A session takes its events. `activity_events` and `daily_stats` are touched only by deleting the workspace or by `DELETE /v1/activity` ("erase my history"). Every connection runs with `PRAGMA foreign_keys = ON`. | The rules live in the schema, so no code path can forget one. |
| D64 | new | 2026-12-19 | **v0.2, not v0.1:** file uploads through an `attachments` table and a storage adapter (disk or R2), and link previews through an `item_links` table. | Recorded now so the v0.1 schema leaves room for them. |
| D65 | D26 | 2026-12-19 | **"Attic" is renamed "Archive" everywhere**: `archive_after_days`, `view=archive`. Behaviour is unchanged. | A conventional word, so nobody has to learn what it means. |
| D66 | new | 2026-12-19 | **Purge and payload clean-up run** when the server starts, at the daily close, and opportunistically on requests, at most once an hour. | There is no scheduler in v0.1, and the deletion promises must still hold. |
| D67 | new | 2026-12-19 | **Completing, dropping or deleting a task ends its active session first**: the `end` event, then the task change, in one transaction. | A session can never outlive the task it's for. |
| D68 | new | 2026-12-19 | **`done_now` items can be reopened**, like references and discards. | A mis-tap on "done now" must be undoable too. |
| D69 | new | 2026-12-19 | **Capture and session events accept an optional client timestamp** (`captured_at` and `at`). One in the future is rejected; without one, the server's time is used. | Offline clients record when things actually happened. |
| D70 | new | 2026-12-19 | **Operating rules.** A session counts toward the workspace day it ended. Activity events are written in the same transaction as the change they record. The server creates the single workspace on first start, and the token maps to it. Clients learn about deletions from records carrying `deleted_at`; once those are purged, a client that was offline longer than `purge_after_days` must fully resync. | Stats, sync and setup each need one fixed rule. |
| D71 | D17 | 2026-12-19 | **The OpenAPI document is public.** `GET /v1/openapi.json` needs no token, like `/v1/health`; every other route still does. | The document is already committed in the public repo and exposes no user data or control. Tools can read the live contract without embedding a secret. |
| D72 | D70 | 2026-12-19 | **The workspace name is editable and has no environment variable.** `ORIEL_WORKSPACE_NAME` is removed: the server always creates the workspace as `My Workspace`, and `PATCH /v1/workspace` accepts `name` (trimmed, 1 to 100 characters). | A mutable field owned by the API needs one source of truth, not a second one read only on first start. v0.1 has no deployed clients to keep compatible. |
| D73 | D59 | 2026-12-19 | **Links are `http(s)` URLs found by `linkify-it`.** Item responses carry `links` as unique absolute `http` and `https` URLs in order of first appearance; no bare domains or other schemes. Capture's optional `url` must be an absolute `http(s)` URL; the server appends it on a new line (or as the whole text when the text is empty) and skips it if that exact URL is already one of the text's links. | A maintained matcher handles Unicode, punctuation and bracket boundaries. One URL rule is deterministic and safe for clients to render. |
| D74 | D69 | 2026-12-19 | **Client timestamps allow for clock skew and stay ordered.** Up to 5 minutes in the future is accepted and clamped to the server's time; more is rejected with 400. `captured_at` becomes the item's `created_at`, so it drives inbox and archive; `updated_at` is the server's receipt time. Within a session, an event `at` earlier than the previous event is rejected with 400, equal is allowed, and an omitted `at` is the server's time. | Small clock drift must not break capture, clamping keeps stored times out of the future, and append-only events need non-negative durations. |
| D75 | D32 | 2026-12-20 | **Task rank is server-generated fractional indexing.** `rank` is a sortable string (fractional indexing, using the `fractional-indexing` library) that represents execution order, not priority or urgency. The server generates ranks for append, insert-before/after, and move-to-day-end; clients send position intent, not raw rank strings. Null ranks sort after ranked tasks and are assigned when a task is next placed or reordered. No automatic reordering by deadline, age, or carry count, and no rank rebalancing in v0.1. | Manual order must be stable without renumbering other rows. Server-side generation keeps the ordering rule in one place and avoids client-written algorithms. |
| D76 | D65 | 2026-12-20 | **Inbox and archive lists are ordered oldest first.** Item lists sort by `created_at` ascending, then `id` ascending. Capture time stays visible. No urgency, importance, or effort inference in v0.1. | A stable FIFO queue makes processing predictable and prevents older captures from being buried by newer ones. Triage is a separate problem from task execution order. |
| D77 | new | 2026-12-20 | **Priority, urgency, and rank are separate concepts.** Priority is importance, urgency is time pressure (often from deadlines/context), and rank is the user's chosen execution order. Oriel does not add a numeric priority field in v0.1; deadlines remain informational and rank stays user-controlled. | Collapsing them into one score adds decisions for every task and hides legitimate planning choices such as starting with an easy task. |
| D78 | D41 | 2026-12-20 | **A close is a snapshot of the day, and a second close replaces it.** Close reads the workspace day and acts only on non-deleted tasks assigned to it: open tasks named in the request are carried to a later day (rank appended there, `times_carried` plus one, one `task_carried` event each); open tasks not named are returned to the backlog (`planned_for`, `rank` and `trigger` cleared, one `task_returned` event each). Previously carried or returned tasks are never undone, and `times_carried` is never decremented. `tasks_planned` counts every non-deleted task assigned to the day regardless of status; `tasks_carried` and `tasks_returned` count that close's moves. The latest close is the greatest `at`, then the greatest append order (SQLite rowid). | A retry or a mistaken second close must not guess old ranks or rewrite history, and completed or dropped tasks were still part of the day's plan. |
| D79 | D62 | 2026-12-20 | **The close event carries the day's snapshot.** `activity_events` gets nullable `tasks_planned`, `tasks_carried` and `tasks_returned`, filled only on `close`. A `daily_stats` rebuild takes them from the latest close event, so the snapshot is replayable from the log. | A cache that cannot be rebuilt is not a cache, and the close event is the only place that knows which counts belong together. |
| D80 | new | 2026-12-20 | **`daily_stats` is a read-through projection.** Writes record activity events only. `GET /v1/stats?from=&to=` aggregates the requested days from `activity_events`, upserts one `daily_stats` row per day with `computed_at`, and returns them. `swept` and `closed` mean a `sweep` or `close` event exists; `review` has no daily stat column. A direct database read may see a stale row until the next stats read. | One writer path keeps the projection consistent, and the event log stays the source of truth for new metrics and backfills. |
| D81 | D63 | 2026-12-20 | **Erasing activity is immediate and permanent.** `DELETE /v1/activity` hard-deletes every `activity_events` and `daily_stats` row for the workspace in one transaction, leaves items, tasks and sessions alone, and returns 204. It has no `deleted_at`, restore endpoint or purge window. | It means erase my history; a restore window would keep the history it claims to erase. |
| D82 | new | 2026-12-20 | **Activity measurement columns have one meaning each.** `source` is set on `item_captured`, `item_processed` and `item_reopened`; `outcome` on `item_processed` (the new outcome) and `item_reopened` (the outcome being cleared); `age_ms` on `item_processed` (processing time minus item `created_at`); `focus_ms`, `break_ms`, `interrupted_ms` and `interruptions` on `session_ended` only, from the session's computed totals, where `interruptions` counts interrupt events in the session; `times_carried` on `task_carried` only, as the task's new total; `count` on `item_processed` only, as the number of tasks the request created. Every other combination is null. | Each measurement belongs to the event it describes; overloading the generic columns would make a rebuild guess. |
| D83 | D58 | 2026-12-20 | **A deletion is an operation with a token.** Every soft delete sets `deleted_at` and a new `deletion_token`. Deleting a task first ends its active session, then tombstones the task and every non-deleted session with the same timestamp and token; an independently deleted session keeps its own. Deleting an active session ends it first. Restore requires the token the client saw and returns 200 with the record: a missing or purged record is 404, while a live record, a stale token, a second active session or a session whose task is still deleted is 409. A task restore restores its sessions with the same token. DELETE is 204, and an already deleted record is 404. | A timestamp cannot tell two deletions apart in the same millisecond; a token makes undo exact and separates a cascade from an independent delete. |
| D84 | D70 | 2026-12-20 | **Tombstones and resync.** Detail routes hide deleted records unless `?deleted=true`, which returns them with `deleted_at` and `deletion_token`. List `?deleted=true` keeps the requested view and adds deleted records. There is no session list in v0.1: a session is read by id, and a task tombstone covers sessions deleted with it. `workspaces.last_purged_at` is returned by `GET /v1/workspace` and moves monotonically whenever a purge removes rows, in the purge transaction; payload clean-up, erasing activity and changing `purge_after_days` leave it alone. A client stores the marker and fully resyncs when it changes before accepting the new marker. | The client needs one server fact that survives a changed retention setting, and tombstones should stay hidden by default. |
| D85 | D60 | 2026-12-20 | **Payload expiry is stored and never extended.** `items.payload_expires_at` is the earlier applicable deadline plus `payload_retention_days`: first processing time when processed, archive-entry time (`created_at + archive_after_days`) when it reaches the archive, or the earlier of the two when both apply. Reopening and reprocessing keep an existing expiry; a settings evaluation may shorten it with the current archive deadline but never lengthen it. Clean-up clears `payload` and `payload_expires_at` after the deadline. | Reopening is an undo, not a retention reset, and one stored deadline makes the privacy promise explicit. |
| D86 | D01 | 2026-12-20 | **v0.1 includes a responsive web client.** It lives in `apps/web`, covers the daily loop, and is served by `apps/server`. Native mobile and shell clients stay later, and offline web use is later. This changes the `apps/web` part of D11. | The API alone is not comfortable enough for the daily loop, and one web client covers desktop and phone. |
