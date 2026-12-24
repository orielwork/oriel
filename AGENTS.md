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

- **Done:** v0.1 spec and decisions are settled through ordering, close, stats, delete and
  the web client, navigation included. `packages/core` holds ports, domain types,
  item/task/session state machines, workspace-day and archive logic, session durations, the
  shared client-time rule, fractional rank generation and activity types. `packages/db` has
  seven tables with check constraints and foreign-key delete rules, three migrations and the
  repository for workspace, items, tasks, sessions, close, stats, deletes, restores, purge
  and payload clean-up. `packages/api` serves the v0.1 contract: workspace, items, tasks,
  sessions, close, sweep, review, stats, activity erase and delete/restore, with bearer auth
  except health and OpenAPI. `apps/server` migrates, seeds `My Workspace`, cleans up, serves
  the web build at `/` with an SPA fallback, and drains on shutdown.
- **Web shell:** token login validated against the workspace, the key kept in browser storage
  with a 30-day expiry, logout and 401 handling. A resizable sidebar whose width and collapsed
  state persist, with a hover reveal when collapsed and a focus-trapped drawer on phones,
  three primary rows (Inbox, Tasks, Stats) with the unprocessed count on Inbox, a collapsible
  Views group, a two-key `G` sequence per row, the session bar and the workspace switcher.
  Each screen opens with a two-row header: name, count and actions, then its views as
  URL-backed tabs; on phones that header also carries capture. Settings takes over the sidebar
  with its four sections, of which appearance and the workspace values are live. Theme and
  motion are preferences applied before first paint, alongside 404 and error views.
- **Inbox:** the oldest-first list over the item cursors, with empty, loading and error states
  and a retry. Processing takes one item into a task with its next action, or into a reference,
  a discard or done now, optimistically and with a rollback toast. The Archive view lists
  references and items that aged out: a reference is reopened back into the unprocessed
  state, and an aged-out item is processed like any other. Deleting reads the tombstone back for
  its token and offers an undo. An item opens as a drawer on desktop and a page on a phone,
  carried in the URL as `?item=`. Capture works from the sidebar, the screen header on phones
  and the `C` shortcut. Tasks, Stats, Focus and Triage are still placeholders.
  `pnpm check` is green (381 tests).
- **Repo furniture:** CI runs the two-branch flow (`check.yml`, `release.yml`, `tag.yml`)
  and fails when `packages/api/openapi.json` is stale. Deferred work and open questions
  live on the public Oriel project board; there is no to-do file in the repo. GitHub
  deletes branches merged in this repo, and `pnpm branches:tidy` clears local copies
  (a fork branch that still exists is kept).
- **In progress:** the specs now describe the rebuilt capture-to-done flow while every package
  still implements the old one, so the Done bullets above say `items`, Archive and Stats on
  purpose until the rebuild lands.
- **Next:** the rebuild, in Step order: the schema (#73), capture routes and the four views
  (#74), step routes, drafts and the planning fields (#75), delete against delete-permanently
  with the trash (#76), the activity log with the sweep derived (#77), then the web side, the
  Inbox, Older and Processed views (#78), the processing form (#79), a task's description and
  steps (#80), Plan mode (#81), Close with the day-progress readout (#82) and steps during a
  session (#83). The release (#33) follows. The web issues opened before the rebuild (#60,
  #62, #64, #69, #70) have not been checked against the new flow yet.
- **Open questions:** each is an issue on the project board: how an undo is tied to the delete
  it acknowledges (#68), the inbox count (#61), whether a superseded decision row gets a
  pointer to the row that replaced it (#24), and the docs root (#7).
  Later ordering/research questions are tracked as #43 to #46.
  Blocked: the organisation forces a read-only `GITHUB_TOKEN`, so `release.yml` can't
  push or open its pull request (#11).
