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
7. **Imports.** Inside `packages/core`, `packages/db`, `packages/api`, `apps/server` and `apps/worker` use that package's own alias (`@core/*`, `@db/*`, `@api/*`, `@server/*`, `@worker/*`), mapped in `tsconfig.base.json` only; `apps/web` uses `@/*` for its own `src`, mapped in its own `tsconfig.json` and `vite.config.ts`. Across packages use the `@oriel/*` name.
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
Web: React · Vite · Tailwind CSS · shadcn/ui on Radix · TanStack Query · React Router · React Hook Form · openapi-fetch · BlockNote for every markdown surface · react-day-picker for the calendar · dnd-kit for dragging a row to a new place.
Nothing here is hand-written when a maintained library does it: ids come from `uuid`, rate limiting from `rate-limiter-flexible`, timeouts, body limits and IP rules from Hono's own middleware, a month grid from `react-day-picker`, and pointer and touch dragging from `@dnd-kit/core`, `@dnd-kit/sortable` and `@dnd-kit/modifiers`.
Full reasoning is in the decision logs. Versions are pinned exactly; bumping one means adding a `minimumReleaseAgeExclude` entry in `pnpm-workspace.yaml`.

## Repository layout

```
packages/core     domain types, state machines, day/duration logic. Pure, no I/O
packages/db       Drizzle schema, migrations, SQLite repository
packages/api      Hono routes, Zod schemas, OpenAPI, createApp(adapters)
apps/web          React web client: screens, forms, generated API types
apps/server       Bun entry: config, logging, libSQL client, migrations on start
apps/worker       Cloudflare entry: Workers bindings, D1, rate limiting, scheduled clean-up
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
pnpm test         # vitest in every package, through turbo; db and api run again on D1
pnpm test:watch   # vitest watch across all packages at once
pnpm typecheck    # tsc --noEmit in every package
pnpm lint         # biome check
pnpm lint:fix     # biome check --write
pnpm build        # bundle apps/server and apps/worker, each into its own dist
pnpm deploy:cloudflare   # migrate and deploy the instance on Cloudflare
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

**A migration that rebuilds a table needs checking on D1.** D1 ignores `PRAGMA foreign_keys=OFF`,
so dropping a parent table with rows in it deletes the rows that hang off it. Adding a column is
safe. Anything drizzle-kit turns into a `__new_` table has to be tried on a D1 database with data
in it first.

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
- `docker-check.yml` builds the container image on amd64 and arm64 on every pull request into
  either, and runs `scripts/smoke-image.sh` against it. It publishes nothing.
- `release.yml` is run by hand from `develop` with a `patch`, `minor` or `major`
  bump. It re-runs the checks, sets that version in the root and every package
  manifest, commits it to `develop`, then opens the `develop` → `main` pull request.
- `tag.yml` watches `main`: once the release pull request lands it tags
  `v<version>` and cuts a GitHub release with generated notes, then publishes the image to
  `ghcr.io/orielwork/oriel` as that version and `latest`. It skips silently if
  the tag already exists.

Merge the release pull request with a **merge commit**, not a squash, so `develop`
and `main` stay in step. Shared toolchain setup lives in `.github/actions/setup`.
## Status

_Rewrite this section (don't append) at the end of each task. Keep it under one screen._

- **Built.** `packages/core` holds the ports, domain types, the capture, task and session state
  machines, steps, day and older-list logic, session timing, the client-time rule, rank
  generation and activity types. `packages/db` has nine tables, nine migrations and the
  repository. `packages/api` serves workspace, captures, tasks, steps, sessions, close and its
  preview, stats, activity erase, delete and restore, with bearer auth except health and OpenAPI.
  `apps/server` migrates, seeds `My Workspace`, cleans up, serves the web build at `/` with an SPA
  fallback, and drains on shutdown. **Web:** login, shell, settings, all three capture views, all
  four task views, the editable task panel with its steps, the day-progress readout, Focus,
  Activity and the trash, with the day's close as an action on the Planned view. No screen is a
  placeholder any more, and none is waiting to be built.
- **`pnpm check` is green**, and so is `pnpm build`.
- **One composer shell serves every form that makes something.** `components/ui/composer.tsx` is
  the card, the title line, the expand and close, the editor wrapper and the footer;
  `components/ui/markdown-editor.tsx` is the BlockNote wiring and the attach menu. The capture
  composer, the new-task composer, `process-dialog` and `add-to-task-dialog` are all built on it
  and differ only in footer controls and the rows under the editor. **Every one of them starts its
  first line flush at the card's edge**: the task picker that replaces the title line in
  `add-to-task-dialog` carries no leading icon for that reason, only a chevron at the end, and
  takes a negative margin so its hover still has something to fill. **A field inside a popover
  draws no box**, which is `bareFieldClasses` in `input.tsx`, shared by the editor's own forms and
  by the picker's filter. New task carries a title, a
  description, a required first step and a deadline token, with a create-more switch; the sweep
  forms add the already-done toggle and the held-task chips. **Making a task from a capture asks
  for the title and never proposes one**, and carries the capture's text into the description
  whole: a first line is not a name, and a field that arrives filled reads as finished and goes
  uncorrected. The already-done tick is a toggle rather than a token, keeping its size and taking
  a fill, and it empties and disables the first step behind it. Dismissing is not in that form at
  all: *Not relevant* is a row action, and the form that makes a task does not also unmake one.
- **Parking a composer as a draft is deliberate, with one exception.** A `Save as draft` control
  sits in each composer's header, shown exactly when there is a title, because a task cannot be
  filed without a name; it writes the draft, empties the form and closes. **Closing is not
  parking**, so the new-task composer keeps what is in it. The sweep is the exception: closing it
  rescues the tasks banked behind create more, which live only in memory until the single
  processing request goes, and the capture is left unprocessed and said so in the toast. An
  already-done entry is written `status = done`, since a draft cannot be finished. Two traps are
  already paid for: **the write belongs to the dialog, not the form**, because react-query drops
  an unmounted observer's callbacks and the sweep's form unmounts the instant it closes, so a save
  started there went through with nothing to say it had; and **parking has to empty the form**,
  because the new-task composer outlives its own closing and would otherwise offer the draft back
  and file a second copy. `use-save-drafts.ts` is the one writer. **The deadline token is
  an hourglass, not a calendar glyph**, because the control is about time running out rather than
  about picking a date, and it opens a month grid with Today, Tomorrow and Next week above it.
  `components/ui/calendar.tsx` wraps `react-day-picker` and names every element itself rather than
  importing the library's stylesheet, so the grid sits on the app's own tokens; today is marked
  with a ring rather than a fill so a day that is both today and the chosen one still reads as
  chosen. Every button that grid renders is a `type="button"`, which is what keeps choosing a day
  from submitting the composer, and a test holds that. **The month arrows are a child of `months`,
  not of `month`**, so `months` is what carries the `relative` they anchor to: one level too deep
  and they left the calendar and landed on the control above it. `calendar.test.tsx` pins both that
  and today's ring. **None of them shows
  the capture back as a preview**, because the description they open with is that text, parsed
  once with `tryParseMarkdownToBlocks` (which is synchronous in 0.59). **That round trip is
  lossy in one visible way**: a single newline comes back as a markdown hard break, a backslash
  before the newline. It renders correctly on every surface here, because they all read markdown,
  but the stored text is not byte-identical to the capture's. Sizing is two floors in
  `FLOORS`, `note` for a composer that is only an editor and `form` for one that also carries a
  field row.
- **Every BlockNote surface is overridden**, in `blocknote-view.tsx` and the three modules beside
  it: both toolbars, the slash, block and side menus, the table handles and extend buttons, the
  file panel and the link form. Icons are matched back to lucide from the one string BlockNote
  exposes, and the palette comes from mapping its `--bn-*` tokens onto the app's in `index.css`,
  which is what keeps menus and handles on the app's colours with no `!important` anywhere.
  **Two things had to be true for that mapping to reach anything, and neither was.** The names
  are the skin's, not the core's: the shadcn skin defines 467 `--bn-*` tokens on `.bn-root` from
  literal `oklch` greys of its own, so a mapping has to name those and win on source order, which
  it does; the core stylesheet's own tokens (quote, divider, placeholder, toggle, source popup)
  are all defined by the skin in terms of them, so they come along. And **the colour scheme has to
  be told, not guessed**: left to itself the library reads `prefers-color-scheme`, so choosing Dark
  on a light desktop left the editor alone in the app on light tokens. `BlockNoteView` now passes
  the theme provider's `resolvedTheme`, which is also what lets the library's own dark rule reach
  the eight content hues. Those hues are the one thing still on its literals, deliberately:
  nothing here can apply one, since the side menu offers deleting alone, the toolbar has no colour
  control, and a colour does not survive the markdown round trip.
  The side menu is a floating pill off the block's trailing edge, grip first; its controller drops
  the offset middleware, which was calibrated for BlockNote's own heading sizes and sat visibly
  low on a heading. Its menu offers deleting and nothing else: per-block colours are ten
  decisions in a box whose point is that writing costs none. Deleting reads destructive
  everywhere, through the skin's own `data-variant="destructive"` on the row element, because
  the skin throws on any prop it does not name. A form in the editor is the popover, not a
  bordered control inside one, and `Generic.Form.Root` swaps BlockNote's clipped submit for a
  visible check. **No editor form may submit the form it is embedded in**: a floating element
  with no portal target lands in the editor's wrapper, which is inside the composer's `<form>`,
  so applying a link once created the capture. Both halves are closed, the controllers portal to
  the composer's target and the editor's form stops propagation. A link in a composer is text
  first: only Ctrl or Cmd follows it. Resize handles are hidden, because a width never survives
  the markdown round-trip. **What is not built is URL validation.**
- **jsdom cannot see the editor's floating chrome at all**: floating-ui leaves a popover at
  `visibility: hidden` until it can measure, so a toolbar, menu or file panel that renders
  perfectly is invisible to `*ByRole`. Checking that work means `pnpm dev` and a browser.
- **Every question closes from one corner and on an outside press.** `components/ui/alert-dialog.tsx`
  is the shell (`AlertShell`, `AlertHeader`, `AlertActions`, `AlertAction`) that `ConfirmDialog` and
  the session's `EndDialog` are both built on, so the footer holds only the act being asked about.
  **The outside press is handled on the overlay, not on the content**, because Radix sets its own
  `onPointerDownOutside` and `onInteractOutside` on an alert dialog's content *after* the props
  given to it, so a handler passed there never runs; the ground is what closes it. The role stays
  `alertdialog`, which is what the tests query. `DialogCloseButton` in `dialog.tsx` is the same
  corner control for the plain dialogs, the day picker and the cue.
- **A pointer press on a row's label takes no focus.** `keepFocusOffPointer` in `lib/utils.ts` is
  one `preventDefault` on `mousedown`, shared by both row kinds: a browser redraws the focus ring
  on a focused element when its window comes back, so clicking a row and switching apps returned
  to a ringed row. Tab still focuses it, and still rings.
- **Focus is a ring that suggests and never forces.** `features/sessions/display.ts` is the one
  place that decides what the ring is showing: seven phases, finer than the session's four states,
  because focus past its suggestion and a break past its own are still `focus` and `break` to the
  server and neither is a state a session could be put into. `focus-ring.tsx` is the SVG, drained
  with a dash offset and coloured through `currentColor` so one token carries the ring, the dot
  and the words. **Overtime has a hue of its own** rather than amber or red: the only place
  urgency is admitted is a deadline inside a day, and a ring going red at twenty-five minutes
  would make every long sitting read as a failure. The chime is synthesised in `lib/chime.ts`, two
  soft notes, and **it only ever fires on a change of phase**, so arriving at a session already in
  overtime makes no sound. It can be switched off in this browser, because a sound you cannot
  silence is an alarm. The screen shows **two timers**, which is why both carry `role="timer"`:
  the ring counts the current stretch towards or past its suggestion, and the muted line counts
  how long the sitting has run.
- **Focus is a split screen like the Inbox and Tasks, and its steps pane is `StepList`.** The
  screen is `frameless` and assembles `PANE`, `useSplitPane`, `SplitHandle` and `DetailPane`
  exactly as `tasks.tsx` does; too narrow to split, the steps are a `DetailPage`. **Nothing about
  the steps is written twice any more**: the pane renders the task's own `StepList`, polled, so
  the tick, the inline rename, the handle's drag and its two moves, the destructive delete and
  the add row all come with it, and the bespoke column, drawer and folded count are gone.
  `focus-steps.tsx` keeps only what the narrow timer needs, the step being worked on and the link
  to the rest. **The first test to exercise a split in jsdom lives here**: `widenViewport()` in
  `test/render.tsx` is what gets past the 868px floor `useSplitPane` holds two panes to, since
  jsdom reports 1024 and the docked sidebar eats the difference. An element captured before the
  split opens is detached when it does, so a test scopes after awaiting the second pane.
- **A breadcrumb is a trail, and it names the way you came.** `DetailPage` takes a list of crumbs
  rather than one back link, because Focus hangs off Tasks and Tasks is read a view at a time: a
  crumb pointing at a bare `/tasks` sent you to Planned however you arrived. `focusHref` carries
  the originating view in `?from=`, which both the Focus crumb and the steps page read, so a task
  started from the Backlog reads **Backlog > Focus > Steps**. The crumb is a `nav` labelled
  Breadcrumb, which is what tells it apart from the sidebar row it usually duplicates, in a
  screen reader and in a test.
- **Interrupted time is its own measurement, its own phase and its own colour**, separate from
  break time in `SessionDurations`, in `activity_events`, in `daily_stats` and on the ring. It is
  the one pause with no suggested length, so its ring stands full and counts up rather than
  draining: an interruption is open-ended, and a countdown towards the abandonment limit would be
  the pressure the screen exists not to apply.
- **One reading drives the ring, the number and the caption.** `ringReading` returns the fraction,
  the time, whether it is counting up and what it is counting, all from the same branch, so the
  ring cannot drain while the words say something else. Every phase whose anchoring instant is
  missing falls back to the session's own length **and says so**, which is the bug that shape
  prevents: three separate functions once let a number count up under the word "left". The
  browser's clock is not the server's, so every span is held inside the window it belongs to in
  both directions.
- **The client does no session arithmetic.** `apps/web` does not depend on `packages/core`, so
  every instant the ring, the check-in and the break are read from arrives over the wire:
  `focus_since`, `check_in_due_at`, `break_due_at` and `abandoned_at` on the session itself. The
  rule lives once, in `sessionTiming`, which is also what the stored `session_ended` activity row
  is computed with, so a read and the stats cannot drift.
- **The check-in is the ring, not a card under it.** `CheckInPrompt` is what the ring's middle
  shows instead of the timer, cross-faded through the same `ViewTransition` everything else uses;
  `checkInNote` is the sentence that takes the line the phase's note stands on; `CheckInActions`
  are the answers, in the row the session's other controls are already in, with End still at the
  far end of it. The correction's slider is a popover rather than a row that opens under the
  buttons, so the centred column is the same height whether it is open or not: a card below the
  ring pushed the ring off centre and, on a short window, out of the pane.
- **The check-in's two times are `at` and `created_at`, and that is the whole trick.** A check-in
  says "I worked until `at`" and arrives at `created_at`; the stretch it closes counts in full and
  the next one starts at the arrival, so the gap between them counts as neither focus nor break.
  **Restarting the next stretch at `at` instead was the bug worth avoiding**: a seven-hour gap
  would have been credited a second capped hour the moment the answer landed. It needs no new
  column, and it is why `sessionDurations` reads an event's receipt time at all.
- **Invariants that are easy to break by accident.** Each one cost something to arrive at:
  - **Nothing links a capture to a task, in either direction.** The association is an activity
    row, for analysis only. A foreign key would undo the point of the rebuild.
  - **The first-step rule gates entry into `open`, and nothing else.** An open task may have no
    incomplete step, and it can still be planned. Draft, done and dropped are exempt.
    `next_action` is read from the first incomplete step, never stored.
  - **A step is one line at all three doors**, the step routes and both `first_step` doors.
  - **An already-done task may still carry its first step.** The route takes both and records the
    step as done, so the tick softens the field rather than emptying or disabling it.
  - **Two list orders, one rule:** a queue you must drain reads oldest first, a pool you search
    reads newest first. Every view asserts its order across several rows.
  - **Delete events are written on permanent deletion only.** Permanent deletion takes a live row
    or a tombstoned one, with no prior soft delete required.
  - **Unattested focus is capped and a forgotten pause ends the sitting, but a read never does
    it.** `GET` reports `abandoned_at` and leaves the row alone; the next write on the session,
    the next `POST /v1/sessions` and the hourly clean-up each end it first, backdated to where the
    pause began. `GET /v1/sessions/active` answers 404 for one the rule has finished, because
    handing it over would put a session on screen that every event is already refused on.
  - **The three focus limits are workspace columns, not constants**, because none of them came
    from the research. Only the break ladder (5, 8, 10 minutes) stays in `packages/core`.
  - **The restore token is optional:** sent, it must match, which reverses a Clear Processed;
    omitted, it restores any deleted record, which is what the trash and a toast undo do.
  - **A day is a query context, not an entity.** The workspace computes `current_day`; the client
    chooses which day it asks about through an optional `date`, and the backlog is measured
    against that date. The close takes no date. Cached lists are keyed by the date asked for. A
    deadline control reads `current_day` for its quick options rather than the browser's clock.
  - **A failed refresh keeps what was last read** rather than replacing the screen with an error,
    which is what protects text being typed underneath it.
  - **The shared request helper decides on the response status, not the body.** An empty error
    body reads as no error at all, which once made a refused write look successful. `receive`
    sits beside `send` for the writes whose answer the caller has to read.
  - **The day-progress readout is feedback, not a prod towards finishing.** An empty day reports
    no fraction.
  - **Reading the day writes nothing**, including the hourly clean-up in middleware.
  - **The Inbox badge is bounded and independent of browsing.** Exact from 1 to 9, then `9+`,
    counted from the first page only. Nine is a design judgement about a state cue.
  - **A `YYYY-MM-DD` day is a calendar date, not an instant.** `formatDay` parses and formats in
    UTC, because the local zone shifts it a day for anyone west of Greenwich.
- **The inbox list and its loading state are one geometry.** A row is 40px carrying one label and
  the age, `gap-0.5` from the next row; its actions sit over the age on hover or focus, with the
  full set behind an ellipsis that the right-click menu also opens. **The label is one thing, not two**: a titled capture shows its title and keeps its text
  for the detail, an untitled one shows the text in the muted colour the body has anywhere else,
  and nothing marks a captured link in the row. It is capped at `calc(100% - 7rem)` so a long line
  truncates before it reaches the age or runs under the absolutely positioned actions.
  **Nothing stands to the left of the label outside the selection mode**: the slot the box used to
  hold permanently is gone, so the label starts flush at the row's edge and the list reads against
  one left margin. The skeleton dropped that slot with it.
  **An open row menu is the same state as a hover and has to look like one.** The pointer has moved
  onto the menu and focus is inside it, portalled out of the row, so neither the hover nor the
  focus-within the rest of the row keys off still applies: the tint and the hidden age are driven
  off the menu's own open state as well. The actions are ghost buttons with nothing behind them,
  so an age left showing reads straight through them.
  **Closing that menu returns focus nowhere**: its trigger is an invisible point under the cursor,
  so handing focus back to it left the row reading as held open until something else was clicked.
  A right-click is a pointer gesture and the ellipsis is the keyboard door. `capture-skeleton.tsx` redraws that exact row, with fixed widths
  and a staggered pulse, so the list fades in where the placeholders stood. The same module holds
  the detail pane's skeleton and a placeholder for the detail header's actions, which otherwise
  reflowed when they arrived. **Anything that drifts from the real row turns the swap into a
  jump**, and this list reloads on every process, delete and undo.
- **Planned is two panels, and so is the Inbox: one module decides it.** `split-view.tsx` owns
  the `PANE` card, `useSplitPane` and the divider; `detail-pane.tsx` owns the detail header,
  its placeholder and the breadcrumbed page the pair collapses into. The split appears only where
  two 380px panes and a comfort margin clear the sidebar, so a phone gets the page and a narrow
  window gets the list. **Nothing opens in a sheet any more**: the task sheet was a modal over the
  list it came from, which is the wrong shape for a screen you work down. Escape closes the open
  task, unless what has focus is a field.
- **A task row is a capture row that carries a status.** Same 40px, same `gap-0.5`, same actions
  over the trailing slot with an ellipsis and a right-click behind them, and `task-skeleton.tsx`
  redraws it. The leading circle is the control: it completes an open task, reopens a finished
  one, and is not drawn at all for a row in the trash, where the change does not apply.
  **Neither a draft nor a deleted row carries a leading glyph**: the pen stood in a slot on every
  row of the Drafts view to say what the view's own name says, the trash glyph did the same on
  every row of the trash, and both pushed the list off the margin every other list reads against,
  so the skeleton takes `leading={false}` in those two views or the rows jump left as they resolve. The label is
  the title then the next action in muted type; the trailing slot carries **one** fact,
  and where the circle already draws the status that fact is a moment: a done task reports when it
  was completed, a draft when it was written, a cancelled task keeps the word (nothing records
  when it was cancelled, the schema tying `completed_at` to `done` alone), and an open one shows the
  deadline behind an hourglass, else the age. **The Planned view is ordered from the row**, by the
  same handle the steps use, and by nothing in any other view: every other list has an order of
  its own that a move would contradict. **Delete to trash was missing from the client entirely**
  until now, so the trash could hold task rows nothing in the app could put there.
- **The task panel is written in, not just read.** The title is a growing textarea, saved on the
  way out and never emptied; the description is the same BlockNote surface every other markdown
  gets, committed after a pause and on unmount; the deadline is the hourglass token; steps are
  added, renamed, ticked, reordered and deleted in place. **Two traps are paid for here.** The
  writes are plain calls rather than mutations, chained per task, because the panel can close
  mid-save and react-query drops an unmounted observer's callbacks. And **opening a task must
  write nothing**: the markdown round trip is lossy, so the baseline for "unchanged" is what the
  editor makes of the description, not the description itself; comparing against the stored text
  saved the re-serialised form over it the moment a task was opened. A test holds that, and so
  does a browser run. **The day and the cue are not written here**: the panel shows the planned
  day as a control that opens the planner on it, because committing one task at a time to a day
  is what the planner exists to prevent. **The panel shows what it can change and little else.**
  Reopen is a header button beside the menu, the way Complete already is for an open task, which
  leaves a finished task nothing but two destructive rows: the menu's separator is drawn only
  where something stands above it, so a draft and a finished task no longer open on a rule with
  nothing over it. The derived facts are gone, the next action because it is the live step in the
  list directly above it and Updated because it reported a save you had just watched happen, which
  is also why `useTaskEdits` no longer counts writes in flight; the cue and the carry count remain
  and draw their rule only when one of them is there. The column is `gap-4`, not `gap-6`, with a
  rule between the body and the steps doing what the larger gap was doing badly.
- **A task is dated from its row, and the label names the act.** A task with no day is offered
  `Plan for today` and `Plan for a day...`; once it has one, the same two controls read
  `Move to today` and `Move to another day...`, the dialog they open takes the same title, and
  the toast says Planned or Moved from a `moved` flag the caller passes, since only the caller
  knows which it was. `Take off the day` keeps its name and now stands next to **`Cancel task`**,
  which is what `Drop` became: two labels that could be read as one act are now the only pair on
  the screen that cannot be confused. **The API's word stays `dropped`** in the route, the status
  and the code that calls them, and only what a person reads says cancelled, the same divergence
  `Not relevant` already makes for a dismissed capture. The selection bar carries the same words
  (`Move selected to today`, `Move selected to a day`, `Take selected off the day`,
  `Cancel selected`), so a group is assigned or emptied in one pass at one request per row.
  `plan-for-dialog.tsx` is the picker, a **dialog rather than a popover** because the menu item it
  was chosen from unmounts with the menu and leaves nothing to anchor to; it restores focus the
  way `confirm-dialog.tsx` does, for the same reason. The grid itself is
  `components/ui/day-panel.tsx`, lifted out of `date-token.tsx` so every surface that picks a day
  cannot drift apart. **Moving to today is offered only to a task not already on today**, which is
  the difference between filling a day and moving one.
- **There is no planner. The Planned view is read a day at a time.** `?date=<day>` chooses which
  and a bare `/tasks` is the workspace's own day, so today's plan stays under the key every other
  screen shares and a cached day needs no second request. `day-nav.tsx` is two arrows and a date
  beside the title; the date opens the same picker the row's day actions do, and there is **no
  Today button**, the picker's quick options being the way back. The planner's three jobs are each
  elsewhere now: choosing is `Plan for today` and `Plan for a day...`, ordering is the row's drag
  handle, and `Take off the day` is the row action that was its X. **The cue is the task's own**:
  `cue-dialog.tsx` wraps `cue-field.tsx` for the row's `Set a cue...`, the detail panel writes it
  in place, and a cued row shows the phrase where its next action would be, which is what a list is
  actually scanned for. **The prefix is `Start` and only the field shows one**: `When` asked for a
  sentence and got `When when I open my laptop`, since half the cues worth writing already begin
  with a conjunction. A rule separates the prefix from what you type, and the dialog adds a tick,
  Enter not being the only way out of a dialog. What went with the mode is writing a whole
  day's cues in one pass.
- **One calendar, at one size, wherever a day is chosen**, and it marks the days that hold open
  work. A dot under the date, read from `GET /v1/tasks/planned-days` for the month the grid is on
  plus a week either side, asked for only while a grid is on screen. **The count is open tasks
  only**, because a day whose work is finished would otherwise be marked and open an empty list,
  which is what it did. **The planning grid refuses a day that has passed** and so does the server,
  on create and on edit; a deadline in the past is a legitimate fact and is not refused. A day's
  leftovers still arise from a day simply passing, which the close now resolves. The dot is a child of the day's button and takes `currentColor`,
  so a selected day's dot inverts with the fill instead of needing a rule per state; that is why
  the button is a custom `DayButton`, which also has to replicate react-day-picker's own focus
  effect or keyboard navigation stops moving. **The listing could not answer this**: it reads one
  day at a time, so a month grid would have been forty-two requests, and the backlog view excludes
  anything planned for a later day, so nothing could be derived from what the client already held.
- **The close is an action on the day's own list, not a screen.** There is no `/close` route, no
  sidebar row and no `G then E`: `features/close` is now `use-close-preview.ts` (the one read of
  `GET /v1/close`, shared with the day-progress readout in the shell), `use-close-day.ts` (the one
  write) and `close-menu.tsx`, the ellipsis beside the Planned title where the Inbox keeps Clear
  processed. **It is shown only while the view is on the workspace's own day**, because the
  endpoint takes no date and closing a day you are merely looking at is not a thing it can do.
  Two items: `Close the day`, which confirms with the day's tally (`tasks_planned` split into
  done, cancelled and still open) and sends back to the backlog whatever is still open, and
  `Close and move what is left...`, which opens the day grid and carries every open task to the
  day it picks. **The request names the carries and nothing else**, which is the endpoint's own
  division rather than a second one to keep in step: returning is the absence of a list.
  **The ids come from the rows on screen**, so the move is offered only while the loaded list
  covers `tasks_open`: a body naming half the day would return the other half. **The grid refuses
  the close day and everything before it**, which is why `day-panel.tsx` disables a quick option
  behind its own floor: the grid refused Today and the row above it went on offering it. **The
  confirmation takes the ordinary button**, which is what `tone` on `confirm-dialog.tsx` is for:
  the work moves, it does not go. **What is given up is deliberate and worth knowing**:
  `times_carried` moves only when the close itself moves a task, so re-dating one from its row
  first is not counted as a carry. Wholesale deferral is what that counter was for, and counting
  the per-task move would need a flag on `PATCH /v1/tasks/{id}`, which is the backend's decision
  to make.
- **Reordering is one handle, dragged or pressed, never two arrows.** `order-menu.tsx` is the
  grip; `components/ui/sortable.tsx` is the dnd-kit wiring behind it and `lib/reorder.ts` replays
  the server's neighbour placement in the cache so a drop does not snap back. **One control
  answers both gestures, split at five pixels**: move further and it is a drag, release without
  moving and the menu opens. That needs the trigger's own pointer-down suppressed, because a Radix
  menu opens on pointer down and a drag begins with the same press, so the menu is opened from the
  click instead. **Dragging is the pointer's and the menu is the keyboard's**: dnd-kit activates a
  keyboard drag on the Enter and Space that open a menu, so no keyboard sensor is attached at all.
  **`touch-action: none` goes on the grip and nowhere else**, or the list stops scrolling on the
  phone it is meant to be reordered on. Because a touch screen cannot hover, a row's actions stand
  under `(hover: none)` rather than hide, and a task row gives up its trailing fact while they do;
  before that a phone could not reach a row's actions at all. The ends of a list go inert rather
  than absent, and a row with no move in either direction is not draggable. **Deleting a step reads
  destructive**, which is the one thing it must not share with the control beside it. The planner's
  own day rows still carry arrows, being two-line rows in a mode you entered in order to reorder.
  **The reorder is applied by the handler the drop calls, synchronously**, because dnd-kit
  compensates for a list changing under a drop with a derived transform and a zero-duration
  transition, and only when the change lands in the commit it tears down in: from a mutation's
  `onMutate` it is a microtask late, and the row resets to where it started before the correction
  arrives. The mutation carries the pre-move snapshot for its rollback instead. Switching
  `animateLayoutChanges` off was the wrong fix for the same symptom, since it removed the
  compensating transform too.
  **jsdom has no layout and no real pointer**, so the drag itself is held by `lib/reorder.test.ts`
  over the placement rule and by a browser for the rest; what the suite does prove is that the
  click still opens the menu.
- **In the mode a row answers for the selection and never for itself.** The bar and the row's menu
  draw the same actions from one declaration, which is what `SelectionActionSpec` is for: the
  screen that owns them hands `SelectionBar` the list and hands the rows a `SelectionRowMenu` built
  from it. A row's menu then carries those and nothing of its own, a right-click adds the row under
  the cursor to the selection before opening it, and the row's trailing actions are not rendered at
  all. The trash's two kinds used to compute their actions inside the bar, which is why
  `use-trash-bulk.ts` exists: it returns the ids, the actions and the confirmation, and **it reads
  each kind's list behind an `enabled` flag** so the kind not on screen is still not fetched for
  the sake of a menu.
- **Selecting rows is a mode, and every list view has it.** `features/selection` is the whole of
  it: `use-selection.ts` holds the mode and the ids, `selection-bar.tsx` is the bar that takes the
  view tabs' row (count, Select all, Invert, the screen's actions, the way out), and `bulk-run.ts`
  is the settled one-request-per-row runner the three screens share. **The row's own menu is the
  door in**: a `Select` item, first in the menu both the ellipsis and the right-click open, enters
  the mode holding that row. Only then does every row carry a box, and in the mode the row toggles
  its own hold rather than opening the record, which is why the label is a button there and a link
  the rest of the time. **The mode is state of its own, not "some row is held"**: unticking the
  last row would otherwise take the whole column of boxes out from under the pointer about to tick
  the next one, so Escape and Clear selection are what leave. A capture row spends its leading slot
  on the box; a task row spends its status slot, in every view rather than only in the trash, since
  a circle that completed a task under a pointer picking rows is the wrong answer to the same
  click. **An action runs on the held rows that can take it**, never refusing the rest for the sake
  of one: the Inbox offers reopen, dismiss and delete to trash, Tasks offers complete, plan for
  today, drop, reopen, promote and delete to trash, and the trash keeps restore and delete
  permanently. Undo is offered only where every row went, because a partial undo cannot say which
  rows it is putting back. The planner's columns carry no selection, being a mode already, and
  changing view or opening the planner resets the one on screen. **The transition is animated on
  purpose**: the box's slot opens and closes (a negative margin cancelling the row's gap while it
  is shut) and the chrome row fades as it changes hands, which needs a `key` or React reuses the
  one element and nothing animates at all.
- **The task panel's tokens are one line at one height.** No token labels itself, the hourglass
  being the deadline and the calendar glyph the planned day; the status badge is held to the same
  32px as the controls beside it rather than shrinking to its text. **The deadline reads
  destructive when it falls on tomorrow or sooner**, overdue included, which is the one place
  urgency is admitted: the task row still shows a deadline as a plain fact, because a colour in a
  scanned list becomes a ranking. **Adding a step is the list's last row**, the plus being the
  button that submits and disabled until there is something to add.
- **The trash is the Inbox's shape, one view per kind.** A tab row carries Captures and Tasks,
  each one the real list for its kind (`CaptureList` and `TaskList` with `view="deleted"`), so
  the rows and the skeleton come with them rather than being restated. **A row opens in the
  trash's own detail pane and never navigates away**: both lists take an `hrefFor`, because
  linking a deleted capture into `/inbox?view=deleted` and a deleted task into `/tasks` sent the
  user to screens that answer for live records and offer a tombstone nothing it can act on. The
  kind the tab names is the kind `?item=` identifies, which is why there is one parameter and not
  two. The route is built on `split-view.tsx` and `detail-pane.tsx`, the same shell the Inbox
  uses. **The task preview is read-only and carries no step list**, since a step you could tick
  on a deleted task would be editing a record no working view can see. **A deleted record keeps
  the status it was deleted with**, so anything keyed off status alone would offer to process a
  deleted capture. Restoring sends no token. **Opening a row asks for the tombstone**: a detail
  that does not say `deleted=true` answers 404 for the record it has a row for, for tasks as
  well as captures, which is why `useTask` keys the deleted read as `["task", id, { deleted }]`,
  under the same first two segments `invalidateTasks` reaches. **Both views multiselect**, from the
  same mode every other list has, and each list owns its box: a capture row uses its leading slot,
  a task row spends its status slot, which on a deleted task is only a glyph. The bar stands where
  the view tabs do, as the Inbox's does, and **a selection never crosses a view** (reset during
  render, so the new view never paints a bar counting rows it does not hold). A row leaving the list drops
  its hold too, or the bar counts what is gone. The bulk calls are **one request per row**, which
  is the cost `POST /v1/trash/empty` exists to spare, so they settle rather than race: eight of
  twelve going through must not be hidden by the ninth failing. Retention is read from the
  workspace and now stands in a **dismissible banner** (`components/ui/banner.tsx`, remembered in
  `localStorage`) rather than a paragraph above the list: it is read once and is chrome every
  visit after. **Restore is only the header button** on both kinds, so each menu is left with
  Delete permanently alone and no rule over it.
- **Emptying the trash is one bounded request the server owns** (#137), `POST /v1/trash/empty`,
  reached from a menu beside the title where Clear processed sits on the Inbox. It confirms and
  has no undo. It takes every deleted capture and task in one transaction, with what cascades
  from a task and any session deleted on its own, and writes **one delete event and one tombstone
  per record**, the same as the per-row permanent deletes, moving `last_purged_at` once. It is
  one route for both kinds and takes **no `before=` cut-off**, unlike Clear Processed: the trash
  is already the set chosen for discarding. The count it reports names captures and tasks only,
  because the sessions it also removed went with their tasks and were never rows there. The
  timed purge behind `purge_after_days` stays separate and still writes neither event nor
  tombstone, because it is the workspace's timer rather than a decision anyone made.
- **A captured link is previewed by what it turns out to be, and the card is always the same
  shape.** The kind is read off the address in `link-kind.ts`: a known page host answers before
  the extension does, and a file extension marks it `direct`, which decides where the facts come
  from. The browser reads a file's own metadata through the element that previews it; everything
  else is a page described from outside by microlink, the one third party the client talks to.
  **The tile is never empty.** Nothing here asks the server anything.
- **Clear Processed is in a menu beside the Inbox title**, one bounded request the server owns,
  not a loop over rows. It confirms first and offers no undo: the answer is a count, and the
  trash is where any one of them comes back from. **It goes inert where there is nothing
  processed**, which `useHasProcessed` asks of one row rather than of the page the Processed view
  would load, since the Inbox is usually not showing that list; while the answer is in flight the
  control stays live, because not knowing is not the same as knowing there is none.
- **Activity is a column of cards, one reading each.** The focus calendar and the weekday rhythm
  are two cards side by side rather than two halves of one, since nothing ties the two readings
  together. **The session donut's three parts are the whole of the session time**, so they meet:
  the gap that used to separate them exposed the track behind, which read as a fourth, grey
  slice around whichever part was smallest. A tile caption is a rate, not a sentence, because it
  truncates: the focus tile says what a focus day holds and leaves the day count to the table.
- **One arrival, everywhere, and one place that says what it is.** `index.css` holds the keyframes
  (`view-enter`, a 200ms rise and fade; `view-leave`, a 140ms fade) and
  `components/layout/view-transition.tsx` holds the two ways of reaching them: `VIEW_ENTER` for a
  wrapper that is already keyed, which is the route's own in `workspace-layout.tsx`, and
  `ViewTransition` for everything that changes inside a screen. **It takes `id` and `state`, and
  the split is the whole point**: `id` is the view, and changing it plays the leaving half; `state`
  is what that view currently is, loading, error, empty or ready, and changing it rises in with
  nothing to wait for. One id for both would have put 140ms between the data arriving and the rows
  appearing on every single load, which is how the first version of this broke three tests.
  **What is leaving keeps its own DOM**: the children of the last render go on being rendered under
  the same key, so a list fading out is the list that was there and not a second copy of it
  mounting and refetching. Two tests now await the view they switch to rather than reading it off
  the same tick as the url, which is the leaving half being real.
- **A reading on Activity draws itself on arrival.** `hooks/use-on-screen.ts` is one
  `IntersectionObserver` that latches: once seen, stays seen, because a chart redrawing every time
  it scrolled past would be noise. **It reports seen immediately where there is no observer**,
  which is jsdom, or every activity test would be asserting against an empty frame. The sweeps are
  **bounded rather than per-item** (`index / (length - 1) * 240ms`), so a year of days reads at the
  pace a fortnight does instead of taking three hundred delays. The panels pass it down a context
  rather than through props, since `Panel` is the card that knows it has arrived and the bars are
  three components below it.
- **A screen header always ends in a rule.** With view tabs that rule is the tab row's own top
  border; the screens with a one-row header (Activity, Focus, Close, Settings) draw it
  themselves, or the content starts with nothing between it and the chrome.
- **A failure reads inside the working area's card, not against a bare page.** The boundary's
  workspace fallback already sits in that card; the screen-level one, which catches what fails
  before or around the shell, draws the ground and the same `PANE` itself, so Something went wrong
  arrives where every other screen does.
- **The capture control is split, and the button half never asks a question.** Clicking it
  captures and `C` captures; a caret offers Capture or New task, in the sidebar header and in the
  phone screen header beside whatever primary action that screen names. Global shortcuts yield
  while a dialog or menu is open, and closing a dialog returns focus to the caret it was opened
  from, since a menu item unmounts on selection.
- **There is no search.** The command palette, its `Ctrl K` shortcut, `paletteTargets` and `cmdk`
  are gone; #158 holds what search has to be when it returns. `Shortcut` therefore carries no
  `mod`, and `useShortcut` refuses any event with a modifier.
- **Settings reads from the left, and a limit is a stepper.** `components/ui/number-field.tsx` is
  the control: a minus and a plus either side of the number with the unit inside the group, the
  native spinner turned off, and `type="number"` kept for the keyboard it brings up and the role it
  already carries. One `Row` in `settings.tsx` carries every setting, label and sentence against
  the control, centred on each other whatever height either turns out to be.
- **Repo furniture.** The README opens with `assets/banner.png`. CI fails when either generated
  file is stale, `packages/api/openapi.json` or `apps/web/src/api/schema.d.ts`; regenerate the
  second with `pnpm --filter @oriel/web api:types`. Deferred work lives on the project board,
  never in a file here. `pnpm branches:tidy` clears merged local branches. **`apps/web` and
  `packages/db` set their own 15s test timeout** and `apps/web` caps its worker pool at four; a
  timeout there means contention, so raise nothing further without reading the failure.
- **Next, in Step order:** the release (#33), which #11 blocks. Nothing else in v0.1 is stepped.
  Deployment has two separate paths. **Self-hosters get a container image and a Compose file** in
  v0.1 (#9). **The author's instance goes on Cloudflare Workers and D1**; it needs nothing from the
  container and does not hold up the release. Its own order is
  the repository on D1 (done), the Worker entry (built, `docs/cloudflare.md`),
  backups outside Cloudflare (#170, a nightly encrypted job in a private repository; the guide
  for everyone is `docs/backups.md`). Backups for a commercial service (#190) and workspace export (#191)
  are `Later`, and nothing in v0.1 is built towards them. **The app is built while the Worker starts, not in a
  request**, because the free plan allows a request 10 ms of CPU; that still has to be measured on
  a deployed instance for long stats ranges.
  **There are no interactive transactions in `packages/db`, and none may be added**: D1 has none.
  A write goes through `atomically`, which queues writes behind the reads and commits them as one
  batch, guarded by `workspaces.revision` and run again if it moved. So **a unit never reads its
  own writes**, and a later step takes what it needs from memory. `test:d1` runs the db and api
  suites a second time on D1 itself.
  #64 bulk actions are deferred for v0.1; the feasible client slices shipped. **Issue bodies here
  go stale faster than the code**: #69 claimed to reverse a decision already reversed, #70 named a
  route that no longer exists. Read the source before the issue, every time.
- **The container image is built and proven, and not published until a release.** One image holds
  the server and the web client. `docker-check.yml` builds it on amd64 and arm64 and runs
  `scripts/smoke-image.sh`, which covers the token, the web client, a clean stop, a restart, and a
  backup restored. The publish is a job inside `tag.yml`, because a release made with the workflow
  token starts no other workflow. The last stage of the `Dockerfile` has no `RUN`, which is what
  lets arm64 build without emulation. **`ORIEL_LOG_FORMAT=pretty` crashes the bundled server**,
  since `pino-pretty` is a development dependency, so Compose pins `json`.
  `docs/self-hosting.md` is the guide.
- **Open questions, each an issue on the board, none to be settled in code.** Which step changes
  move a task's status (#98); whether a session records the step it opened on (#100), which is why
  Focus records nothing of the kind. Smaller: the undo-to-delete tie (#68), pointers on superseded
  decision rows (#24), the stale activity names waiting on it (#104), what a downgrade promises
  (#105), the docs root (#7), where urgency comes from (#116), and ordering questions #44 to #46.
  Raised with the row-level planning work: whether starting a session plans the task for that day
  (#159) and whether a dropped task records when it was dropped (#160, which is why a dropped row
  still shows a word where its neighbours show a time). **#161 is answered**: the planner is gone
  and its three jobs are each where they belong. Raised with the close and deliberately not
  settled in it: whether closing can be prompted and on what signal, what a second close on the
  same day looks like, and whether the Planned view should say a passed day was never closed.
  Known gaps with issues: held processing drafts are lost when processing fails (#113), a refused
  save discards what was typed in the two parking paths and the panel's description (#164), no task
  view returns every open task so the picker misses deferred ones (#114), and step reordering is
  unbuilt.
- **Decided this cycle, and recorded in `docs/frontend-decisions.md` and `docs/spec/web.md`.**
  **Every question closes the way every other card closes**: no Cancel in the footer, a corner
  close, and an outside press that leaves. A Delete permanently question no longer names the
  record, Clear processed says what happens rather than how it feels, and the menu carrying it
  stands only on the Processed view, the way the day's menu stands only on Planned. **One arrival,
  everywhere**, which supersedes the motion clause of the row that set the visual language and
  leaves its radii, scale and colour standing: one keyframe pair, one component, every screen and
  every view and both halves of a split and every state a pane can be in, with the Activity
  readings drawing themselves the first time their card is reached. **In the selection mode a row
  answers for the selection and never for itself**, which is the right-click joining the selection,
  the menu carrying the mode's actions alone, and the row's own actions not rendered. **A deleted
  row stands flush at the margin**, the trash glyph going the way the draft's pen went. **The
  check-in is the ring**, which supersedes the card under it: the question takes the middle the
  time was being counted in and its answers take the row the controls are in, so nothing grows for
  it. **Settings reads from the left and a limit is a stepper.** Smaller: the capture composer asks
  in the task composer's words, and `Close and move what is left...` is `Close and move...`,
  which was overflowing the menu it stood in.
- **Fixed rather than decided, and worth knowing.** The editor was never on the app's palette: the
  names mapped in `index.css` were the shadcn skin's, which it does define, but the colour scheme
  was never passed, so the library read `prefers-color-scheme` and a dark app on a light desktop
  had one light surface in it. A pointer press on a row's label now takes no focus, because a
  browser redraws the ring on a focused element when its window comes back and a clicked row came
  back ringed. **A third party was reading the page**: a tweakcn live-preview script sat in
  `index.html`, self-closing, so HTML parsing swallowed the title and the theme bootstrap as its
  contents, and anything it shipped ran with the page's own privileges over the stored token.
  **One keypress reached two handlers**: the task picker's filter answers Enter by picking the one
  match, and the composer submits on Ctrl or Cmd Enter, so the pair wrote a capture's text over the
  task the pick was replacing; the filter stops the key rather than the form reading
  `defaultPrevented`, which an editor keybinding would also have tripped.
- **Decided for Focus, and recorded in all three docs.** **Focus counts only for as long as
  someone attested to it**, which adds a sixth session event, `checkin`, and caps an unattested
  stretch; **a break nobody came back from ends the sitting where it began**, settled by the next
  write or the clean-up and never by a read. **The three limits became workspace settings**
  because they are the author's judgement and not the research's, and Settings grew its first
  editable section to hold them. **A session no longer shows the task's description**, which
  supersedes the row that said it did: a session is the next action and the time it has, and the
  reference material is one click away on the task. **The steps moved out of the centre column
  entirely**, which supersedes both the standing Now and Then headings and the folded count that
  replaced them: they are a column beside the session where the window has room and a drawer where
  it does not, the current step stays on the screen in both, and nothing about them is a
  disclosure. **Then they moved again, into the second pane of an ordinary split screen**, which
  supersedes the column and the drawer both: the pane is the task's own `StepList`, so the
  session inherits every step control the task has instead of carrying a second list of its own.
  The interruption form became the capture composer, since an interruption is a capture, and **it
  keeps its title line**, which the capture now carries (`note_title`): the row that dropped it
  was reasoning from the fact that nothing passed one. The two end buttons became one End that
  asks **Task done?** afterwards, which is when the question can be answered, and cancelling is
  the corner control rather than a third button beside the two answers. **The timer sheds what is
  said elsewhere**: the state's label and the session's running length both live in the sidebar's
  session bar, so neither is repeated here. **Focus is blue and rest is orange**, which is the
  pair most people already read, with an interruption's yellow pulled clear of the new orange.
  **The research is written down with both studies**, and it does not back Pomodoro: preset
  breaks beat self-chosen ones on mood and efficiency in one trial, Flowtime's fatigue rose
  slowest in another, and nothing separated the three on output, so the ring suggests and the
  person overrides. **Confirmed rather than changed:** a past `at` was already accepted, so
  backdating needed no new rule, only the ordering one it already had. **Corrected in place:**
  migration `0007` recomputes the focus, break and interruption totals already written into
  `session_ended` rows under the new caps and rebuilds the daily rollup from them, leaving end
  times alone; a session still running is left to the clean-up, which ends it with a real event.
  **`0006` is the one generated file edited by hand**: drizzle-kit's table rebuild selected the
  four new columns out of the old table, which has none of them, so the SELECT seeds the defaults.
- **Blocked:** the organisation forces a read-only `GITHUB_TOKEN`, so `release.yml` cannot push or
  open its pull request (#11). Nothing in the repo can route around it.
