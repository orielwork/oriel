# The data each object holds, and the decisions

Companion to [`flow-rebuild.md`](flow-rebuild.md), which settles the flow. This settles the
**fields**: what a capture, a task, a step, a session and an activity event each store, what moves
between them at each stage, and what has to change in the schema to get there. Written 2026-12-23.

Section 1 is every call, settled and open, each with a recommendation and the alternative, so they
can be taken in one pass. Sections 2 to 5 are the field tables. Section 6 is the stage-by-stage
handoff. Section 7 lists problems found while writing this that the flow document does not cover.

## 1. The decisions

Seventeen calls, **all now settled** as of 2026-12-23. Each section below keeps its reasoning and
its rejected alternative, because the decision rows these feed should be short and the argument has
to live somewhere.

Migrations are not a constraint on any of them: there are no releases, so every answer was free to
pick the right shape rather than the compatible one.

### The answers, in one table

| | Decision | Outcome |
| --- | --- | --- |
| 1.1 | Rename `item` to `capture` | **Yes**, everywhere including the table |
| 1.2 | Remove the `next_action` default (D28) | **Yes**, and the field becomes steps |
| 1.3 | Remove `POST /v1/sweep` and `POST /v1/review` | **Yes**, both |
| 1.4 | Keep multi-task processing | **Yes** |
| 1.5 | Delete events in the activity log | **Yes**, on permanent deletion only, including sessions |
| 1.6 | Step ordering and completion | Fractional `rank`, nullable `completed_at` |
| 1.7 | The planning surface | A **Plan mode on Tasks**, not a new sidebar row |
| 1.8 | Picking a task in "add to a task" | A **filterable picker**, most recent first, narrower than #60 |
| 1.9 | The multi-task form | A **"create more" switch**, not a repeating fieldset |
| 1.10 | Sessions in the trash | **Excluded**, with the audit saying so and a `session_deleted` event instead |
| 1.11 | Reaching the trash | **`view=deleted`**, not a second boolean |
| 1.12 | `purge_after_days` off by default | **Nullable**, null meaning never |
| 1.13 | Does the last step complete the task | **No.** D40's explicit path stays |
| 1.14 | Captures and tasks share a shape | **Yes.** Title and body on both, required halves inverted, and the first step never pre-filled |
| 1.15 | The fuller field list | Markdown **yes**; attached URLs, priority, effort and labels **no**; steps one line; create-more switch **yes**; drafts **yes**, as a fourth status |
| 1.16 | Deferring stats | Screen, endpoint and rollup **deferred**; the log and the day readout **kept** |
| 1.17 | The document-shaped schema | **Deferred**, and it needs its own pull request |
| 7.1 | The lost first-step invariant | **Resolved by drafts**: the rule is scoped to `open` rather than weakened |
| #43 | Backlog ordering | **Newest first**, deadlines shown but not sorted on. See 1.15 |

Two rules settled alongside these, both from the flow document: processing writes the task's detail
rather than a link, and nothing links a capture to a task in either direction.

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

### 1.5 Delete events in the activity log (SETTLED)

Left to judgement, so here is the judgement and the reasoning, which **changed while writing it**.

**Three event types: `capture_deleted`, `task_deleted`, `session_deleted`.** No new columns, since
`item_id`, `task_id` and `session_id` already exist. Nothing is recorded beyond the id, because the
log is deliberately content-free.

**Written on permanent deletion only, not on a soft delete.** This is the part that changed. The
obvious shape is to log every delete, but with an indefinitely reversible trash a soft delete is not
a deletion at all: the row is still there, still listed, still restorable. Logging it would mean
either accepting a count that overstates what was actually destroyed, or adding
`*_restored` events to correct it, doubling the event types to repair a problem created by logging
the wrong moment.

Recording only the irreversible act avoids all of that, and it answers the question actually asked.
"What was deleted" means what is **gone**; anything in the trash can simply be looked at. So the log
covers exactly the gap and nothing else, and needs no restore events because nothing reverses a
permanent delete.

**Why sessions are included**, which the earlier draft left out: if sessions stay out of the trash
(1.10), a deleted session is reversible only while its toast is up, and after that **the activity
event is the only evidence it ever existed**. That is the strongest case of the three, not the
weakest.

**Foresight, since that was the ask.** Two things this sets up. When sync arrives, a delete event
stream is a more precise way for a client to learn about removals than D84's `last_purged_at`
marker plus tombstone polling, so this is the row that later mechanism will build on. And these
events are erased by `DELETE /v1/activity` along with everything else (D81), which is correct:
"erase my history" should not leave a record of what was erased.

### 1.6 Steps: ordering and completion

Not previously open, but it has to be settled before the table exists.

**Recommend: fractional-index `rank` and a nullable `completed_at`.** Reuse the
`fractional-indexing` library and the server-side generation D75 already specifies for tasks, so
there is one ordering mechanism in the product rather than two. `completed_at` over a boolean,
because it is strictly more informative at the same cost and matches `tasks.completed_at`.

**The alternative:** an integer `position`, renumbered on reorder.

**Why not:** D75 rejected exactly that for tasks, and having two ordering schemes is the kind of
thing nobody remembers which is which.

### 1.7 The planning surface, which has no design

Raised by review and it is the proposal's central structural claim with nothing behind it.
`flow-rebuild.md` argues at length that **the planning surface must show the day and the candidates
together**, and that a date field on a task page is not planning. It then never says what that
surface is, and its own walkthrough says "you open Tasks and see every candidate at once", which
Tasks as built cannot do: per F11 and `web.md`, Tasks defaults to Today and the backlog is a
separate view, so the view split actively prevents it.

**Recommend: a Plan mode on the Tasks screen**, not a new sidebar row. It shows the chosen day's
list and the candidate pool together, with the candidates being open tasks that are unplanned or
planned for an earlier day. Reusing Tasks keeps the primary group at three rows, which F11 cares
about, and planning is a thing you do *to* the day's list rather than a place you go.

**The alternatives:** a seventh row under Views, which F11's clutter argument cuts against; or
folding planning into the close screen, which is coherent (the close already re-dates unfinished
work) but hides daily planning behind an end-of-day ritual.

**This needs an F row either way**, and it is missing from the web work in section 14 of the flow
document.

### 1.8 How "add to a task" picks the task, and when it commits

Three gaps review found in the one flow called a convenience.

**Picking: SETTLED.** A filterable task picker ships with the action: a menu list showing the most
recent tasks, narrowing as you type. Not full-text search over everything, and **narrower than
#60**, which is a command palette for navigation; this is one control inside one flow and could
later become a consumer of whatever #60 builds rather than waiting on it.

That is the right scope. The earlier recommendation was to block the action on #60 entirely, which
would have deferred a flow that only needs a filter over task titles.

**When `processed_at` is set.** **Recommend: on save, in the same request that writes the
description.** Setting it on open would mark a capture dealt with when you abandon the form.

**Atomicity.** This makes add-to-a-task two round trips, so the flow document's "one operation in one
transaction" holds for make-a-task and not for this. Worth stating rather than glossing: the *write*
is atomic, the *interaction* is not.

### 1.9 What the processing form looks like with several tasks

Kept and defended at length in the flow document, never designed, and the current
`process-dialog.tsx` creates exactly one task. Unanswered: is the description per task or shared? Is
the deadline per task? Is "already done" per task? What happens when task 2 of 3 fails validation?

**Recommend: a repeating fieldset where title and first step are per task, and description and
deadline are per task too but collapsed by default**, since the usual multi-task capture is two
unrelated asks that genuinely want different context. Validation is all-or-nothing, matching the
single transaction. Keep the existing `min(1).max(200)` bound.

**The alternative** is a shared description, which is simpler and wrong for the case the feature
exists for: two unrelated outcomes do not share rationale.

### 1.10 Sessions in the trash

Review found a gap that is fatal to a promise made in the flow document. It offers "indefinite
restore" from a Deleted view, but a **session deleted on its own appears in no list** (there is no
session list in v0.1, per D84), so it cannot be restored from one. That contradicts "no single
misclick should cause irreversible loss".

**Recommend: exclude sessions from the trash and say so.** A session is a record of time spent, not
content, and deleting one is rare and deliberate. Amend the reversibility audit to list sessions
honestly as toast-only.

**The alternative** is a session tombstone list, which closes the gap properly and costs a route and
a view for something nobody deletes often.

### 1.11 The trash needs a view parameter

`?deleted=true` means *include* deleted, not *only* deleted, so the Deleted view cannot be built from
it. **Recommend `view=deleted`**, consistent with the other views, rather than a second boolean.

### 1.12 `purge_after_days` cannot be "off" as the column stands

`purge_after_days` is `integer NOT NULL` under `CHECK(purge_after_days > 0)`. "Off by default" needs
either a nullable column or a relaxed check.

**Recommend: make it nullable, with null meaning never.** `0` meaning off is the pattern D54 used
for rate limiting, but a nullable column says "no deadline" more plainly than a magic zero, and the
check stays as a guard on real values.

**And one ruling is needed:** does a permanent delete move `last_purged_at`? D84 defines it as
moving "whenever a purge removes rows, in the purge transaction", and a permanent delete removes
rows outside a purge. **Recommend yes**, because the marker exists so a polling client knows it must
resync, and a tombstone vanishing is exactly the case it guards.

### 1.13 Does completing the last step complete the task?

**Recommend: no.** Completing work and deciding a task is finished are different judgements, and D40
already makes ending a session with `complete_task` the explicit path. Auto-completing would also
make reordering or adding a step feel like it un-finished something.

**The alternative** is to auto-complete, which is satisfying and removes a click, at the cost of the
system deciding you are done.

### 1.14 Captures and tasks share a shape, and what processing pre-fills

New design input: captures and tasks should look alike, carrying similar fields such as a title and
content, so creating a task can fill them quickly and leave the user editing rather than typing from
nothing.

**This is in scope and does not conflict with anything.** It is worth separating from 1.15, which is
deferred: the part that collides with settled decisions is **tags, priority and effort** (D02, D33,
D77). A title and a body collide with nothing. So the shape can land now and the fields that need
their own pull request can wait.

**Recommend: `captures.title`, nullable, alongside the existing required `captures.text`.**

| | Capture | Task |
| --- | --- | --- |
| Title | `title`, **nullable** | `title`, **required** |
| Body | `text`, **required** | `description`, **nullable** |

**The inversion is deliberate and worth keeping.** A capture is text that arrived, so the body is the
thing and a title is a bonus. A task is a named piece of work, so the title is the thing and the body
is a bonus. They mirror in shape and invert in which half is load-bearing, which is exactly the
difference between something that showed up and something you committed to.

**Why title must be nullable.** Structured sources have one: a GitHub issue title, an email subject,
an RSS headline. Quick captures do not, and **asking for one would break design rule 1**, which
requires capture to take seconds and involve no decisions. So collectors populate it, the quick
composer never shows it, and processing treats it as a head start when present.

**What processing pre-fills, and the one field it must not.** This is the important half, because
pre-filling is in tension with the argument that settled this whole review: writing the plan is what
closes the loop, so anything pre-filled is thinking deferred.

The tension resolves on a clean line:

| Field | Pre-filled? | Why |
| --- | --- | --- |
| `title` | **Yes**, from `captures.title`, or left empty | A title says *what this is*. Copying it saves typing and defers no thinking |
| `description` | **Yes**, from `captures.text` | Same: it is context, not a plan |
| `deadline` | **Yes** if the capture names one | A fact from the outside world |
| **The first step** | **No. Always empty.** | A step says *what you will do*. This is the plan, it is the d ≈ 0.99 mechanism, and pre-filling it would hollow out the feature the whole redesign protects |

So the form opens mostly filled and with the cursor in the one field that matters. That is a better
answer than either extreme: it removes the typing without removing the thinking, and the single
empty field is a visible prompt rather than a blank form.

**Markdown stays out for now.** `text` and `description` are plain text, as `web.md` already has it.
A rich body is a far more inviting place to paste a capture wholesale, which is the behaviour this
review spent six revisions designing against, so it belongs with 1.15 rather than here.

**Naming alternative:** if true symmetry matters more than accuracy, both bodies could be `content`.
Recommended against: `text` is what a capture is, `description` is what a task's prose does, and a
shared generic name would say less than either.

### 1.15 The rest of the proposed fields, one at a time

A fuller field vision was put forward: markdown descriptions, attached URLs, priority, effort,
labels, steps with their own title and description, a "create more" switch, and draft tasks. They do
not all land the same way, so here is each on its own.

#### Markdown descriptions: **yes**

Recommended against in an earlier draft on the grounds that a rich body invites pasting a capture
wholesale. **That objection was weak** and is withdrawn: a plain textarea is just as pasteable, so
markup changes rendering rather than behaviour. Storage does not change at all, since markdown is
text, which makes this a frontend cost only: a renderer and sanitising. Worth it.

#### Attached URLs, separate from the description: **defer to v0.2**

Not because it is a bad idea, but because **it would be the second link mechanism**. D73 already
parses `http(s)` URLs out of the text and returns them as a `links` array, so links are clickable
today without being stored. D64 already plans an `item_links` table for v0.2 alongside files and link
previews, which is where an explicit, ordered, curated link list belongs.

Adding one now means parsed links and attached links coexisting, and the v0.2 work having to
reconcile them. The gap in the meantime is prominence: a URL in the third paragraph is not at the
point of performance. Putting links at the top of the description covers that without a mechanism.

#### Priority: **no, and this one is already settled against**

The condition set was "if research supports it". **It does not.** `research.md` has no row on
prioritisation at all, and **D77 rejects a numeric priority outright**, on the grounds that
collapsing importance, urgency and execution order into one score adds a decision to every task and
hides legitimate choices such as starting with an easy one. D33 and D02 list it as a non-goal.

**What the need actually is**, because it is real: a way to decide what to do next. Oriel already
answers it with `rank`, the order you chose, which is D77's entire point. Priority would be a second,
worse answer to a question already answered.

**How rank is actually decided**, since "rank already answers it" only holds if rank is decidable.

**Mechanically** (D75): the client sends position intent, never a rank string. Append to a day,
insert before or after a given task, or move to the end. The server generates a fractional index
between the neighbours, so no other row is renumbered. Unranked tasks sort last.

**By whom: you, by arranging the day's list.** There is no rule and no formula, and that is the
point. The decision is small and concrete: four to seven things you have already committed to, in
front of you at once, with each one's deadline visible beside it (D30, D31: a deadline is shown as
information and nothing is ever overdue). Ordering that is a minute's work.

**Why that is a different act from assigning a priority**, which is the real reason one replaces the
other:

| | Priority | Rank |
| --- | --- | --- |
| What it claims | This task **is** important | I will do this **third today** |
| Scope | A property of the task | A position in one day |
| Lifetime | Persists until changed | **Cleared at the close** when a task returns (D78) |
| When you decide | At creation, against an abstract scale | At planning, against the other things you chose |
| What it costs | A judgement on every task, forever | One arrangement per day |

Rank is transient by construction: a task returning to the backlog loses its rank entirely, so
nothing accumulates and nothing has to be re-scored. Priority would be a permanent claim made in
the absence of the context that decides it.

**What informs the arrangement**, all already present: the deadline, `times_carried` (how often this
has slipped), the cue if one is set, and how many steps the task has, which is the closest honest
proxy for size without anyone estimating it.

**Backlog ordering, which rank does not cover: SETTLED as newest first.** Within a day rank is the
answer, but the backlog has no rank by construction, since the close clears it when a task returns
(D78). That left #43 open, and it is now answered.

**Newest first, with deadlines shown but never sorted on, and filtering as the way to find things.**

The reasoning turns on a distinction worth keeping in the spec, because it explains why the Inbox and
the backlog take opposite orders: **the Inbox is a queue you drain, the backlog is a pool you pick
from.** Every capture must eventually be processed, so oldest-first is right there and prevents
burial. Not every backlog task will ever be done, and that is a legitimate outcome, so oldest-first
would give a list you are never obliged to clear a permanently stale top: the same twenty avoided
things greeting you every visit. That is a guilt list, and it cuts against the no-punishment
reasoning behind D31.

**Why not sort by deadline**, which is the obvious alternative: it is urgency inference, which D76
rules out for lists and D75 rejects outright for rank ("no automatic reordering by deadline, age, or
carry count"). The deadline is shown on the row, so the information is present without the list
making a judgement with it.

**And the honest framing: this is a search problem more than a sort problem.** Finding a specific
task in a long backlog is what the filterable picker (1.8) is for; the default order only decides
what you see before you start filtering. Newest first is the sane default rather than a claim about
what matters.

This closes #43, which should be done in the same pull request as the decision rows, so the board
and the repository move together.

#### Effort: **no, and the research mildly argues against it**

Same condition, same answer, with a sharper reason. `research.md` has nothing on effort estimation,
and **Barkley's time-blindness finding is an active argument against asking**: impaired time
perception makes estimates unreliable, and an unreliable number that then drives decisions is worse
than no number. Design rule 7 applies, since this would be structural.

**What the need actually is:** picking something small when depleted. Two things already serve it.
`planned_focus_minutes` on a session says how long you are giving this, which is a commitment rather
than a prediction. And steps make a large task approachable without anyone estimating it, because
the next step is always one thing.

#### Labels: **defer, and the reason is sharper than the non-goal**

D33 and D02 make tags a non-goal, which would need a Changes row. But that is not the strongest
objection, and the new justification offered (an RSS collector labelling things "article" or
"research read") is legitimate and was not considered when D33 was written, so it deserves a real
answer rather than a citation.

**Three reasons to wait, in increasing order of weight:**

1. **The justification depends on a v0.1 non-goal.** Collectors beyond HTTP capture are out of scope
   (D02), so the feature that needs labels is not arriving this cycle.
2. **`captures.source` already covers origin filtering**, and its definition says "collectors add
   their own". An RSS collector sets `source = rss` and you can filter on it for free. That covers
   where something came from, though not what kind of thing it is.
3. **Labels on captures are how this becomes a knowledge base**, which is the decisive one. Six
   revisions went into keeping captures from accumulating as a managed resource, and a label is
   precisely the affordance that makes an inbox worth curating instead of draining. The RSS case
   wants labels exactly where they are most dangerous.

**SETTLED: no labels on captures, ever, and labels on tasks deferred to v0.2.** The first half is
the stronger decision: it is not a scheduling choice but a rule about what a capture is allowed to
accumulate, so it belongs in a decision row rather than a backlog item.

**If labels do come, they belong on tasks, not captures**, and the table shape proposed (labels as
their own rows, renameable and deletable) is right. Filtering work you have committed to is a
different act from filing things you have not looked at yet.

#### Steps with their own title and description: **SETTLED, one line only**

**A step with a title and a description is a task.** Allowing both is how a two-level structure
becomes an arbitrary tree, and the task's own description already holds context for every step.
The simple version asked for is also the correct one: **a step is `content`, an order and a completion
time.** If a step needs explaining at length, that is the signal it should have been a task.

#### A "create more" switch for multi-task processing: **yes, and better than what was proposed**

This supersedes the repeating-fieldset recommendation in 1.9. One task at a time with a switch that
keeps the form open and the capture in view is simpler to build, handles per-task fields without a
layout problem, and matches how the need actually arises: you finish one, then notice there is
another. Treat 1.9 as answered by this.

#### Draft tasks: **yes, as a status, and it resolves 7.1**

The most useful of the new proposals, because it is the same question as section 7.1 seen from the
other side. 7.1 asks what guarantees an open task has a first step once `next_action` is gone. A
draft is precisely a task that does not have one yet.

**Recommend `draft` as a fourth `status` value**, not a flag, so the states stay mutually exclusive:

| Status | Means | Invariant |
| --- | --- | --- |
| `draft` | Started, not ready | **No step required** |
| `open` | Real work | **At least one incomplete step** |
| `done`, `dropped` | Finished or abandoned | No step required |

That turns 7.1's awkward exemption into a principled one: the rule is not weakened, it is scoped to
the status it applies to, and "already done" tasks fall out naturally too. Drafts are excluded from
Today, from planning and from every count.

**One honest caution.** A drafts pile is the same shape as the problem this review kept closing: a
place unfinished things accumulate. The existing answer to "not ready to write a step" is to leave it
as a capture, and that answer is better whenever it applies. Drafts earn their place for the case
where you have already started shaping the task, not as a general escape from finishing.

### 1.16 Deferring stats, and the one piece that must not go with it

**Settled: the Stats screen, `daily_stats` and `GET /v1/stats` all defer past v0.1.** The reasoning
offered was that stats are cosmetic while v0.1 should carry only what makes the loop usable, and for
the *screen* that is right: you can run capture, process, plan, execute and close without ever
opening it.

**But "stats" is four things, and they do not defer together.** Separating them is the whole of this
decision:

| | Defer? | Why |
| --- | --- | --- |
| The **Stats screen** | **Yes** | Nothing in the loop needs it |
| `GET /v1/stats` | **Yes** | It exists to serve that screen |
| `daily_stats`, the rollup | **Yes** | A read-through projection of the log (D80), rebuildable whenever it is wanted, so nothing is lost by not building it yet |
| **`activity_events`, the log** | **No. It must still be written.** | It is the only thing here that **cannot be backfilled**: history not recorded as it happens is gone. Everything above is derived from it, so writing it now is what makes deferring the rest free |
| The **day progress readout** | **No** | See below |

**The readout is not part of stats and should not be swept up with it.** It is the one piece the
research actually asks for: the monitoring row is Strong and specific that *how often* you monitor
drives the effect, which is exactly the argument for a readout in the shell and against a screen you
have to visit. Deferring the screen strengthens that case rather than weakening it, because with no
Stats screen the readout is the only monitoring there is.

It is also nearly free, which is the part worth knowing: **"3 of 7 today" reads the tasks table
directly**, counting today's tasks and how many are done. It does not touch `daily_stats` or
`/v1/stats` at all. Focus time, if included, reads sessions the same way. So the readout survives the
deferral untouched and needs none of the machinery being deferred.

**Net effect: this removes a projection, an endpoint and a screen from v0.1**, keeps the one
irreplaceable thing, and keeps the one research-backed one. A real simplification rather than a
trade.

### 1.17 The document-shaped schema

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
| `title` | text, **nullable** | **New.** Set by collectors that have one (an issue title, an email subject); null for quick captures, which must never be asked for one. Pre-fills the task title at processing (section 1.14) |
| `text` | text, required | What arrived, the body. Links stay in the text [D59, D73] |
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
| `status` | enum | `open`, `done`, `dropped`, `draft` [D31, D92]. A draft needs no step and appears in no working view; an open task must have at least one incomplete step (1.15) |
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
| `content` | text, required, not blank | The step itself, one line. Check constraint, as `next_action` has today |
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
| **Add `capture_deleted`, `task_deleted`, `session_deleted`** | Settled (1.5). Written on **permanent** deletion only, never on a soft delete, so no restore events are needed |
| Keep `count`, `source`, `age_ms`, the session durations, `times_carried`, the close snapshot | All still earn their place [D79, D82] |

`ITEM_OUTCOMES` in `packages/core` is deleted, since it is the enum behind both dropped columns.

**daily_stats: none of this is v0.1 work.** The rollup defers past v0.1 along with the screen and
the endpoint (1.16), so what follows is what it gains **when it arrives**, not a change to make now.
It stays a read-through projection of the log [D80], so it can be built and back-filled whenever it
is wanted.

| What it gains, later | Why |
| --- | --- |
| **`captures_dismissed`** | Derived from activity rows that created no task and touched none |
| **`steps_completed`** | Optional. Granular progress for the readout |
| **`swept`, derived rather than stored** | A day with at least one processing event, rather than a `sweep` event (section 1.3) |

Everything else is unchanged.

## 6. The handoff, stage by stage

What each stage reads and what it writes, field by field.

### Capture writes

`text`, `source`, optionally `payload` and a client `captured_at` which becomes `created_at` [D74].
Nothing else is set, and no decision is asked for. The only reads are validation.

### Process reads a capture and writes a task

| From the capture | Into the task | Pre-filled? |
| --- | --- | --- |
| `title`, when a collector set one | `title` | **Yes**, editable |
| `text` | `description` | **Yes**, editable |
| A date the outside world set | `deadline` | **Yes**, when the capture names one |
| What you will actually do first | The first **step** | **No. Always empty**, and it is the only required field on the form |
| Nothing worth keeping | Nowhere. The capture is dismissed | |

**The form opens mostly filled with the cursor in the one field that matters** (section 1.14). The
asymmetry is the point: everything describing *what this is* can be copied across, and the one thing
describing *what you will do* cannot, because writing it is the planning that closes the loop.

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
