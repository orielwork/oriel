# The data each object holds, and the decisions still open

Companion to [`flow-rebuild.md`](flow-rebuild.md), which settles the flow. This settles the
**fields**: what a capture, a task, a step, a session and an activity event each store, what moves
between them at each stage, and what has to change in the schema to get there. Written 2026-12-23.

A proposal, not a decision. Section 1 is the set of calls still outstanding, each with a
recommendation and the alternative, so they can be taken in one pass. Sections 2 to 5 are the field
tables. Section 6 is the stage-by-stage handoff. Section 7 lists problems found while writing this
that the flow document does not cover.

## 1. The decisions still open

Seven calls. Each has a recommendation, the alternative, and what it costs to choose differently
later. Taken together they unblock the decision rows.

### 1.1 Rename `item` to `capture`

**Recommend: yes, everywhere, including the table name.** v0.1 is unreleased, D72 states there are
no deployed clients to keep compatible, and the database is one local file. The alias `item` is a
noun with no content; the verb and the noun agreeing matters when capture is the headline act.

**The alternative, which is genuinely cheaper:** rename only at the API and UI boundary and leave
`items` as the table. That halves the migration and keeps the SQL familiar.

**Why not:** a boundary rename means every reader holds two names for one thing for the life of the
product, and the repository is the source of truth, so the schema is the first place a new
contributor looks. Rule 12's spirit (say what you mean) applies to identifiers too.

**Cost of deferring:** it gets more expensive with every screen built on the old name, and nothing
else in this cycle is blocked by it, so deferring is the one option with no upside.

### 1.2 Remove `next_action` defaulting to the title (D28)

**Recommend: remove the default, and replace the field with steps.** A next action that is a copy of
the title is not a concrete first step, which hollows out the best-evidenced feature in the product.
Design rule 1's no-decisions requirement covers capture, not task creation.

**The alternative:** keep a default where a task created without steps gets one step whose text is
the title. Mechanically identical to today, and it keeps task creation a single field.

**Why not:** the same objection, moved down a layer. If the first step may be the title, nothing
forces a first step to exist.

**But see section 7.1**, which is the real complication: removing the column also removes a
schema-level guarantee, and it cannot be reproduced across tables.

### 1.3 Remove `POST /v1/sweep` and `POST /v1/review`

**Recommend: remove both.** `review` records an activity event, has no `daily_stats` column (D80),
and v0.1 has no review flow, so it is an endpoint with no observable effect. `sweep` is derivable: a
day with at least one `item_processed` event is a day the inbox was processed, so deriving it
removes an endpoint, removes a thing to forget, and makes the record impossible to game.

**The alternative:** keep `review` as a placeholder for the weekly review that arrives later.

**Why not:** an endpoint nothing reads is not a placeholder, it is a claim the repository cannot
back up, which is the reasoning D48 used to remove the untested Dockerfile.

**Cost of deferring:** none. These can be removed at any time, so if there is doubt, keep them this
cycle and drop them with the review flow.

### 1.4 Keep multi-task processing

**Recommend: keep it.** A human message bundling unrelated asks is real and reaches v0.1 through the
share sheet, and processing must never force part of a capture to be dropped, because the dropped
part is an open loop.

**The alternative:** one task per processing, and recapture anything else.

**Why not, and it is a weak why not:** recapturing works, since capture is one keystroke, but it
means re-entering something already captured and switching from deciding back to capturing at the
moment the cue disappears.

**Cost of deferring:** very low. With no capture-to-task link it is purely a convenience of the
processing screen, so it can be added or removed without touching the model.

### 1.5 Add delete events to the activity log

**Recommend: add `capture_deleted` and `task_deleted`.** "What was deleted" was named as worth
knowing, the log has no delete event today, and deletions are otherwise visible only from tombstones
until they purge. It is consistent with D62's reasoning that the log outlives the content.

**The alternative:** leave it. Deletions are a tidying action and arguably not worth recording.

**Recommended shape:** two event types, no new columns, reusing `item_id` and `task_id`. Do **not**
record what was deleted beyond the id, since the log is deliberately content-free.

**One caveat worth naming:** these events will outlive the records they mention and cannot be
resolved to anything afterwards, which is true of every row in that table and is the point of it.

### 1.6 Steps: ordering and completion

Not previously open, but it has to be settled before the table exists.

**Recommend: fractional-index `rank` and a nullable `completed_at`.** Reuse the
`fractional-indexing` library and the server-side generation D75 already specifies for tasks, so
there is one ordering mechanism in the product rather than two. `completed_at` over a boolean,
because it is strictly more informative at the same cost and matches `tasks.completed_at`.

**The alternative:** an integer `position`, renumbered on reorder.

**Why not:** D75 rejected exactly that for tasks, and having two ordering schemes is the kind of
thing nobody remembers which is which.

### 1.7 The document-shaped schema

**Recommend: defer, and do not bundle it with this cycle.** Markdown bodies, attachments, tags,
priority and effort in the shape Linear or GitHub Projects use.

**Why it cannot simply be added:** **tags and priority are current non-goals** (D02, D33), and D77
rejects a numeric priority outright, on the grounds that collapsing importance, urgency and order
into one score adds a decision to every task and hides legitimate planning choices. Reviving them
is a change to settled decisions, in its own pull request, not an extension of this one.

**Two notes for when it is taken up.** The research is silent on effort estimation, and Barkley's
time-blindness finding is a reason to be careful about asking for estimates at all. And a rich
markdown body reopens the question this review spent six revisions settling, because a document is
a far more inviting place to paste a capture wholesale than a plain description is.

## 2. captures

Renamed from `items`. **One state field.**

| Field | Type | Notes |
| --- | --- | --- |
| `id` | text | UUIDv7, client may supply [D19] |
| `workspace_id` | text | [D18] |
| `text` | text, required | What arrived. Links stay in the text [D59, D73] |
| `source` | text | `http`, `share`, `interruption`; collectors add their own |
| `payload` | JSON, nullable | Raw source data, cleared on expiry [D60, D85] |
| `payload_expires_at` | integer, nullable | [D85] |
| `processed_at` | integer, nullable | **The only state.** Null means not dealt with |
| `deleted_at` | integer, nullable | Trash [D58] |
| `deletion_token` | text, nullable | [D83] |
| `created_at`, `updated_at` | integer | `created_at` is the client's `captured_at` if sent [D74] |

**Gone:** `outcome`. **Not added:** any reference to a task.

**Derived in responses:** `links`, the unique absolute http(s) URLs in `text`, in order of first
appearance [D73].

**Indexes.** `items_inbox_idx` currently covers `(workspace_id, deleted_at, outcome, created_at)`
and must be rebuilt without `outcome` as `(workspace_id, deleted_at, processed_at, created_at)`,
which serves Inbox, Older and Processed. `items_updated_idx` is unchanged.

**Check constraints.** `items_processed_consistent` (`(outcome is null) = (processed_at is null)`)
is **deleted with nothing in its place**, because a single nullable column has no partner to stay
consistent with. That is a simplification rather than a loss.

## 3. tasks

| Field | Type | Notes |
| --- | --- | --- |
| `id`, `workspace_id` | text | |
| `title` | text, required | |
| `description` | text, nullable | **New.** Context carried over at processing |
| `trigger` | text, nullable | The cue. Written at planning, not the sweep |
| `deadline` | date, nullable | Set by the outside world [D30]. The one planning-adjacent field the sweep may fill |
| `planned_for` | date, nullable | Your chosen day [D30] |
| `rank` | text, nullable | Fractional index within a day [D75] |
| `status` | enum | `open`, `done`, `dropped` [D31] |
| `times_carried` | integer | Default 0 |
| `completed_at` | integer, nullable | Set exactly when `status` is `done` |
| `deleted_at`, `deletion_token` | | [D58, D83] |
| `created_at`, `updated_at` | integer | |

**Gone:** `item_id` (no link to captures) and `next_action` (becomes the first incomplete step).

**Derived in responses:** `next_action`, read as the first incomplete step's text, so the API
contract keeps the name the research cares about even though no column holds it.

**Indexes.** `tasks_today_idx` is unchanged. `tasks_item_idx` is dropped with the column.

**Check constraints.** `tasks_completed_consistent` is unchanged. `tasks_next_action_nonempty` is
deleted, and **cannot be reproduced**: see section 7.1.

## 4. steps

New table. Steps belong to a task and have no independent life.

| Field | Type | Notes |
| --- | --- | --- |
| `id`, `workspace_id` | text | |
| `task_id` | text, required | `on delete cascade`. Steps are part of the task |
| `text` | text, required, not blank | Check constraint, as `next_action` has today |
| `rank` | text, required | Fractional index, server-generated [D75] |
| `completed_at` | integer, nullable | Null means incomplete |
| `created_at`, `updated_at` | integer | |

**No `deleted_at`.** A step is removed outright or goes with its task. Soft-deleting a step would
mean a task whose next action depends on whether a hidden row is counted, which is a worse problem
than losing a line of text.

**Index:** `(task_id, rank)`, which is the only read pattern.

**The next action is `the first step of this task where completed_at is null, ordered by rank`.** A
task with no incomplete steps has no next action, which is correct for a finished task and is the
subject of section 7.1 for an open one.

## 5. sessions, session_events, activity_events, daily_stats

**sessions:** unchanged. Bound to a task, not a step, for the reasons in the flow document: a
session spans steps and completing one inside it is the feedback.

**session_events:** `item_id` renamed `capture_id`, with its check
(`capture_id is null or type = 'interrupt'`) following the rename. Otherwise unchanged.

**activity_events:**

| Change | Why |
| --- | --- |
| **Drop `outcome`** | `count` and `task_id` already describe every processing action: tasks created means `count` is one or more, text copied into an existing task means `task_id` is set, a dismissal is neither |
| **Rename `item_id` to `capture_id`** | Follows the rename. Still a plain id, no foreign key [D62] |
| **Add `step_completed`** to the type enum | Granular progress between "started" and "finished", which the monitoring row supports. Carries `task_id`; no new columns |
| **Add `capture_deleted`, `task_deleted`** | Section 1.5, if taken |
| Keep `count`, `source`, `age_ms`, the session durations, `times_carried`, the close snapshot | All still earn their place [D79, D82] |

`ITEM_OUTCOMES` in `packages/core` is deleted, since it is the enum behind both dropped columns.

**daily_stats:**

| Change | Why |
| --- | --- |
| **Add `items_dismissed`** | Derived from activity rows that created no task and touched none |
| **Add `steps_completed`** | Optional, and only if `step_completed` is added. Granular progress for the readout |
| **`swept` becomes derived** | A day with at least one `item_processed` event, rather than a `sweep` event (section 1.3) |

Everything else is unchanged, and the projection stays rebuildable from the log [D80].

## 6. The handoff, stage by stage

What each stage reads and what it writes, field by field.

### Capture writes

`text`, `source`, optionally `payload` and a client `captured_at` which becomes `created_at` [D74].
Nothing else is set, and no decision is asked for. The only reads are validation.

### Process reads a capture and writes a task

| From the capture | Into the task |
| --- | --- |
| What needs doing, as judged by the user | `title`, and the first **step** |
| Why, constraints, anything non-actionable | `description` |
| A link, a reference number, quoted prose | `description`, by copy-paste |
| A date the outside world set | `deadline` |
| Nothing worth keeping | Nowhere. The capture is dismissed |

Writes `captures.processed_at`, zero or more `tasks` rows, one `steps` row per task, and one
`item_processed` activity event carrying `source`, `age_ms`, `count` and, when text went into an
existing task, `task_id`.

**Nothing is written that links the two records.** Provenance for analysis is the activity event's
`capture_id`.

### Plan reads open tasks and writes three fields

Reads every open task, together, which is why it cannot merge with the sweep. Writes `planned_for`,
`rank` and `trigger`, and nothing else. Activity: `task_planned` or `task_unplanned`.

### Execute reads one task and writes events

Reads the task, its `description`, and its steps to find the next action. Writes `sessions` and
`session_events`, may write `steps.completed_at` and new `steps` rows as work reveals them, and may
write a capture when an interruption is noted (`source = interruption`, pointed at by the event's
`capture_id`).

### Close reads the day and writes dates

Reads every non-deleted task assigned to the workspace day. Writes `planned_for`, `rank` and
`trigger` (cleared on return, reassigned on carry), `times_carried`, and the `close` event with its
snapshot [D78, D79].

## 7. Problems this surfaced

Found while writing the field tables. The flow document does not cover these.

### 7.1 Removing `next_action` loses a guarantee that cannot be rebuilt

Today `tasks.next_action` is `not null` with a check that it is not blank, so **the database
guarantees every task has a concrete first step.** That is the strongest-evidence feature in the
product, protected in the one place no code path can forget.

Move it to a steps row and the guarantee becomes "every open task has at least one incomplete step",
which is a cross-table invariant. SQLite check constraints cannot span tables, so it **cannot be a
schema rule**, and it conflicts with D63's principle that the delete rules live in the schema
precisely so no code path can forget one.

It also cannot be unconditional, because a task created already-done legitimately has no incomplete
step, and a completed task has none either.

Three options:

| | How | Trade-off |
| --- | --- | --- |
| **A. Enforce in core** | The task state machine in `packages/core` refuses to create or reopen an open task with no incomplete step | Honest and testable, but an invariant outside the schema, which this repository has deliberately avoided |
| **B. Denormalise** | Keep `next_action` on the task as a server-maintained copy of the first incomplete step's text | Keeps the constraint, at the cost of a cache that can drift, which D80 calls "not a cache" when it cannot be rebuilt. This one can be rebuilt, so the objection is weaker than it looks |
| **C. Drop the guarantee** | Allow an open task with no steps; the UI nudges | Cheapest, and it quietly weakens the product's best-evidenced feature |

**Recommend A**, with the invariant stated in one place and covered by tests, and noted explicitly
in its decision row as a deliberate exception to the schema-rules principle rather than an
oversight.
B is the serious alternative and the choice should be made knowingly.

### 7.2 Nothing decides whether a step can be added to a done task

Completing a task with incomplete steps left, or adding a step to a completed task, are both
reachable. Proposed: **completing a task is allowed with steps outstanding** (you decided it is
done, and the research never asks the system to overrule you), and **adding a step to a done task
reopens it**, since a task with work left is not finished.

### 7.3 The "already done" path has no step at all

A task created already-done has a title and nothing else, which is deliberate (its only cost should
be a title). But it means the steps table is empty for it, so any code reading "the first step" must
tolerate absence, and any count of steps completed must not treat it as zero-progress work. Worth a
line in the spec rather than leaving it to be discovered.

### 7.4 Reordering steps changes the next action

Moving an incomplete step to the front silently changes what a session will open on, and a session
already running on that task is then pointed at different text. Proposed: **allowed, and the
running session keeps the step it opened on** until it ends, since the alternative is work changing
under you mid-session.

### 7.5 `source` has no value for a note written on a task

The flow document removed notes-on-a-task along with material, so `source` keeps its three values
and no new one is needed. Recording it here because earlier drafts proposed `source = task`, and the
value should **not** be added.
