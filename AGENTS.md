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

- **Done:** every v0.1 decision is settled, and the specs, the decision log and the proposals no
  longer direct anything that contradicts them. `packages/core` holds the ports, domain types,
  capture/task/session state machines, steps, day and older-list logic, session durations, the
  client-time rule, rank generation and activity types. `packages/db` has
  eight tables, five migrations and the repository. `packages/api` serves workspace, captures,
  tasks, steps, sessions, close and its preview, stats, activity erase and delete/restore, with bearer auth
  except health and OpenAPI. `apps/server` migrates, seeds `My Workspace`, cleans up, serves the
  web build at `/` with an SPA fallback, and drains on shutdown. **The capture and task surfaces
  are complete over HTTP**: all three processing shapes, the four capture views, clearing
  Processed, and the six step endpoints. `pnpm check` is green (553 tests).
- **Five things that are easy to undo by accident:**
  - **Nothing links a capture to a task, in either direction.** The association lives in an
    activity row, for analysis only. A foreign key would undo the point of the rebuild.
  - **The first-step rule gates entry into `open`**, and nothing else. A task already open may
    have no incomplete step, which is exactly what completing its last one leaves, and it can
    still be planned. Draft, done and dropped are exempt by that same rule, so an already-done
    task is created with no step at all. `next_action` is read from the first incomplete step,
    never stored.
  - **A step is one line at all three doors**, the step routes and both `first_step` doors.
  - **Two list orders, one rule:** a queue you must drain reads oldest first, a pool you search
    reads newest first. Every view asserts its order across several rows.
  - **Delete events are written on permanent deletion only**, never on a soft delete.
- **Web:** login, sidebar, session bar, settings, theme and motion work. All three capture views
  read correctly: Inbox and Older oldest first, Processed newest first and saying when each was
  dealt with, and Older stays out of the Inbox count. The processing form pre-fills the title and
  description and nothing else, never the first step, stops asking for one once the capture is
  marked already done, and says "Not relevant" everywhere the API says `dismiss`. **It offers no
  deadline field**: a capture carries none to copy, and where urgency should come from is held
  open as research rather than guessed (#116). **Create more holds each task
  client-side rather than sending it**, because a capture is processed once and every task it
  became travels in that one request. Adding to a task picks from a filter over titles and then
  offers the capture's full text to keep or trim, since that write replaces a description rather
  than appending to it. **No task view returns every open task**, so the picker reads Today and
  Backlog together: a task planned for a later day is in neither and cannot be picked (#114).
  **Tasks lists its four views**, Today by rank, Backlog newest first, Done and Drafts, and a
  task can be completed, dropped, reopened or promoted from a row. Drafts say "Unfinished"
  without being made prominent, and the Tasks row carries no count, since only Inbox may.
  **Opening a task shows its description as markdown and its ordered steps**, with the first
  incomplete one marked as the next action. Steps are added one at a time, from a field that asks
  for the next thing and never for a list, and can be edited in place, completed, uncompleted and
  deleted. The renderer emits no raw HTML, so a description carries no markup into the page and
  needs no separate sanitiser. Step reordering is still to come. **Plan mode shows the day being
  planned and its candidates together**, both read for that date, so the backlog of tomorrow holds
  today's tasks and the size of a day is visible before it is committed to. Arranging sends
  position intent and the server generates the index, so no rank is typed or sent. Writes for one
  task are serialised, because the cue saves on Enter and on blur and two quick edits would
  otherwise land out of order with nothing to catch it. **The planner re-reads the day as it
  opens**: nothing refetches the workspace on its own, so a tab left open past midnight would
  otherwise plan into yesterday. A cue follows a value changed elsewhere unless it is being edited,
  since the row survives a refetch and blur would write the old text back over the new one. Each
  column answers for its own query, so a failed day is never shown as a day with nothing in it.
  **Triage is now Close**, named and described for the one thing it does, and it no longer shares a
  key sequence with Drafts, which had silently cost Drafts its keyboard route; a test now fails on
  any repeated key rather than waiting for someone to notice a dead shortcut. Close is still a
  placeholder. **The sidebar still carries a Stats row
  the frontend decision log says to drop**, which is left alone because it is the visible half of
  the unsettled question about whether the stats endpoint stays in v0.1 (#101).
- **Repo furniture:** CI runs the two-branch flow and fails when either generated file is stale,
  `packages/api/openapi.json` or `apps/web/src/api/schema.d.ts`. Regenerate the second with
  `pnpm --filter @oriel/web api:types` after any route change. Deferred work lives on the project
  board, not in a file here. `pnpm branches:tidy` clears merged local branches. **`apps/web` and
  `packages/db` set their own 15s test timeout**, because jsdom with user-event and two starts
  racing for one SQLite file both outlast vitest's 5s default once turbo tests every package at
  once; a timeout there means contention, so raise nothing further without reading the failure.
- **`GET /v1/close` says what closing would record, and closes nothing.** It answers with the
  day and `tasks_planned` exactly as the close writes them, plus that total split into
  `tasks_done`, `tasks_dropped` and `tasks_open`, the open ones being the pool a close divides
  between carried and returned. This is the data source the day-progress readout had none of, and
  the Close screen needs the same numbers, so the day has one definition rather than two.
  **Reading it must stay free of side effects**: no close event, no task change, no clean-up, and
  a test asserts the day does not read as closed afterwards. Focus time is not in it, which the
  frontend decision calling it optional allows. **The handler writing nothing was not enough**: the
  hourly clean-up runs in middleware ahead of every authenticated request, so a read of the day
  could be the request that purged tombstones and cleared payloads. `GET /v1/close` is excluded
  from that middleware by method and path, with one test proving an ordinary request still cleans
  up and one proving this one does not, since an exclusion no request exercises is worth nothing.
- **The day-progress readout lives in the screen header**, because that is the only part of the
  shell that survives a collapsed sidebar on desktop and a closed drawer on a phone, and always
  visible is the whole reason it is a readout rather than a screen. **A day with nothing planned
  gets no fraction at all**: it reads "Nothing planned for today.", never "0 of 0 done", because
  zero planned is not zero achieved and a fraction implies an expectation that was missed. The
  count appears only once the day holds a task. **It is feedback on where the day stands, not a
  progress indicator meant to push towards finishing**, and that is the line its wording and
  presentation have to stay on. Every task mutation invalidates the readout
  alongside the lists, through one shared call, so a mutation added later cannot refresh the lists
  and leave the readout showing a number that is no longer true. **The three invalidations start
  together**, because each waits for its own refetch and the day read is the slowest and the least
  urgent: in a row, a stalled read would hold the controls of a task whose write had already
  landed. **It also polls**, which the lists do not need: the header is never unmounted, so a tab
  left open past the workspace's day start would otherwise report yesterday until something
  happened to be written. **The readout is what gives way on a narrow header**, truncating so the
  capture and action buttons are never the thing pushed past the edge and clipped.
- **The Focus screen is built, and it is where a session is actually run.** It reads the running
  session and shows the task, its description and its steps. **The steps are split by what they
  are for rather than listed**: the first incomplete one stands under Now with the only Done
  control, the ones behind it sit quietly under Then, and finished ones are counted rather than
  listed, so a long task cannot turn the screen into the checklist the design excludes.
  Completing the step under Now advances the next action with no further request, which is the
  feedback the session exists to give. **Adding a step is a button that reveals one field and
  closes again**: a field standing open is a list asking to be filled in, which is the planning a
  session deliberately does not open with. Completing the last step leaves "No step left.", a
  resting state rather than an error, because the task stays open until the session is ended.
  Break, resume, interrupt with a note, end, and end-and-complete are all there, and the controls
  offered follow what the state machine allows, so a paused session is not offered a break.
  **Nothing started a session before this**, so the task row now carries one, and starting one
  goes to Focus because the session is the screen. **The control stays shut until the session read
  has answered**: not knowing whether one is running is not the same as knowing none is, and a
  start sent in that gap is exactly the refusal the control exists to prevent. A task in the trash
  is never offered one at all, because deleting keeps the status it was deleted with, so being
  open is not enough. **Which step a session worked on is not recorded**: that is the open
  decision in #100, and the issue's claim that it already happens is stale.
- **Three things the session screen gets right that are easy to undo.** The steps are the one list
  polled besides the active session, because the screen stays open on them and another client can
  move them underneath it; the task detail still asks once, so the poll is passed in rather than
  built into the hook. **A failed refresh keeps what was last read** on the session, the task and
  the steps alike, since replacing the screen with an error would throw away a step being typed
  underneath it. **A note sent with an interruption is written as a capture**, so it refreshes the
  captures as well as the session, settled rather than successful, because a request that answered
  nothing may still have been the one that created it. The shared request helper now decides on
  the response status rather than on the body: an empty error body reads as no error at all, which
  made a refused write look like a successful one.
- **The session bar names the task it is on**, read from the task rather than carried in the
  session payload, so renaming a task cannot leave a stale copy travelling with the session. It
  went on a second line, which the bar grows only once the title has been read, because **the
  state has to keep its own words**: a dot alone leaves a paused session looking like a running
  one to anyone who cannot see the colour. The elapsed time stays wall-clock time since the
  session started, which is what the spec means by elapsed, and the session's controls stay on
  Focus rather than being repeated in the bar.
- **Next, in Step order:** the Deleted view (#69) and capturing a task from the capture control
  (#70). The release (#33) follows. A task's description and steps (#80), the Tasks screen
  (#123), Plan mode (#81), Close (#82), steps during a session (#83) and the session bar's task
  name (#62) are done. The capture views (#78) were already built and the issue is now closed.
  **The Tasks screen was missing from the plan entirely**: #80, #81 and #82 all assume it and no
  issue owned it, so it was filed as #123, built, and the later steps renumbered behind it. The
  web issues opened before the rebuild (#60, #64, #70) have not been checked against the new flow.
  **#69's body is stale twice over**: it is marked blocked by #58, which closed on 2026-12-22, and
  it still describes captures with the pre-rebuild vocabulary. It also reverses the no-Deleted-screen
  clause in the frontend log, so it needs its own pull request.
- **Deleting is two operations, and both are built.** `DELETE …/permanent` on a capture, a task or
  a session removes it with everything that cascades from it, writes the one delete event, and
  moves the resync marker, which only ever goes forward even when several removals land on the
  same millisecond. **It takes a live row or a tombstoned one**, with no prior soft delete: a
  precondition would add a round trip to the same decision rather than a second one, and would
  leave a row in the trash the user believes is gone if the client died between the two writes.
  **The web client offers it on any capture, trash or not**, behind an alert dialog that quotes
  the capture and says there is no undo, which is the only thing standing in front of the data.
  Removing a live task ends its active session first, which is the log's only chance to record
  the time that session measured before the row goes. Confirming is the client's job, and the
  confirmation names what goes. **The restore token is optional:** sent it must match,
  which is what reversing a Clear Processed does with the batch token; omitted it restores any
  deleted record, which is what the trash and a toast undo do. The web client no longer reads a
  tombstone back to find a token it never saw, so an undo is always offered.
- **A day is a query context, not an entity.** The workspace owns what today is and reports it as
  a computed `current_day`; a client owns which day it asks about, through an optional `date` on
  the task views that defaults to it. The view once called `today` is `planned`, and the backlog
  is measured against the requested date rather than the real one, which is what makes planning a
  chosen day possible at all. The close takes no date and stays on the server's own day, because
  it is a lifecycle operation and closing tomorrow has no undo. **Built**, so #81 can be rebuilt
  on it: the backlog of tomorrow holds today's tasks, which is what a planner needs and what the
  reverted one could not see. The client keys a cached list by the date it asked for, since one
  day's list served under another is the failure this invites.
- **Open questions, each an issue on the board.** Four decisions shape work: which step changes
  move a task's status (#98); whether a session records the step it opened on (#100); whether
  `GET /v1/stats` stays in v0.1 (#101), where the spec says it is out and the code serves it,
  tested; and whether a session removed inside a task's cascade writes its own delete event
  (#121), which only the named record gets today. Smaller ones: the undo-to-delete tie (#68), the inbox count (#61), pointers on
  superseded decision rows (#24), the docs root (#7), and
  ordering/research questions #43 to #46. Two decision rows still name activity types the
  rebuild renamed (#104), which waits on #24 settling whether a row is corrected in place or
  replaced, and what a downgrade promises is unanswered (#105).
  Blocked: the organisation forces a read-only `GITHUB_TOKEN`, so `release.yml` cannot push or
  open its pull request (#11).
