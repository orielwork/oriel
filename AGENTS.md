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
8. **Routes define the contract.** After changing any route, run `pnpm openapi` and `pnpm --filter @oriel/web api:types`, and commit `packages/api/openapi.json` and `apps/web/src/api/schema.d.ts` in the same change; CI fails when either is stale.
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
pnpm --filter @oriel/web api:types   # regenerate the web client's types from that document
```

A Nix dev shell (`flake.nix`, `direnv allow`) provides bun, node, pnpm and sqlite.
Run `pnpm check` before opening a PR; CI additionally runs `pnpm build` and checks that both
generated files are current, `packages/api/openapi.json` against the routes and
`apps/web/src/api/schema.d.ts` against that document.

Migration SQL comes from drizzle-kit, never from a hand-made file. Two cases it cannot
infer need `drizzle-kit generate --custom` and SQL written into the empty file it
prepares: a table or column rename, which it would otherwise drop and recreate, losing
the data, and a data-only change, where the schema is unchanged and it has nothing to
diff. Either way the journal entry and the snapshot beside it stay machine-generated,
and the pull request says why the file was written by hand.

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

- **Built.** `packages/core` holds the ports, domain types, the capture, task and session state
  machines, steps, day and older-list logic, session durations, the client-time rule, rank
  generation and activity types. `packages/db` has eight tables, five migrations and the
  repository. `packages/api` serves workspace, captures, tasks, steps, sessions, close and its
  preview, stats, activity erase, delete and restore, with bearer auth except health and OpenAPI.
  `apps/server` migrates, seeds `My Workspace`, cleans up, serves the web build at `/` with an SPA
  fallback, and drains on shutdown. **Web:** login, shell, settings, all three capture views, the
  processing form, Tasks and its four views, task detail with steps, Plan mode, the day-progress
  readout, Focus and the trash. Close is the last placeholder. The sidebar search opens a command
  palette for screens and views and for captures and tasks already loaded in this session. `pnpm check` is green (586 tests).
- **Invariants that are easy to break by accident.** Each one cost something to arrive at:
  - **Nothing links a capture to a task, in either direction.** The association is an activity
    row, for analysis only. A foreign key would undo the point of the rebuild.
  - **The first-step rule gates entry into `open`, and nothing else.** An open task may have no
    incomplete step, which is what completing its last one leaves, and it can still be planned.
    Draft, done and dropped are exempt, so an already-done task is created with no step at all.
    `next_action` is read from the first incomplete step, never stored.
  - **A step is one line at all three doors**, the step routes and both `first_step` doors.
  - **Two list orders, one rule:** a queue you must drain reads oldest first, a pool you search
    reads newest first. Every view asserts its order across several rows.
  - **Delete events are written on permanent deletion only**, never on a soft delete. Permanent
    deletion takes a live row or a tombstoned one, with no prior soft delete required.
  - **The restore token is optional:** sent, it must match, which is what reverses a Clear
    Processed; omitted, it restores any deleted record, which is what the trash and a toast undo
    do. The client never reads a tombstone back to find a token it never saw.
  - **A day is a query context, not an entity.** The workspace computes `current_day`; the client
    chooses which day it asks about through an optional `date`. The backlog is measured against
    the requested date, which is what makes planning a chosen day possible. The close takes no
    date, because closing tomorrow has no undo. Cached lists are keyed by the date asked for.
  - **A failed refresh keeps what was last read** rather than replacing the screen with an error,
    which is what protects text being typed underneath it.
  - **The shared request helper decides on the response status, not the body.** An empty error
    body reads as no error at all, which once made a refused write look like a successful one.
  - **The day-progress readout is feedback, not a prod towards finishing.** An empty day reports
    no fraction. Its wording and presentation have to stay on that side of the line.
  - **Reading the day writes nothing**, including the hourly clean-up that runs in middleware
    ahead of every other authenticated request.
  - **The Inbox badge is bounded and independent of browsing.** Exact from 1 to 9, then `9+`,
    counted from the first page only, so loading another page never moves it. Nine is a design
    judgement about a state cue rather than an arrears figure, not a pagination limit or a research
    finding.
- **Repo furniture.** The README opens with `assets/banner.png`, which is checked in beside it.
  CI runs the two-branch flow and fails when either generated file is stale,
  `packages/api/openapi.json` or `apps/web/src/api/schema.d.ts`; regenerate the second with
  `pnpm --filter @oriel/web api:types`. Deferred work lives on the project board, never in a file
  here. `pnpm branches:tidy` clears merged local branches. **`apps/web` and `packages/db` set
  their own 15s test timeout**, because jsdom with user-event and two starts racing for one SQLite
  file both outlast vitest's 5s default once turbo tests every package at once; a timeout there
  means contention, so raise nothing further without reading the failure. **`apps/web` also caps
  its worker pool at four**: one worker per file on eight cores, beside four other suites, took
  files that run in four seconds on their own past the timeout. If web tests start timing out
  again, that cap is the thing to look at, not the timeout.
- **The trash is one view, not one per kind.** Deleted captures and tasks sit under their own
  headings in the Deleted view of Inbox, and an empty trash says so once rather than each half
  answering for itself. A row there offers restore and delete-permanently and nothing else:
  **a deleted record keeps the status it was deleted with**, so anything keyed off status alone
  would offer to process a deleted capture or start a session on a deleted task. Restoring sends
  no token, since picking a row identifies the record, and the row leaves the list before the
  request answers, because that list is the only place the action is visible. **Opening a row
  there asks for the tombstone**: a capture detail that does not say `deleted=true` answers 404
  for the very record it has a row for, and the two live under different cache keys. Retention is
  read from the workspace, so one that purges nothing says exactly that, and it outlives the empty
  state. **Emptying the trash in one action is not built**: the API permanently deletes one named
  record only, and the bulk shape is a decision (#137).
- **The capture control is split, and the button half never asks a question.** Clicking it
  captures and `C` captures; a caret offers Capture or New task, on the phone header too, beside
  Inbox's New capture action without a second capture button. The task composer asks for a title
  and a first step and nothing else, which are what a task cannot be open without, and the Tasks
  header's New task opens the same one. **Capture must stay a fork with no decision in it**: that
  is the research rule the split exists to keep. The composer sends a client-generated id so a
  lost reply cannot make a retry create a second task, and global shortcuts yield while a dialog
  or menu is open. Closing either dialog returns focus to the caret when it was opened from one,
  since a menu item unmounts on selection.
- **Next, in Step order:** the release (#33), which #11 blocks. Nothing else in v0.1 is stepped.
  #64 bulk actions are deferred for v0.1 (D113); the feasible client slices shipped (ellipsis hidden,
  loaded-row `q` filter). D115 and D116 are decided but not implemented in code yet. **Issue bodies here go stale faster than the code, and #69 was
  the worst case yet**: it claimed to reverse a decision already reversed in the frontend log,
  was marked blocked by an issue that had closed, and described captures in pre-rebuild
  vocabulary, when most of what it asked for was already built and only needed reaching. #70
  named a route that no longer exists. Read the source before the issue, every time.
- **Open questions, each an issue on the board, none to be settled in code.** Which step changes
  move a task's status (#98); whether a session records the step it opened on (#100), which is
  why Focus records nothing of the kind. Smaller: the undo-to-delete tie (#68), pointers on
  superseded decision rows (#24), the stale activity names waiting on it (#104), what a downgrade
  promises (#105), the docs root (#7), where urgency comes from (#116), and ordering questions #44
  to #46. Known gaps with issues: held processing drafts are lost when processing fails (#113), no
  task view returns every open task so the picker misses deferred ones (#114), and step reordering
  is unbuilt.
- **Decided this cycle (docs recorded, code may still follow).** #64 bulk actions deferred for v0.1
  (D113). #137 empty-trash endpoint shape decided but implementation deferred (D114). #121 cascaded
  session removals write one `session_deleted` event per removed session (D115, code pending).
  #122 permanent deletes reserve ids with minimal tombstones that survive activity erasure (D116,
  code pending). #101 stats stays in v0.1 and docs reconciled (D117, F26).
- **Blocked:** the organisation forces a read-only `GITHUB_TOKEN`, so `release.yml` cannot push or
  open its pull request (#11). Nothing in the repo can route around it.
