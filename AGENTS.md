# AGENTS.md

Instructions for every agent working on Oriel: coding agents, decision agents and reviewers.

## What Oriel is

Oriel is an open-source, self-hosted server for capturing, processing, planning and executing tasks.
It's built first for its author, who has ADHD, and later for anyone, neurotypical or not.
The design follows the evidence summarised in `docs/research.md`.

v0.1 is a single-user HTTP API plus a responsive web client. Native mobile and shell clients come later, and offline web use is a later PWA task.

## Read this first, in order

1. This file.
2. `docs/spec/v0.1.md`: what v0.1 does, the data model, state transitions and API. For web work, `docs/spec/web.md` covers the client screens and interaction rules.
3. `docs/decisions.md`: every backend and product decision, with its `D##` ID, plus any later changes. For frontend work, `docs/frontend-decisions.md` holds the `F##` decisions. Read only the rows your task touches.
4. `docs/research.md`: only when a task touches product behaviour (what users see, defaults, wording).
5. The [Oriel project board](https://github.com/orgs/orielwork/projects/1) and the pinned [v0.1 roadmap](https://github.com/orielwork/oriel/issues/37): every piece of remaining work, one issue each. Check them (`gh project item-list 1 --owner orielwork`) before proposing anything the repo looks like it is missing, and pick work up in **Step** order. New work goes there as an issue, never into a file in the repo, with a milestone (`v0.1`, `v0.1 review` or `Later`) and a **Track** (`Core`, `Decision`, `Side`, `Review` or `Later`); a core item also gets a **Step**, and a sub-issue link from the roadmap when it's in `v0.1`. Nothing from `Later` starts until `v0.1 review` is closed.

## Rules

1. **The repo is the source of truth.** If a decision or status change isn't written here, it didn't happen. Conversations elsewhere are where ideas get worked out, and this repo is where they're recorded.
2. **Decided means decided.** Don't change behaviour that contradicts `docs/decisions.md`, `docs/frontend-decisions.md` or the spec. If you think a decision is wrong, stop and raise it. To change one, add a new row to the "Changes" section of the owning log (`docs/decisions.md` for backend and product, `docs/frontend-decisions.md` for frontend) with a new ID, the ID it replaces and why, update the spec, and do it in its own PR.
3. **Decision IDs stay in `docs/`.** `docs/decisions.md`, `docs/frontend-decisions.md`, the specs and the research table are the only places `D##` and `F##` IDs belong. Never put them in code, comments, tests, config or the Status section below. Write the reason in plain words instead, so the code reads without a lookup table.
4. **Coding agents implement, decision agents decide.** If the spec is ambiguous or contradicts itself, flag it in the PR description and ask; never resolve it silently.
5. **Respect the non-goals.** Don't add anything listed under "Non-goals" in the spec, however small.
6. **Core stays pure.** `packages/core` has no I/O, no framework imports and no runtime-specific APIs. Cloudflare-only or Bun-only code lives behind adapter interfaces.
7. **Imports.** Inside `packages/core`, `packages/db`, `packages/api` and `apps/server` use that package's own alias (`@core/*`, `@db/*`, `@api/*`, `@server/*`), mapped in `tsconfig.base.json` only; `apps/web` uses `@/*` for its own `src`, mapped in its own `tsconfig.json` and `vite.config.ts`. Across packages use the `@oriel/*` name.
8. **Routes define the contract.** After changing any route, run `pnpm openapi` and commit `packages/api/openapi.json` in the same change; CI fails when it is stale.
9. **Comments explain why, or they do not exist.** The default is no comment. Write one only when a careful reader would otherwise get it wrong: a constraint from outside the code, a trade-off, or why the obvious alternative was rejected. Never describe what the code does or how it does it; names, types and tests carry that, and anything longer belongs in `docs/`. If a branch needs a comment to make sense, try reshaping the code first. These all get deleted on sight:
   - restating a type or format: `/** A date in the workspace's day, YYYY-MM-DD. */`
   - explaining an option a reader can look up: `// h23 rather than hour12: false, which reports midnight as 24`
   - narrating the next line: `// skip rejected events`, `// one session at a time`
   - section dividers, column glosses (`// UTC ms`, `// display name`) and TODOs; open work goes in a GitHub issue.
10. **Update the Status section below** at the end of every task, in the same PR as the code.
11. **Never commit secrets.** Real tokens go in `.env`, which is git-ignored. `.env.example` lists the variable names and their defaults only.
12. **No em dashes**, in code, docs, commit messages or pull requests. Use a colon, a comma, parentheses or a new sentence.

## Stack

TypeScript · Bun · Hono + @hono/zod-openapi · Drizzle with @libsql/client (a SQLite file or hosted SQLite) · pino · Zod · pnpm workspaces + Turborepo · Vitest · Biome.
Web: React · Vite · Tailwind CSS · shadcn/ui on Radix · TanStack Query · React Router · React Hook Form · openapi-fetch.
Nothing here is hand-written when a maintained library does it: ids come from `uuid`, rate limiting from `rate-limiter-flexible`, timeouts, body limits and IP rules from Hono's own middleware.
Full reasoning is in the decision logs. Versions are pinned exactly; bumping one means adding a `minimumReleaseAgeExclude` entry in `pnpm-workspace.yaml`.

## Repository layout

```
packages/core     domain types, state machines, day/duration logic. Pure, no I/O
packages/db       Drizzle schema, migrations, SQLite repository
packages/api      Hono routes, Zod schemas, OpenAPI, createApp(adapters)
apps/web          React web client: screens, forms, generated API types
apps/server       Bun entry: config, logging, libSQL client, migrations on start
docs/             specs, decision logs, research
assets/           images the README and the docs site point at
```

Packages are source-only: each one is imported through its `exports` map straight
from `src/index.ts`, so only the apps have a build step. Every package carries its own
`tsconfig.json`, `vitest.config.ts` and scripts; Turborepo runs them (`turbo.json`),
Biome is configured once at the root (`biome.json`).

## Commands

```
pnpm install
cp .env.example .env   # set ORIEL_TOKEN; apps/server reads this root file

pnpm dev          # apps/server with reload, on http://127.0.0.1:8787
pnpm check        # lint + typecheck + test, the same three CI runs
pnpm test         # vitest in every package, through turbo
pnpm test:watch   # vitest watch across all packages at once
pnpm typecheck    # tsc --noEmit in every package
pnpm lint         # biome check
pnpm lint:fix     # biome check --write
pnpm build        # bundle apps/server into apps/server/dist
pnpm db:generate  # drizzle-kit: SQL migrations from the schema
pnpm openapi      # regenerate packages/api/openapi.json from the routes
```

A Nix dev shell (`flake.nix`, `direnv allow`) provides bun, node, pnpm and sqlite.
Run `pnpm check` before opening a PR; CI additionally runs `pnpm build` and checks
that `packages/api/openapi.json` still matches the routes.

## Branches and releases

Two long-lived branches:

- **`main` is production and nobody pushes to it.** It only ever moves by merging
  `develop`, and every commit on it is a released version.
- **`develop` is staging.** Work lands here, from feature branches or directly.

```
feature branch ──PR──▶ develop ──Release workflow──▶ PR ──▶ main ──▶ tag v0.1.0
```

**The only other branches are ones with active, unmerged work**, locally and on GitHub.
GitHub deletes a branch in this repository when its pull request merges, when
auto-delete is on. It may not delete a branch in a fork, so delete it there if it
is still listed: `pnpm branches:tidy` skips branches whose upstream still exists.
After a merge, run `pnpm branches:tidy`: it prunes remote-tracking refs and deletes
every local branch whose remote is gone and whose commits are all in `develop` (or
`upstream/develop` in a fork), and reports any it keeps. Remove a worktree once its
branch merges, and delete abandoned branches instead of leaving them.

**A pull request into `develop` merges, with a merge commit, as soon as CI passes and every
CodeRabbit finding is either fixed or filed as an issue**; that needs no further sign-off.
Reply on each CodeRabbit thread with what was done. CodeRabbit reviews only non-draft pull
requests into `develop` or `main`, at most one an hour, so ask with `@coderabbitai review`
once its limit resets.

CI, in `.github/workflows`:

- `check.yml` runs lint, typecheck and tests on every pull request into `main` or
  `develop` and on every push to either. A second job rejects any pull request into
  `main` that doesn't come from `develop`.
- `release.yml` is run by hand from `develop` with a `patch`, `minor` or `major`
  bump. It re-runs the checks, sets that version in the root and all four package
  manifests, commits it to `develop`, then opens the `develop` → `main` pull request.
- `tag.yml` watches `main`: once the release pull request lands it tags
  `v<version>` and cuts a GitHub release with generated notes. It skips silently if
  the tag already exists.

Merge the release pull request with a **merge commit**, not a squash, so `develop`
and `main` stay in step. Shared toolchain setup lives in `.github/actions/setup`.

## Status

_Rewrite this section (don't append) at the end of each task. Keep it under one screen._

- **Done:** every v0.1 decision is settled, including the capture-to-done rebuild, and both
  specs agree with them. `packages/core` holds the ports, domain types, capture/task/session
  state machines, steps, day and older-list logic, session durations, the client-time rule,
  rank generation and activity types. `packages/db` has eight tables with check constraints
  and delete rules, five migrations, and the repository for workspace, captures, tasks, steps,
  sessions, close, stats, deletes, restores, purge and payload clean-up. `packages/api` serves
  workspace, captures, tasks, steps, sessions, close, stats, activity erase and delete/restore,
  with bearer auth except health and OpenAPI. `apps/server` migrates, seeds
  `My Workspace`, cleans up, serves the web build at `/` with an SPA fallback, and drains on
  shutdown.
- **What the rebuild changed:** captures carry one state field, `processed_at`, and nothing
  links a capture to a task in either direction. Processing converts rather than classifies, so
  it writes each task's title, description, first step and deadline; dismissing is processing
  into no tasks. `next_action` is read from the first incomplete step, never stored, which is
  why `steps` and the `draft` status exist. **The first-step rule spans two tables, so the task
  state machine enforces it**, gating every entry into `open` rather than standing over an open
  task, so completing a last step leaves the task open until the user ends it.
  `purge_after_days` is null by default, meaning the trash never empties on a timer.
- **Web:** login, sidebar, session bar, settings, theme and motion are unchanged. Inbox reads
  the four capture views, and processing asks for a first step it never pre-fills. Tasks,
  Stats, Focus and Triage are still placeholders. `pnpm check` is green (469 tests).
- **Repo furniture:** CI runs the two-branch flow (`check.yml`, `release.yml`, `tag.yml`) and
  fails when `packages/api/openapi.json` is stale. Deferred work and open questions live on the
  public Oriel project board; there is no to-do file in the repo. GitHub deletes branches
  merged in this repo, and `pnpm branches:tidy` clears local copies.
- **The capture surface is finished:** #74 served all three processing shapes:
  making tasks, dismissing, and addressing a capture's text to an existing task, which writes
  over that task's description and logs the association for analysis only. **The response names
  the description it wrote over**, so an undo can put it back from the response alone, with no
  stored state. Clearing Processed is a bulk delete to the trash under one shared deletion
  token, with `before=` naming a workspace day, found by searching the day function rather than
  computing a zone offset so a skipped or repeated start hour still has one boundary.
  Permanent deletion is still to come.
- **The task surface is finished too:** #75 added the six step endpoints, so steps round-trip
  over HTTP. Drafts and the planning fields already shipped, which is why the issue was smaller
  than its title. Reordering sends position intent and the server generates the fractional
  index, the same mechanism task rank uses, so there is one ordering mechanism and not two.
  A step change answers with both the step and its task, because adding one can revive a done
  task and completing one moves `next_action`. The transition table alone decides what a new
  step revives: only a done task, while a draft stays a draft and a dropped task stays dropped.
  Completing a step never completes its task. A step is one line wherever one is written, the
  step routes and both `first_step` doors alike.
- **The activity log now says what it means:** #77 renamed the three `item_*` types to
  `capture_*`, matching the column renamed a migration earlier, and added the three permanent
  deletion types ahead of the trash work that will write them. The sweep is **derived**: a day
  counts as processed when it holds at least one processing event, so a day whose inbox was
  already empty reads as unprocessed, which is correct because there was nothing to process.
  `POST /v1/sweep` and `POST /v1/review` are gone with the `recordActivity` port behind them,
  and both types left the enum rather than lingering as types nothing can write. Migration 0004
  rewrites the stored strings and drops the sweep and review rows; it is hand-written because
  the type column carries no check constraint, so the enum is a TypeScript fact and
  drizzle-kit sees no schema change to infer.
- **Next:** the rest of the rebuild, in Step order: delete against delete-permanently with the
  trash (#76), which is blocked on two rulings, then the web side, the Inbox, Older and
  Processed views (#78), the processing form (#79), a task's description and steps (#80), Plan
  mode (#81), Close with the day-progress readout (#82) and steps during a session (#83). The
  release (#33) follows. The web issues opened before the rebuild (#60, #62, #64, #69, #70)
  have not been checked against the new flow yet. `apps/web/src/api/schema.d.ts` is generated
  by hand from the OpenAPI document and no CI job checks it, so it is stale and regenerating it
  breaks the web typecheck: the processing toast still reads only the tasks shape and never the
  one that adds to a task (#102).
- **Open questions:** each is an issue on the project board: how an undo is tied to the delete
  it acknowledges (#68), the inbox count (#61), whether a superseded decision row gets a
  pointer to the row that replaced it (#24), and the docs root (#7).
  Later ordering/research questions are tracked as #43 to #46.
  Both contradictions in `docs/spec/v0.1.md` are now settled: the first-step rule gates entry
  into `open` rather than standing over an open task, and processing requires a title and a
  first step on every task it creates, an already-done one included. Five decisions are still
  open: the restore-token contract (#94) and permanently deleting a standalone session (#95),
  both belonging to the trash and both blocking it, which step changes other than adding one
  move a task's status (#98), whether a session records the step it opened on (#100), which
  decides what the Focus screen follows, and whether `GET /v1/stats` stays in v0.1 (#101),
  where the spec says it is out and the code serves it, tested. #96 collects five stale
  statements across the proposals, specs and decision log that need correcting but no ruling.
  Blocked: the organisation forces a read-only `GITHUB_TOKEN`, so `release.yml` can't
  push or open its pull request (#11).
