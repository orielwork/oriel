# Handoff: implementing the capture-to-done rebuild

For whoever picks this up next. Written 2026-12-23, at the point where every decision is made,
the docs are updated, and no code has changed yet.

Read this first, then the two rules at the bottom before touching anything.

## 1. Where things stand

**All design work is finished.** Seventeen open questions were settled over a long review, the
decisions are recorded as rows, and both specs plus the research table agree with them. The next
commit is the first one that touches code.

| | State |
| --- | --- |
| Decisions | **Recorded.** `docs/decisions.md` D87 to D102, `docs/frontend-decisions.md` F13 to F18 |
| Specs | **Rewritten.** `docs/spec/v0.1.md` and `docs/spec/web.md` match the decisions |
| Research table | **Updated.** Two application-column citations and design rule 6 |
| Code | **Untouched.** Everything below is still to do |
| Board | **#72 to #85 created**, linked under the roadmap (#37) with Track and Step set |

## 2. What changed, and why it matters

The short version: **processing was the one stage of the loop never derived from its evidence.**
`docs/research.md` applies the Zeigarnik row as "processing turns captures into next actions", so
the stage has a research row; what it did not have was an implementation derived from it. The four
outcomes were GTD's processing tree, and two of them produced no plan at all, which is the thing
processing exists to produce.

So processing **converts** instead of classifying:

| Then | Now |
| --- | --- |
| An item with an outcome enum (`task`, `reference`, `discarded`, `done_now`) | A **capture** with one state field, `processed_at` |
| Process labelled the item and left it | Process writes the task's title, description, first step and deadline |
| `tasks.item_id` pointed back at the item | **Nothing links a capture to a task, in either direction** |
| `next_action` was a required column | The next action is the **first incomplete step** |
| Archive held references plus the ignored pile | **Older** and **Processed**, two views that each mean one thing |
| "Done now" recorded nothing visible | An ordinary completed task, which counts |
| Delete, then a 30-day purge | **Delete** (indefinitely reversible) and **delete permanently** |

Two documents carry the reasoning, and they are worth reading before implementing rather than
after: [`flow-rebuild.md`](flow-rebuild.md) for the flow and [`flow-data.md`](flow-data.md) for the
fields. Both keep their rejected alternatives, which is the point: several decisions reversed
once or twice, and the reversals are recorded so they are not re-litigated.

## 3. The work, in order

Each item waits on the one above it. Steps are the project board's Step field.

| Step | Issue | What it is |
| --- | --- | --- |
| 8 | **#72** | Rewrite the spec. **Done**, landed with the decision rows |
| 9 | **#73** | Reshape the schema: rename, steps, drafts, dropped columns, one migration |
| 10 | **#74** | Capture routes: four views, two processing actions |
| 11 | **#75** | Step routes, drafts, planning fields |
| 12 | **#76** | Split delete from delete permanently, add the trash |
| 13 | **#77** | Activity log changes, and derive the sweep |
| 14 | **#78** | Web: the capture views |
| 15 | **#79** | Web: the processing form |
| 16 | **#80** | Web: task description and steps |
| 17 | **#81** | Web: Plan mode on Tasks |
| 18 | **#82** | Web: Close screen and the day-progress readout |
| 19 | **#83** | Web: steps during a session |
| 20 | **#69** | Web: the Deleted view |
| 21 | **#70** | Web: capture a capture or a task from the capture control |

Deferred, with issues already filed: **#84** the Stats screen, **#85** labels on tasks, **#52** the
stats range limit (moved to `Later` because the endpoint it guards is deferred).

## 4. Start here: #73

The next commit. It is the largest single piece and everything else depends on it.

### What the migration does

**Renames:** `items` to `captures`, `session_events.item_id` to `capture_id`,
`activity_events.item_id` to `capture_id`, `archive_after_days` to `older_after_days`, and the
stats columns that name items.

**Adds:** `captures.title` (nullable), `tasks.description` (nullable), a `steps` table
(`task_id` cascading, `content` not blank, fractional `rank`, nullable `completed_at`, indexed on
`(task_id, rank)`), `activity_events.step_id` (nullable), and `draft` to the task status enum.

**Drops:** `items.outcome` with its `items_processed_consistent` check, `tasks.item_id` with its
index and foreign key, `tasks.next_action` with its non-blank check, `activity_events.outcome`, and
`ITEM_OUTCOMES` in `packages/core`.

**Changes:** `purge_after_days` becomes nullable, null by default meaning never, with the positive
check applying only to real values. Rebuild `items_inbox_idx` without `outcome`.

### Three things that will bite

1. **`drizzle-kit` does not infer table renames.** A non-interactive `pnpm db:generate` emits
   `DROP TABLE items` plus `CREATE TABLE captures` and loses the data. **The migration is
   hand-written.** There are no releases, so if resetting the local database is easier, that is a
   legitimate choice: say so in the pull request rather than leaving it implied.
2. **Dropping those columns needs table recreation.** `items.outcome` is referenced by an index and
   a check; `tasks.item_id` by an index and a foreign key. Both tables need recreate-copy-drop-rename
   cycles, with `session_events`'s foreign key repointed.
3. **The `next_action` backfill is not a straight copy.** `next_action` is `NOT NULL` on every row
   including finished ones, so migrating it into a step with no completion state would give a
   completed task an *unfinished* step, and the next action would report outstanding work on
   something already done. **Mark those steps complete.** Also note that rows where `next_action`
   equals the title are the old default, so the backfill bakes in exactly the "no real first step"
   that removing it was meant to prevent; accept that for existing rows or flag them, but decide
   deliberately.

### The invariant that leaves the schema

This is the part most likely to be got wrong, so it is worth stating plainly.

`tasks.next_action` was `NOT NULL` with a non-blank check, so **the database guaranteed every task
had a concrete first step.** That is the best-evidenced feature in the product, protected where no
code path could forget it.

"An open task has at least one incomplete step" spans two tables, and a SQLite check constraint
cannot. So it moves into the task state machine in `packages/core`, and it must be covered by
tests, because nothing else will catch it.

**`draft` is why this is acceptable rather than a weakening.** The rule is scoped to `open` tasks;
draft, done and dropped are exempt by the same rule rather than by special cases. A draft is a task
that is not ready, needs no step, and appears in no working view, no count and no plan. Promoting a
draft to open requires a first step.

### Tests

`packages/api/src/routes/items.test.ts` (around 28 references to `outcome`),
`packages/core/src/item.test.ts`, `packages/db/src/repository.test.ts` and
`packages/db/src/schema.test.ts` all assert on outcomes and will need rewriting. Budget for this:
it is a real share of the work, not a tidy-up at the end.

## 5. Decisions that are easy to get wrong

These came up repeatedly in review and each one has a non-obvious reason. Breaking any of them
quietly undoes the rebuild.

**Processing pre-fills everything except the first step.** Title, description and any named deadline
are copied from the capture; **the first step is always empty** and is the only required field.
Pre-filling what a thing *is* saves typing; pre-filling what you *will do* defers the thinking, and
writing that step is the plan. This is the single most important behaviour in the sweep.

**Nothing links a capture to a task.** Not in either direction, not for provenance, not for undo. A
pointer was added and removed twice during review. Undo replays from the processing response, which
names the capture and the tasks it created, so it needs no stored state and no token. Analysis uses
`activity_events`. If a link seems necessary, read `flow-rebuild.md` section 8 before adding one.

**The two list orders are not an inconsistency.** Inbox and Older are oldest first because a queue
you must drain should bury nothing. Processed and the task backlog are newest first because a pool
you search, and are never obliged to clear, would otherwise have a permanently stale top.

**Dismissing is not deleting, and Processed is not the trash.** Dismissing is a judgement that is
counted; deleting is about data. Merging them would record "I judged this irrelevant" when someone
removes something sensitive. And collapsing Processed into the trash would leave an unprocessed
capture nowhere to go when deleted, which is the capture that most needs a reversible step, since
nothing has been transcribed and it holds the only copy of its text.

**"Already done" must write two activity events.** `task_created` **and** `task_completed`, in the
same transaction. A completed count derives only from the second, so without the pair a two-minute
job records nothing, which is precisely the invisibility the feature exists to fix.

**`capture_processed` must set `task_id`** when text went into an existing task. With `outcome`
gone, that column is how an addition is told from a dismissal.

**Delete events are written on permanent deletion only.** Never on a soft delete, because a
soft-deleted row is still listed and still restorable, so logging it would overstate what was
destroyed or need restore events to correct it.

**The activity log cannot be deferred** even though the stats that read it are. History not
recorded as it happens is gone, and everything deferred derives from it. Writing it in full now is
exactly what makes deferring the rest free rather than lossy.

**Labels never go on captures.** Not deferred, ruled out. A label on a capture is the affordance
that makes an inbox worth curating rather than draining, which is the failure the whole flow is
built to avoid.

## 6. What is still genuinely undecided

Not many things, and none of them block #73.

- **#61** How the inbox row counts unprocessed captures. Older being excluded is settled; the paging
  behaviour is not, and the behaviour on `develop` changed recently.
- **Bulk clear tokens.** Whether clearing Processed mints one deletion token for the operation or
  one per row, and whether a bulk restore exists. One per operation with a bulk restore keyed on it
  is the shape that makes the recoverability claim true; it is named in #76 and not yet answered.
- **Where the day summary lives**, on the Close screen or on Tasks (#82).
- **Whether the progress readout includes focus time**, and what it shows on a day nothing was
  planned (#82).
- **How a step is added mid-session** without breaking the rule that the Focus screen hides
  everything that is not the session (#83).

## 7. Two rules to work by

**Decided means decided.** If something here looks wrong, raise it rather than quietly building
around it. Changing a decision means a new row in the owning log's Changes section, with the ID it
replaces and why, the spec updated, and its own pull request. Several of these decisions reversed
during review precisely because they were argued rather than assumed, and the reversals are
recorded; what is not acceptable is code that contradicts a row without one.

**Decision IDs stay in `docs/`.** `D##` and `F##` belong in the two decision logs, the specs and the
research table, and nowhere else. Not in code, comments, tests, config, issue bodies or the Status
section. Write the reason in plain words instead, so the code reads without a lookup table. The
issues created for this work follow that rule and describe the decisions rather than citing them.

## 8. One more thing

`AGENTS.md`'s Status section still describes the pre-rebuild state and should be rewritten at the
end of the first implementation task, in the same pull request, per the repository's own rule. It
was deliberately left alone here because this branch predates `develop`'s current version of that
file and editing it from a stale base would have reverted newer content.
