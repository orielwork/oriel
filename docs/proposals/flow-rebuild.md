# Rebuilding the capture-to-done flow

A proposal, not a decision. Nothing here is settled until it has a row in
`decisions.md` or `frontend-decisions.md`. Written 2026-12-22, revised three times the same
day after review, for the cycle after the current web slices.

## The recommendation, in short

Everything below this section is the argument. This is the answer.

**Things arrive. You turn each one into work or decide it does not matter. Separately, you
choose what you are doing today. Then you work on one thing at a time. At the end of the day you
tidy up what did not get done.**

### The two things that exist

**A capture** is a piece of text that arrived, from you, an interruption or an automation. Two
facts are stored about it: whether you have dealt with it, and whether it is pinned to a task.
That is all. No categories, no types, no outcome labels.

**A task** is a title, an optional description, an ordered list of steps, an optional cue, and
once planned, a day and a position in that day. **The next action is the first unfinished step**
rather than a field of its own.

### The sweep: four choices per capture

| You choose | What happens |
| --- | --- |
| **Make a task** | You write the title, the first step and any context worth keeping. The capture becomes a receipt |
| **Already did it** | Makes a task that is already finished, so it counts in the day |
| **Add to a task** | Pins the capture to an existing task. For what cannot sensibly be retyped: a link, a long reference, quoted prose |
| **Dismiss** | You looked and it does not matter. It stays in Processed in case you were wrong |

The central change: **processing does not pin the capture by default.** Context is carried into
the task by writing it, and writing it is the planning that stops the thought nagging. Pinning a
note and moving on only postpones the thinking.

### Four lists

| List | Holds | Order |
| --- | --- | --- |
| **Inbox** | Not dealt with, inside the window. The only place you work | Oldest first |
| **Older** | Not dealt with, past the window. Same actions, uncounted, so a gap is not a wall | Oldest first |
| **Processed** | Dealt with | Newest first, it is an undo stack |
| **Deleted** | Removed | |

### When each kind of planning happens

| | When | Why |
| --- | --- | --- |
| Title, description, first step | In the sweep | An unfinished thought nags until a plan exists |
| The cue | In advance, sweep or planning | It only works if set before the moment arrives |
| Which day, what order | At planning | You need everything in view or you overcommit |
| The remaining steps | While you work | Listing every step upfront is procrastination in costume |

A session opens straight on the next step. It never opens by asking you to plan.

### New, gone, and kept

**New:** `tasks.description` and steps; the Processed list; material, as the exception rather
than the default; a quiet day-progress readout in the shell; a planning form that writes the
if-then sentence; and a rule that a collector emits one capture per thing.

**Gone:** references; "done now" as a special case, since it is now just a finished task; the
Archive, split into Older and Processed; every outcome label on a capture, including in the
activity log; the link from a task back to the capture that made it; `POST /v1/sweep` and
`POST /v1/review`; and `next_action` defaulting to the title.

**Kept despite pressure to cut:** making several tasks from one capture, because a forwarded
message bundling unrelated asks is real; dismiss, because an irrelevant capture holds the only
copy of its text; planning as its own stage, because planning one capture at a time overcommits
the day; one capture to one task, because a note serving many tasks is how this becomes a
library; and the capture keeping its text, because duplication is an annoyance while losing the
original is unrecoverable.

**Revision history, because the model moved three times and each move removed something:**

- **First draft** had two relations: a task's *source* capture (`tasks.item_id`) and a capture
  attached as *material*. Review found the states were not a closed set of permutations, and
  that source was a second mechanism doing the job attachment already does. Source was dropped.
- **Second draft** made attachment many-to-many and claimed that was what closed the states.
  That claim was wrong: closure came from dropping source, and the table has the identical
  shape with a single pointer. Review also found that many-to-many invites reuse, and reuse is
  the seed of the knowledge base this document exists to avoid. **A capture now attaches to at
  most one task.**
- **Third draft** kept a three-value outcome enum on the capture (`task`, `material`,
  `dismissed`). Review found `task` and `material` are functionally identical, both being an
  attached capture, with only provenance separating them, which is the same fact source was
  dropped for. And `dismissed` is the same stored state as "made a task and kept no note".
  **The enum is gone from the capture, and from `activity_events` with it.** A capture's state
  is now `processed_at` and `task_id`, and nothing else.

Each revision removed a field or a relation and nothing was added to compensate, which is the
sign the model was carrying ideas it had not earned.

## 1. How to read this

Sections 2 to 5 are the argument and the model, and section 5 is the state machine. Section 6
is names, 7 is the flow, 8 answers questions directly, 9 is subtasks, 10 and 11 are additions
and removals. Section 12 walks scenarios, 13 is the rules and edge cases, 14 is the cost and
order, 15 is what I still need from you.

If you read only the summary above, you have the whole recommendation. If you want the
reasoning behind one part of it, sections 5 and 11 carry the most.

## 2. The test

Every part of the flow has to answer two questions:

1. **Which research finding does this serve?** `docs/research.md` lists ten findings and seven
   design rules. A feature that serves none of them is a feature we inherited from somewhere
   else, and inherited features are the ones that feel wrong without anyone being able to say
   why.
2. **Would we build it this way if we started from the finding?** This is the harder question,
   and it is the one that caught everything below.

A third test earned its place during review, because it is what removed the enum:

3. **Does this piece of state change anything the user would do?** If two states lead to the
   same available actions, they are one state wearing two labels.

Applying these is what produced this document. It is worth saying plainly what the first two
found: **Capture, Plan, Execute and Close each trace back to a research row. Process does
not.**

## 3. Diagnosis: three symptoms, one cause

You raised three complaints. They are the same complaint.

**Symptom one: references feel wrong.** The four processing outcomes (task, reference,
discard, done now) are GTD's processing tree with "delegate" removed. GTD is a filing
methodology; its reference file presumes an organising and retrieval discipline. Oriel has no
search (#60 is unbuilt), no tags, no projects and no folders, by decision (D33). So a
reference here is text in an oldest-first list with no retrieval path except scrolling.

That is bad, but the decisive problem is different. Processing exists because of the Zeigarnik
finding, and the research is explicit that writing it down is not enough: the *plan* is what
brings the relief. "Mark as reference" produces no plan. Discard produces no plan either, but
discard is honest, it says this does not matter and the loop closes. Reference says "this
matters, later, somehow", which is precisely the open loop the finding describes. It preserves
the intrusive thought while feeling like it resolved it.

**Symptom two: done now vanishes.** I checked: `daily_stats` has `items_captured` and
`items_processed` and no per-outcome breakdown. A `done_now` is recorded in `activity_events`
and surfaced nowhere. Five two-minute jobs cleared during a sweep leave no visible trace,
which contradicts one of the rows the research marks Strong (monitoring across 138 studies,
with the effect *larger* when progress is recorded) and design rule 4.

**Symptom three: "Archive" is inaccurate.** It holds references plus unprocessed items older
than `archive_after_days`. So it means "the filing cabinet, plus the pile you ignored for two
weeks": the two categories you would least want to open, and nothing you actually finished.
Meanwhile items that *were* processed appear in no view at all.

**The cause.** Processing in Oriel is a **classification** step: it labels an item with an
outcome and leaves the item sitting there. Every symptom follows from that. A classifier needs
a bucket for everything, so it grows a bucket for non-actionable things (reference). A
classifier records a label rather than an act, so finishing something produces a label and not
a record (done now). A classifier leaves labelled things lying around, so you need somewhere
to put them, and that somewhere gets a name that has to cover both the labelled and the
ignored (archive).

The fix is to make processing a **conversion**. A capture goes in, work comes out, and the
capture becomes a receipt that you may keep attached to the work. The labels go with the
classifier: by section 5 there is no outcome field left at all.

## 4. The model

Four nouns.

| Noun | What it is | Lifetime |
| --- | --- | --- |
| **capture** | A piece of text that arrived from somewhere. Typed, shared, pushed by a collector, written during an interruption, or written onto a task. | Until you delete it |
| **task** | Something to do, with a required concrete next action and an optional when/where cue. | Until done, dropped or deleted |
| **session** | A bounded run at one task's next action, with its events. | Minutes |
| **day** | The workspace day: what is planned, what happened, and the close. | A day |

And **one relation**:

> A capture may be attached to **at most one** task. A task may have any number of captures
> attached. An attached capture is called that task's **material**.

One nullable `captures.task_id`. `tasks.item_id` is dropped. There is no separate "source"
pointer: a capture that produced a task is simply attached to it, if you kept it.

### Why one task and not many

Many-to-many invites **reuse**, and reuse is how a knowledge base starts. "This note is useful
for two things" becomes "let me keep notes that are useful for many things" becomes a library
you maintain instead of work you do. The example I used in the second draft, a tax reference
number serving both "File the return" and "Claim the rebate", is a description of a reusable
fact, and that is precisely the thing this document exists to keep out.

The one-to-one rule makes a structural guarantee instead of a cultural one: **a capture belongs
to exactly one piece of work, or to none.** Nothing can accumulate as a shared resource,
because the schema has nowhere to put it.

The case that seemed to force many-to-many mostly dissolves. "Email from the landlord: pay the
£400 by Friday and send the meter reading 44821" makes two tasks, and the note looks like it is
needed on both. But if processing did its job, the next actions are "pay £400 to the landlord"
and "send meter reading 44821", and neither task needs the raw note at all. **Pressure to
attach one capture to two tasks is usually a sign the next actions are not concrete enough**,
which is the thing processing exists to fix. The constraint turns into a useful prompt rather
than a limitation.

There is deliberately **no "split a capture" operation**, and an earlier draft of this section
implied one by saying the capture should have been split. It should not: the capture is a
record of what arrived and splitting it would rewrite that. The two resolutions are writing
concrete next actions, as above, and when a fact genuinely has to appear on a second task,
writing it there, which is the escape hatch below.

When a fact genuinely does serve two tasks, there is an escape hatch that costs a deliberate
act: **write it on the second task**, which creates a second capture, born attached. One copy
per piece of work, made on purpose. No linking, no library. Two captures the user chose to
create is a different thing from one text the system stored twice, which is what D61 was about.

### The four options, scenario by scenario

The cardinality question came back twice, so here is the full comparison rather than a verdict.
Four options:

1. **No relation.** Processing creates tasks; a capture never attaches. Context must be
   transcribed into the task's own fields.
2. **One to one.** A capture attaches to at most one task. The proposal.
3. **Narrow many to many.** A capture may attach to several tasks, but only ones it created.
4. **Full many to many.** Any capture, any number of tasks, any time.

And nine scenarios:

| | Scenario | 1. None | 2. One | 3. Narrow | 4. Full |
| --- | --- | --- | --- | --- | --- |
| S1 | Atomic capture, one task, context useful: "call the dentist, 0244..." | Transcribe into the step. Works | Transcribe into the step; attach only if it will not fit | Same as 2 | Same as 2 |
| S2 | Atomic capture, one task, context redundant: "fix the sink" | Perfect, nothing kept | Nothing kept, dismiss | Same as 2 | Same as 2 |
| S3 | Non-atomic, one containing outcome: the vendor X decision | **Fails.** A paragraph of rationale has nowhere to live | One task, one attachment, every step sees it | Same as 2 | Same as 2 |
| S4 | Non-atomic, unrelated outcomes, no shared context: Sam's message | Fine | Attaches to the first; the other needs nothing | Same as 2 | Same as 2 |
| S5 | Non-atomic, unrelated outcomes, **shared** context | **Fails** like S3 | **Costs retyping** on the second task | Solved | Solved |
| S6 | A capture arrives later for an existing task: the tax reference | **Fails completely.** Nowhere to put it | Attach (T2 or T5) | Same as 2 | Same as 2 |
| S7 | Noise: a newsletter link | Fine | Dismiss | Same as 2 | Same as 2 |
| S8 | A note written on a task mid-session: the portal URL | **Fails.** No note surface at all | Born attached | Same as 2 | Same as 2 |
| S9 | One fact needed by two separate pieces of work over time | Fails | **Refused by design** | Refused | **Permitted** |

What the table shows:

**Option 1 is dead.** S6 and S8 are not edge cases, they are the whole reason material exists,
and it fails both.

**Options 2, 3 and 4 differ in exactly two rows, S5 and S9.** Everything else is identical, so
the entire decision is those two scenarios.

**Option 3 is the worst of the four, and I was wrong to offer it as a middle ground.** To
enforce "only tasks it created", the system has to store which tasks it created, which is
provenance, the thing dropped in the first revision. So option 3 costs a join table *and* a
restored provenance record. The only way to avoid that is to permit attachment solely during
the processing request and forbid it afterwards, which breaks S6 and T5, the ability to change
your mind. It is more expensive than option 4 and less capable.

**So the real choice is 2 versus 4, and it reduces to one question: should S9 be possible?** S9
is the reusable-fact store. Permit it and Oriel can hold facts that outlive any single piece of
work; refuse it and the schema cannot express a library.

**Subtasks landing in v0.1 shrinks option 4's remaining advantage to almost nothing.** S3 used
to be the strongest case for many-to-many and is now handled by one task with steps. That
leaves S5, and S5 is unstable: shared context between two outcomes nearly always admits a
containing outcome, because **the shared context is usually what the outcome is about**. "I'm
on leave next week, so cover the standup and review Priya's PR" has a natural parent. So does
"the office is shut Friday, so reschedule the call and stand the contractor down". Each time I
try to build S5, it collapses into S3.

Which leaves option 4's genuine advantage as S9 alone: the case being deliberately refused.

**The honest cost of option 2**, stated once more so it is not buried: when S5 does not
collapse, the same text ends up in two captures, so deleting one leaves the other. Option 4
would be one capture and one delete, which is better for D58 and closer to D61's spirit. That
cost is real, and it is paid to keep a library structurally impossible rather than culturally
discouraged, because what the schema permits is what behaviour drifts toward.

### Why material points and never copies

The obvious alternative is to give tasks a `notes` text field and have "add to task" append
the capture's text into it. I rejected it for a reason the repo already holds: D61 removed the
note from the `interrupt` event specifically so there would be **one copy of the text to
delete**. Copying capture text into task notes creates two copies and breaks the same promise
D58 makes about truly deleting your data.

So material points. Which has a pleasant consequence: writing a note directly on a task is
just a capture that is born attached. There is exactly one text container in the system, and
the thing you capture from the world, the thought that interrupted you, and the note you wrote
on a task are all the same object in different states.

## 5. Capture state

Two fields. That is the whole state.

- **`processed_at`**: null, or when you dealt with it.
- **`task_id`**: null, or the one task it is attached to.

There is **no `outcome` field**. The third draft had one with three values and review
dismantled it: `task` and `material` were functionally identical, both being an attached
capture, and `dismissed` was the same stored state as "made a task and kept no note". Section 8
has the full argument. The short version is that the outcome described **the processing event,
not the capture**, and events belong in `activity_events`.

### Every permutation

| `processed_at` | `task_id` | Valid | What it means |
| --- | --- | --- | --- |
| null | null | **Yes** | Unprocessed. In **Inbox** if inside the window, **Older** if not. |
| null | set | **Impossible** | Attaching a capture processes it. See T2. |
| set | set | **Yes** | Attached to a task. This is that task's material. |
| set | null | **Yes** | Dealt with, nothing kept. Covers a dismissal, a task made without keeping the note, and a capture whose task was purged. In **Processed**. |

Four permutations, one impossible. The last row is deliberately one state rather than three:
whichever way you arrived there, the actions available are identical (leave it, attach it,
reopen it, delete it), and state that changes nothing you would do has not earned its place.

### Every transition

| | From | Action | To | Rule |
| --- | --- | --- | --- | --- |
| T1 | unprocessed | process | processed | Sets `processed_at`. May create one or more tasks, may attach to at most one, may do neither. The four UI actions in section 7 are all this transition with different arguments. Creating several tasks leaves **no relational trace** that they share an origin: see section 8. |
| T2 | unprocessed | attach to a task | processed, attached | Attaching implies processing, so this is one action rather than two. |
| T3 | processed, attached | detach | processed, unattached | |
| T4 | processed, attached | move to another task | processed, attached elsewhere | One action, so a mis-filed note is one step to fix rather than a detach-then-attach dance. |
| T5 | processed | attach | processed, attached | Changing your mind after the fact is allowed and needs no ceremony. |
| T6 | processed | reopen | unprocessed, detached | Back to the Inbox. |
| | processed | process again | **rejected, 409** | Reopen first. This is the only rejection, and it falls out of the spec's existing rule that any transition not listed is a 409. |

Six transitions and one rejection, down from ten and three. Every rejection the previous draft
had was protecting the enum rather than the user: forbidding the attachment of a dismissed
capture, for instance, was stopping you from saying "actually this is useful for that task
after all", which is a thing you should simply be able to do.

### The four views

- **Inbox:** `processed_at` is null, created inside `archive_after_days`. The only place you
  work. Oldest first (D76).
- **Older:** `processed_at` is null, created before that. Same actions, out of the way.
- **Processed:** `processed_at` is set. Newest first.
- **Deleted:** tombstones (#58, #69).

**Inbox is oldest first because it is a queue you drain. Processed is newest first because it
is an undo stack.** Worth writing down as a decision rather than letting it look like an
inconsistency.

Processed exists for **undo and trust**, not browsing. You process fast, and you need to find
the one you mis-tapped twenty minutes ago after the toast has gone. Its value as a reading
list is near zero: no badge, no promotion in the sidebar, no count anywhere. Each row shows
when it was processed and what it is attached to, which is all there is to show.

## 6. Names

| Now | Proposed | Why | Confidence |
| --- | --- | --- | --- |
| item | **capture** | "Item" is a noun with no content. "Capture" says what it is, and the verb and the noun agree, which matters when capture is the headline act. Runner-up was "note", rejected because it collides with notes-on-a-task. | High |
| inbox | **inbox** | Universally understood, and it is literally a queue of incoming things. | High |
| archive | **Older** (unprocessed) and **Processed** (dealt with) | One misnamed view splits into two correctly named ones. "Older" is deliberately boring: it should not attract you. "Stale" would be a judgement and design rule 5 forbids that. | High |
| reference | *removed* | See section 11. | High |
| (new) | **material** | A capture attached to a task because the work needs it. A word for the relation, not a stored state: there is no `material` value anywhere in the schema. | High |
| discarded | **dismiss** | The name of a processing action, not a state. "Discard" sounds like deletion and we have real deletion; dismiss is "I looked at this and chose nothing". | Medium |
| done now | **already done** | Also an action name, not a state. See section 11. | Medium |
| sweep | **process** | "Sweep" is a colloquialism that looks familiar. The verb is process, so the ritual is processing. | Medium |
| trigger | **when** in the UI, **cue** in the docs | "Cue" is the research's own word. "Trigger" carries other connotations for this audience. | Medium |
| next action | **next action** | Concrete, and it matches design rule 2 exactly. Keep the term, but section 9 turns it into a read of the task's first incomplete step rather than a column of its own. | High |
| triage | *define or cut* | A placeholder in `web.md` with no stated behaviour. I think it meant bulk-planning the backlog, which belongs inside Backlog as a mode, not as a word nobody can define. | High |
| backlog | **backlog** | Standard, and the task equivalent of Older. Keep. | High |
| attachments (v0.2, #36) | **files** | Plain, and it stops overlapping "material". | Medium |

Note what moved: **dismiss, already done and material are all now action or relation names
rather than stored values.** The vocabulary survived the enum.

## 7. The flow

The first draft had one diagram that mixed stages, object states and relations into a single
graph, which is why it did not read. Here are three, each showing one thing.

### The daily loop

Stages only. No objects.

```mermaid
flowchart LR
  CAP[Capture] --> PRO[Process]
  PRO --> PLA[Plan]
  PLA --> EXE[Execute]
  EXE --> CLO[Close]
  CLO -->|unfinished work| PLA
  EXE -.->|interruption| CAP
```

### A capture's life

The two fields from section 5, and nothing else. Note that **no arrow turns a task into
material**: a task is never material, only a capture is.

```mermaid
stateDiagram-v2
  [*] --> Unprocessed: captured
  Unprocessed --> Attached: attach to a task
  Unprocessed --> Unattached: process, keeping nothing
  Unattached --> Attached: attach
  Attached --> Unattached: detach
  Attached --> Attached: move to another task
  Attached --> Unprocessed: reopen
  Unattached --> Unprocessed: reopen
  note right of Unattached
    One state, however
    you got here: dismissed,
    a task made without
    keeping the note, or a
    task since purged.
  end note
```

### What a task is made of

```mermaid
flowchart TB
  subgraph TASK[A task, in any status: open, done or dropped]
    TITLE[title]
    DESC[description: context carried<br/>over from the capture, optional]
    STEPS[steps, ordered. The next action<br/>is the first incomplete one]
    CUE[cue: when and where, optional]
    PLAN[planned_for + rank, set by Plan]
    MAT[material: zero or more captures,<br/>the exception not the default]
  end
  SESS[A session opens on the next action,<br/>shows the material, and lets you<br/>add steps as you go] --- TASK
```

**The description is new**, and it is what makes transcription work: a paragraph of rationale is
not a step, so without it there is nowhere for non-actionable context to go and the capture has
to stay attached to carry it. With it, processing can move the context across and material drops
back to being the exception.

**Capture.** Unchanged, and it must stay unchanged: seconds, no decisions, design rule 1. The
only addition is that a note written on a task is also a capture, born attached.

**Process.** Four actions, one transition, no stored outcome. What separates them is what they
create and whether they attach, which is where the difference always actually lived.

| Action | Creates | Attaches the capture? |
| --- | --- | --- |
| Make a task | One or more open tasks, each with a title, a first concrete step, and optionally a description and a cue | **No.** The context is carried across; the capture becomes a receipt |
| Already done | One task, created with `status = done` and `completed_at` set | No |
| Add to a task | Nothing | Yes, to the task you pick. This is T2 and the deliberate case |
| Dismiss | Nothing | No |

**On not attaching by default:** this reverses two earlier rules and section 9 has the argument.
The short form is that with steps available, most captures can be transcribed into the task, and
**writing the steps is the planning that closes the loop**, whereas attaching a raw note defers
the thinking. Attach-by-default made deferring the thinking the path of least resistance.

Note what the reversal is not. The earlier rule was defended because asking "keep the note?" on
every capture is a decision per capture, and the sweep is where people quit. That still holds,
so the fix is not to start asking: it is to **neither attach nor ask.** The default is
unattached and attaching is a deliberate action, so the common path still carries no decision.

For the record, the two superseded rules were: attach automatically for one task and prompt for
which one when there were several (wrong, because it put a decision into the sweep in the case
with the most work already), then attach to the first task created (wrong, because the default
itself was wrong).

## 8. Your questions, answered

### "Why does a capture need an outcome at all?"

It does not, and removing it was the largest simplification in this document.

**`task` and `material` were functionally identical.** Take two processed captures, both
attached to task T: one created T, one was added to T later. Both sit on T, both are read at
the point of performance, both detach the same way, both delete the same way. The only fact
separating them was "did this capture cause T to exist", which is **provenance**, which is the
exact fact `tasks.item_id` was dropped for. I deleted the relation and re-encoded the same fact
as an enum value, which is a rename and not a simplification.

**`dismissed` was not a third state.** Mechanically it sets `processed_at`, attaches nothing
and creates nothing. Compare that to "made a task and kept no note": sets `processed_at`,
attaches nothing. The capture row is identical. Three labels, one state.

The category error underneath: **the outcome described the processing event, not the capture.**
Events are history and history has a home, so it went to `activity_events`, and then turned out
not to be needed there either, which is the next answer.

### "What about stats, now that the outcome is gone?"

Nothing is lost, and `activity_events.outcome` goes too.

`activity_events` already carries `count` (how many tasks the request created) and a nullable
`task_id`. Those two columns describe every processing action without an enum:

| Activity row | What happened |
| --- | --- |
| `count` is one or more | It made tasks |
| `task_id` is set | It attached to a task |
| `count` is zero and `task_id` is null | It was dismissed |

So "how many did I process today", "how many did I dismiss" and "how many tasks came out of
the inbox" are all still answerable, from columns that already exist, which is exactly what
D80 means by `daily_stats` being a read-through projection. **One column is removed from the
schema and no question becomes unanswerable.** `items_dismissed` is worth adding to
`daily_stats` as a derived count.

I also withdraw a suggestion I made before you answered: that "already done" needed a distinct
activity marker so two-minute jobs stayed countable. It does not. Those are now real tasks
created complete, so they appear in the Done view and count in `tasks_completed` like any other
finished task, which was the whole point of the change. The original bug was that `done_now`
was invisible, and being an ordinary completed task fixes it without a special case.

### "Does processing really create one or more tasks?"

Yes, but it means much less than it did before source was dropped, and the honest statement is
worth having in writing.

**What it used to mean.** D25 said one item could produce several tasks and *each task keeps
`item_id`*. That was a structural claim: the tasks were linked to their origin and to each
other through it.

**What it means now.** `tasks.item_id` is gone and a capture attaches to at most one task, so
processing a capture into three tasks produces three tasks, at most one of which is attached to
the capture. The other two are **indistinguishable from directly created tasks**. Multi-task
processing is now a convenience of the processing screen, not a property of the data model, and
D25 is retired rather than restated.

The only surviving record is in history, where it belongs: `activity_events` writes
`item_processed` with `count`, so "that capture produced three tasks" is answerable from the
log even though nothing in the live data says so.

**Why keep it anyway.** One use case justifies it, and it is narrower than two earlier drafts
of this section claimed. Both of those drafts are worth recording, because each was wrong in a
way that teaches something.

The first said "sometimes a capture holds two things", which is too general to decide anything.
The second said external sources choose their own granularity and cited D23's collectors, which
is **wrong about collectors specifically**: a GitHub issue is one thing, an RSS entry is one
thing, a bot command is one command. Structured sources are atomic by construction.

That correction produces a rule worth having in its own right:

> **A collector emits one capture per thing.** A digest saying "3 PRs need review" is three
> captures, not one. Where an automated source bundles, that is the collector's bug to fix and
> not a shape the flow has to absorb.

What actually justifies multi-task processing is narrower: **a human message that bundles
unrelated asks.** "Can you review the Q4 deck before Thursday, and also send me last month's
numbers?" is one message and two outcomes, and you cannot make the sender split it. In v0.1
these arrive through the share sheet, not through collectors.

The requirement is not "one capture may own many tasks", it is **processing must never force
you to drop part of a capture**, because the dropped part is an open loop and that is the
Zeigarnik row. The affordance satisfies that and needs no relation to do it.

**Why subtasks cannot do this job.** The obvious objection is that two things in one capture
are one task with two steps. For a capture with a containing outcome that is exactly right, and
section 9 gives the test: "book the venue, email the caterer, confirm headcount" is one outcome
with three steps, and splitting it into three tasks would scatter one piece of work.

Sam's message has no containing outcome. "Sam is satisfied" is not something you do. Forcing it
into one task means inventing a parent, and the parent is wrong in three ways:

1. **Its next action is not its own.** It borrows a child's, so the required field is answered
   by something that is not the task.
2. **Its completion is a conjunction, not an outcome.** "Done" means "both children done",
   which is bookkeeping rather than a result you can picture.
3. **Partial progress measures nothing.** Subtasks record progress toward one thing. Reviewing
   the deck is not progress toward sending the numbers, so one-of-two is a meaningless reading.

So the two features answer different capture shapes and neither substitutes for the other:

| Capture shape | Answer |
| --- | --- |
| One outcome, several steps | One task with steps (section 9) |
| Several unrelated outcomes | Several tasks. No subtask structure holds them without a fake parent |
| An automated source bundling several things | The collector's bug, by the rule above |

**On only one task getting the capture.** That asymmetry reads like a defect and is not one. If
processing did its job the next actions are concrete, so at most one of the resulting tasks
needs the raw note: "pick up the night guard" does not need the dentist's phone number. A task
needing the note is the exception, which makes one attachment the right capacity rather than a
compromise.

**The residual cost, stated plainly.** It bites when an externally authored capture holds two
things *and* shared context that both tasks need. Then the second task gets that context by
retyping, through the escape hatch in section 4. That cost is paid to keep the knowledge-base
door shut, which is what one-to-one is for.

**What removing it would cost.** Processing into one task marks the capture processed and it
leaves the inbox, so the second thing is only recoverable by capturing it again as a fresh
inbox row to process later. That works, since capture is always one keystroke away, and it is
worse in two ways: you re-enter something already captured, and you context-switch from
deciding back to capturing at the moment the visual cue disappears. Since multi-task processing
is now an affordance rather than a model feature, removing it costs nothing structural, so this
is a product call rather than an architectural one.

### "Is the capture used for a task different from one that serves as material?"

No, and that was the question that dismantled the enum. Both are a capture attached to a task.
The word **material** describes the relation, and there is no stored value distinguishing how
the attachment came about.

### "Does dismiss still exist, and what does it do?"

Yes, as an action name rather than a stored state.

**What it does:** sets `processed_at` and nothing else. No task is created and nothing is
attached. The state it leaves behind, processed and unattached, is the same one you reach by
making a task without keeping the note, or by having a capture's task purged, which is exactly
why it is not stored separately.

**What it is not:** a delete.

| | Dismiss | Delete |
| --- | --- | --- |
| Intent | Not relevant, or not now | Remove this data |
| Where it goes | Processed, visible | Tombstoned, hidden |
| Getting it back | Attach or reopen it, no ceremony | Needs the deletion token (D83) |
| Permanence | Stays until you delete it | Purged after `purge_after_days` |

**Why it has to exist:** without it, the only way to clear a non-actionable capture out of the
inbox is to delete it, which would make a data-removal operation the routine sweep action and
generate a tombstone for every piece of noise you ever received. Dismiss is the **null
action**: you saw it, you chose nothing, and the loop closes honestly. That closing is the
point, because an unclosed loop is what the Zeigarnik row is about.

A dismissed capture is also not stranded. If it later turns out to matter, attaching it is one
action (T5). An earlier draft answered 409 there, protecting an enum that no longer exists.

### "The diagram shows open tasks having their capture used as material. Is that the capture or the task?"

**The capture, never the task.** A task is not material and cannot be attached to anything.
That arrow was badly drawn and is gone; the capture state diagram has no arrow from a task at
all, because a task is not part of a capture's state machine.

### "Material only seems to apply to open tasks. Completed tasks don't lead to that."

That was the diagram's fault, not the model's. **Material applies to a task in any status:
open, done or dropped.** Nothing detaches when a task is completed, and you can attach to a
done task. The third diagram says "in any status" explicitly for this reason.

### "Should the sweep also plan the tasks, so no relation is needed at all?"

The proposal: if processing produced a fully planned task, every piece of context would be
carried across at that moment, the capture would be a pure receipt, and the relation could go.

**Two separable changes are bundled here, and only one of them is safe.** Processing writing the
task's *detail* is the good half, and section 9 adopts it: with steps, most captures can be
transcribed, so material becomes the exception. Processing assigning the task's *day* is the
risky half, and I would not do it.

**Why planning has to stay separate.** Processing is per-capture; planning requires seeing the
whole set. Plan each capture as you process it and you commit your day before you know how much
there is: the first goes to today, the second goes to today, and by the seventh you have
overcommitted, because the candidates were never in front of you together. An unfinishable
today list is the failure design rule 5 exists to prevent, and for this audience it is the one
that ends in "I failed again". Design rule 3 already says planning is a separate, deliberate
step, and this is why.

The important part is that **the benefit does not depend on the risky half.** Self-contained
tasks come from processing writing steps, not from processing assigning days. Keeping Plan
separate costs nothing that the proposal was trying to buy.

### "Does the research back planning in the sweep, or planning before a session?"

The most useful question asked of this document, and the research answers it, but not with
either option. Three findings pull in different directions and they divide by **what kind** of
planning, not by when planning happens in general.

**The cue must be formed in advance, and this part is decisive.** An implementation intention
works by linking a situational cue to a response *before* the opportunity arrives, so that the
cue fires the action. Forming it at the moment you begin is not an implementation intention at
all, it is just starting. Since this carries the largest effect the research quotes, it is the
mechanism to protect: the cue cannot wait for session time.

**Intrusion relief wants planning early.** Masicampo and Baumeister found an unfinished goal
keeps surfacing until a plan exists, so relief arrives when the plan does and the earliest
reasonable point wins. That is the sweep.

**Decomposition wants to happen late.** The procrastivity source already in `research.md` is
about avoidance that looks like productivity, and enumerating eight steps during a sweep is the
textbook case. The "smallest first step" row supports having *a* concrete first step, not all
of them.

So the answer is a split:

| What | When | Why |
| --- | --- | --- |
| Title, description, the **first** concrete step | In the sweep | Intrusion persists until a plan exists |
| The cue | In the sweep, or at Plan, but **always in advance** | Implementation intentions only work before the opportunity |
| The day and the order | At Plan | Needs the whole candidate set in view, see the question above |
| Remaining steps | **As the work happens** | Upfront enumeration is the procrastivity hazard |

**So a session must not open with a planning step.** The proposal that creating a task only
describes it, with "plan it" as the first action of every session, is the one part to reject
outright. It defeats the cue mechanism, which needs the if-then to pre-date the moment of
action, and it puts a planning ritual at the hardest moment: the smallest-first-step finding is
about getting an avoided task *started*, and opening a session with "now decompose this" invites
procrastination exactly where friction is most expensive.

The salvageable half is real and is adopted: **a session opens on the existing next action and
lets you add steps as you discover them.** The difference is between permitting decomposition
during the work and requiring it before the work can start.

### "Should a capture be processable more than once, with a process count?"

No, and avoiding the situation is cheaper than modelling it.

**Processing is one operation, in one transaction.** It may create several tasks within that
operation but it cannot half-finish: abandon it and nothing is created, so no partial state
exists and `processed_at` is set exactly once. If a capture genuinely needs a later second pass,
that is reopen (T6) and process again, which overwrites the one timestamp.

That dissolves the ambiguity raised in review, where two passes separated by a long gap could
not both be represented by one `processed_at`. And the analysis the count was for is already
free: **`activity_events` records every processing event with its own timestamp**, so "how many
times, and when" is answerable from the log. The same pattern removed the outcome enum and the
sweep endpoint.

Worth naming the sharper hazard in partial processing, which is not the timestamp: you return a
week later having forgotten that two tasks were already made, and make them again. Provenance is
the only thing that would prevent it, and provenance was deliberately dropped, so keeping
processing atomic is what keeps that door shut.

### "Where does the text actually live, once context moves to the task?"

This is the tension review did not resolve, and it has to be settled before building.

Moving context into the task's description while keeping the capture so it can carry
`processed_at` means **the same text exists twice**. That is the duplication that ruled out a
task `notes` field earlier, except now it is the normal path rather than a rare escape hatch.

Three coherent end-states:

| | Text lives | Processed view | Undo |
| --- | --- | --- | --- |
| **Keep the capture and its text** | Twice | Useful, the original is readable | Full |
| **Move the text, keep a receipt** | Once | A log with no content | Operation window only |
| **Delete the capture on processing** | Once | Nothing, only the activity log | Tombstone window only |

**Recommended: keep the capture and its text.** For a single-user local tool, data loss is the
worst outcome, and duplication costs only a privacy caveat the user can collapse whenever they
like by deleting the capture. The second option should be rejected outright: moving the text
destroys the original phrasing, discards collector payloads, and makes a mis-processed capture
unrecoverable, which is the wrong trade for an audience that mis-taps.

### "Should an irrelevant capture just be deleted instead of dismissed?"

No, and the instinct is inverted, because of **where the only copy lives**.

- **Irrelevant capture:** nothing was transcribed, so the capture holds the *only* copy of the
  text. Deleting it starts a `purge_after_days` clock after which it is gone for good. This is
  the case that most deserves indefinite recoverability.
- **Processed into a task:** the content is now in the task, so deleting the capture loses
  nothing. This is where deleting is actually safe.

So dismiss stays, and it stays for precisely the case the review wanted to delete. A judgement
that something is noise is the judgement most worth being able to revisit, and Processed exists
for exactly that. Deleting remains available everywhere, and after transcription it is the
natural tidy-up.

### "What is a plan? Does it require subtasks?"

**No, and the confusion is my fault for compressing it into a node label.**

Plan is the stage where you decide *when* you will do a task, not *how*. It writes three things
and nothing else:

| Field | Means |
| --- | --- |
| `planned_for` | The day you chose to do it. A future date is a snooze. Separate from `deadline`, which the outside world sets (D30). |
| `rank` | Where it sits in that day's order. Execution order, not priority (D75, D77). |
| `trigger`, to be renamed cue | The optional "when X, I'll do Y" if-then. This is the d ≈ 0.99 mechanism. |

That is the whole stage. It is deliberately separate from processing because design rule 3 says
so: planning is a separate, deliberate step, and the deadline is never the same thing as the
planned day. Subtasks are not involved and are not required.

### "How is material connected to a session? Can the user just read it while working?"

**Yes, that is exactly it, and there is no more to it than that.** A session is a run at one
task's next action, so the session screen shows that task's material inline. Nothing is
recorded about reading it, material is not owned by a session, and there is no per-session
material.

**On what justifies material, corrected.** Earlier drafts of this document claimed Barkley's
point of performance as the evidence for it. That was an overclaim and it should not stand.
The line reads that help has to arrive at the point of performance "as external cues, rather
than as information stored somewhere", and it is about cues for self-regulation, the prompt to
act now. A reference number is an input to the work, not help regulating yourself, and the
second half of that clause arguably cuts against material rather than for it.

So, plainly: **the research mandates the next action, supports the cue, and says nothing about
reference material.** Material is a practical convenience for things that cannot reasonably be
transcribed into a step, such as a URL, a long reference string or quoted prose. That is a
narrower and more honest case than the one made before, and section 9 draws the consequence:
with steps available, most captures can be transcribed, so material stops being the default
path and becomes the exception.

### "Does many-to-many reopen the knowledge-base problem?"

Yes, which is why it is gone. Section 4 has the argument. I should also own that my third reason
for many-to-many, that it was what closed the states, was wrong: the permutation table has the
same shape either way.

## 9. Subtasks

You said subtasks feel important and that you are open to the research saying otherwise. The
research does not say otherwise, but it does say something specific about **how** they have to
work, and the distinction decides whether they help or hurt.

### What the evidence supports

| Finding | Reads on subtasks |
| --- | --- |
| Monitoring progress (Strong, 138 studies, larger effect when progress is *recorded*) | **For.** Steps give progress something to record between "started" and "finished". A four-hour task with one checkbox records almost nothing. |
| The smallest first step (Moderate, clinical consensus) | **For, narrowly.** It supports having *a* small concrete first step. It says nothing about enumerating all of them. |
| Delay aversion (Moderate) | **For.** Completing a step is feedback during the work, which is the row's whole point. |
| Procrastivity, the Ramsay source already cited in `research.md` | **Against, and specifically.** That source is about avoidance that looks like productivity. Breaking a task into twelve subtasks is the clearest example: it feels like progress and is not. |

So: justified, with a real and cited hazard. The hazard is not subtasks, it is **decomposition
as an upfront ritual**. A checklist you build before starting is procrastivity. A next step you
discover as you go is the evidence working for you.

### The shape to build

**A task has an ordered list of steps, and the next action is the first incomplete step.**

This is your own instinct ("maybe the first step could just be a first subtask") and it is
right, for three reasons:

1. It adds no concept. `next_action` stops being a separate field and becomes a read of the
   first incomplete step, so there is one thing where there would otherwise be two.
2. A task with exactly one step is precisely a task as it exists today, so it is a migration
   rather than a redesign.
3. Completing a step **advances the next action automatically**, which is feedback during work
   and granular progress in one move, serving two research rows at once.

The guardrails that keep it on the right side of the hazard: steps are added as you go rather
than demanded upfront, the form never asks you to enumerate, and nothing in the UI rewards a
longer list.

### Subtasks and multi-task processing are not alternatives

They answer different capture shapes, so deciding one does not decide the other.

**Subtasks divide one outcome into steps. Multi-task processing separates a capture holding
several unrelated outcomes.** Meeting notes reading "for Ama's party: book the venue, email the
caterer, confirm headcount" are the first, because a containing outcome exists. A message
reading "review the deck, and send me last month's numbers" is the second, because none does,
and section 8 sets out why a parent task cannot stand in for it.

The test, and note it turns on whether a real containing outcome exists rather than on the
capture's shape:

> If the things can be done independently and each needs its own next action, they are separate
> tasks. If they are steps toward one outcome you could picture finishing, they are steps of one
> task.

Captures from structured sources almost always have a containing outcome, so they are one task:
a GitHub issue is one task, which you may then divide into steps as you work it. That is why
the collector rule in section 8 and the subtask model here reinforce each other rather than
conflict. Multi-task processing is for the share sheet, not for collectors.

### Settled: subtasks are in v0.1

An earlier draft recommended deferring them to keep this cycle shippable. That was overruled,
and the counter-argument it conceded is the deciding one: this cycle already rewrites the task
table and the spec, so bundling subtasks pays one migration instead of two.

Two consequences follow, and the second is the one to decide before building.

**It strengthens the case for one capture attaching to one task.** The scenario that most
pressed for many-to-many was a non-atomic capture whose context both resulting tasks needed.
With subtasks, that is one task with two steps, and material hangs off the task, so every step
sees it through one attachment. Section 4 works this through scenario by scenario.

**Can a capture attach to a subtask?** My recommendation is **no: material attaches to tasks
only.** Three reasons:

1. A session runs on a task and works its current step, so task-level material is already on
   screen during every step. Step-level scoping buys nothing at the point of performance,
   which is the only reason material exists.
2. It keeps one attachment point instead of two, and the whole arc of this document has been
   removing second mechanisms that do a job something else already does.
3. The case for it, a long task whose eight steps each need their own reference, is better read
   as a warning: eight steps each with distinct reference material is the procrastivity hazard
   showing up as structure.

This also keeps two existing rules consistent: **a task is never material**, and steps belong
to a task rather than attaching to it.

### What steps do to material, and to attach-by-default

Steps change the case for material more than anything else in this document, and the argument
is worth following because it reverses a rule defended two revisions ago.

**Before steps, a task could not hold much.** One `next_action` meant a capture holding three
facts could not be transcribed into the task, so a pointer back to the original was doing real
work. **With steps, most captures can be fully transcribed**, because each fact becomes a
concrete action. The thing that was carrying the context was the relation; now the task carries
it.

And transcription is the better path on the evidence, which is the sharper form of this
argument: **writing the steps is the planning that relieves the Zeigarnik intrusion.** Attaching
a raw note and moving on defers the thinking, so the plan does not exist yet and the loop is not
closed. "I will work it out from the note" is the failure this document flagged at the outset,
when it argued source notes had to stay secondary, and **attach-by-default made that failure the
path of least resistance.**

So the recommendation changes:

> **Processing does not attach the capture by default.** The normal path is to write the steps
> and dismiss the capture. Attaching is an explicit action for the narrow case where something
> genuinely cannot be transcribed: a URL, a long reference string, quoted prose, and files when
> they arrive in v0.2.

Note what this is not. The earlier rule was defended on the grounds that asking "keep the note?"
costs a decision in the sweep, and that still holds. The fix is not to start asking. It is to
**neither attach nor ask**: the default is unattached, and attaching is something you reach for
deliberately. There is still no decision in the common path.

**Why not remove the relation entirely**, which is where this logic points: a paragraph of
rationale is not a step, so with no relation at all a task needs a **description** field to hold
non-actionable context. Then the same text exists in both the capture and the description, and
that becomes the normal path rather than a rare escape hatch, which is a worse deletion story
than a pointer that keeps one copy. Narrow material gets almost all of the benefit (tasks are
self-contained, captures are receipts, the relation stops being load-bearing) without trading
away D61's promise.

## 10. What gets added

**1. The Processed view.** Newest first, showing when each capture was processed and what it is
attached to, reopen available, not promoted. This is what stops processed captures
disappearing.

**2. Material.** One nullable `captures.task_id`, an "add to a task" processing action, attach,
detach and move from both sides, and a material list on the task and in the session.

**3. `tasks.description`.** Nullable text, holding context carried across from the capture at
processing time. This is what makes a task self-contained, and therefore what lets material stop
being the default (section 9).

**4. Notes on a task.** Which is just material created in place: a capture with source `task`,
born processed and attached. No new storage.

**5. `items_dismissed` in `daily_stats`.** A derived count, from activity rows where no task
was created and nothing was attached. One column, no new event type.

**6. A quiet day progress readout, always visible.** The monitoring row is marked Strong and is
unusually specific: *how often* you monitor drives the effect. Stats being a screen you
navigate to means you monitor rarely, so the day's progress belongs in the shell: "3 of 7
done", and perhaps focus time.

This sits against F11, which allows a count on Inbox "and on no other row", to avoid a score.
The resolution is worth writing down: **"3 of 7 today" is monitoring; "5 day streak" is a
score.** The research backs the first strongly and the second weakly, and design rule 7 says
weak evidence is never structural. So: a readout, no streaks, no celebration, quiet type.

**7. The plan form writes the if-then sentence.** Today `trigger` is an optional free-text
field. The finding behind it carries the largest effect the research quotes (roughly double
follow-through, d ≈ 0.99), and the form can do the work:

> When **[ after lunch ]**, I'll **[ call the dentist on 0244... ]**

Keep it optional per D29, but show it by default instead of hiding it behind "more", because a
collapsed field on the best-evidenced mechanism in the product is the wrong default.

## 11. What gets removed

**1. The reference outcome.** Section 3. The honest cost: when you capture a good link that
serves no task, the answer is now "dismiss it, and keep that sort of thing where you already
keep it." That will sting the first few times. It is scope discipline rather than a gap, and a
dismissal is recoverable.

**2. `items.outcome`, the whole enum.** Section 8. The capture's state is `processed_at` and
`task_id`.

**3. `activity_events.outcome`.** Also section 8. `count` and `task_id` already describe every
processing action, so the column answers no question the other two cannot.

**4. Done now as a stored outcome.** It becomes a task created and immediately completed.

One word in your original proposal: you said "a shortcut to make a task and delete it."
**Complete it, do not delete it.** A delete tombstones the row and takes it out of the day's
record, reproducing the disappearing act you objected to. Removing it outright is also the
weaker option: a thing you have already done would need a title and a next action before you
could close it, which is two decisions to record an act that needed none.

**5. The Archive view as currently defined.** It splits into Older and Processed.

**6. `tasks.item_id`, the source pointer.** Replaced by the one relation.

**7. `next_action` defaulting to the title on direct create (D28).** It lets a task exist with
no actual first step, hollowing out the best-evidenced feature in the product. Design rule 1's
no-decisions requirement covers capture, not task creation.

**8. `POST /v1/review`.** It records an activity event, `review` has no `daily_stats` column
(D80), and v0.1 has no review flow (a stated non-goal). An endpoint with no observable effect
should arrive with the flow it serves.

**9. `POST /v1/sweep`, replaced by derivation.** The server already knows: a day with at least
one `item_processed` event is a day you processed your inbox. Deriving it removes an endpoint,
removes a thing to forget, and makes the record impossible to game. A day when the inbox was
already empty shows as not processed, which I think is correct: there was nothing to process.

## 12. Walkthroughs

**A. The morning sweep.** Seven captures. "Dentist said 6 months, night guard ready, 0244..."
makes two tasks, "Book the follow-up" with the step "call the dentist on 0244 123456" and "Pick
up the night guard". The number is now in the step, so nothing is attached and the capture
becomes a receipt in Processed. A newsletter link is dismissed and sits there too. "Tax
reference GB4471" is added to the existing "File the tax return" task, which is the deliberate
attach. "Reply to Ama" is replied to on the spot and becomes a task created complete, counting
in `tasks_completed`. Nothing has been planned yet: that is the next stage, where the three
remaining tasks are chosen for today as a set rather than one at a time.

**B. A resource arrives for a task in flight.** Mid-session on "File the tax return" you find
the portal URL and write it on the task. It becomes a capture, born attached, on screen for the
rest of the session. No inbox round trip.

**C. The same resource arrives on your phone.** You capture it. Next morning it is in the Inbox
and you attach it to the task, which is T2: one action, processed by doing it.

**D. The note is on the wrong task.** You attached the portal URL to "Claim the rebate" by
mistake. Move it (T4), one action.

**E. You change your mind about a dismissal.** A link you dismissed last week turns out to be
what you need for "File the tax return". Attach it (T5). No reopen, no ceremony: the previous
draft would have answered 409 here, which was protecting an enum rather than you.

**F. Two weeks away.** Two hundred captures. The Inbox holds the last fourteen days and the
badge counts only those; the rest sit in Older, uncounted, because a badge reading 200 is what
makes people abandon the system. Nothing is overdue and nothing reset.

**G. A mis-tap.** You process a capture into a task and immediately realise it should have gone
on an existing one. The toast offers undo, which reverses the whole operation including the
task. An hour later the toast is gone, so you find it in Processed, newest first, and either
move it or reopen it (T6).

**H. A task is deleted and its material survives.** You delete "Claim the rebate". Its material
is not deleted with it: once the task is purged, the capture reads as unattached in Processed,
where you can attach it elsewhere or delete it.

**I. A session with an interruption.** A colleague interrupts; you log it with a note, which
becomes an unprocessed capture in the Inbox, and resume. You end without completing, so the
task stays open. The day's readout moves on focus time, not completion, which is the
delay-aversion row: feedback during the work.

**J. The close.** Three of four done. You carry one to Thursday, the rest return to the backlog
with their day, order and cue cleared. The snapshot is recorded. Nothing is marked late.

## 13. Rules and edge cases

| Case | Proposed rule |
| --- | --- |
| **Undo versus reopen** | Two operations. **Undo** is offered in the moment, requires the operation token the process response returned (the D83 pattern), and reverses everything including the tasks created. **Reopen** (T6) is available any time from Processed, clears `processed_at` and detaches, and leaves any created tasks alone. |
| **Reopening a capture whose task is alive** | Allowed. The previous draft promised a warning naming the tasks it made; without the enum there is nothing to drive one, and the warning was already weak, since the enum said *a* task was made but never which. The warning is dropped rather than faked. |
| **Deleting a capture that is a task's material** | The task is unaffected and shows one less material while the capture is deleted. Restore brings it back. This is why material is a link and never a copy. |
| **Deleting a task that has material** | The material survives as captures. **No cascade.** Deleting a task often means "I am not doing this", and the information may still matter. A delete should remove the one thing you aimed it at, never your text as a side effect. |
| **Purging** | Purging a task nulls `captures.task_id`, which is D63's existing rule for `tasks.item_id` pointed the other way. Purging a capture simply removes it. |
| **Attaching an unprocessed capture** | Processes it in one action (T2). |
| **Attaching a processed, unattached capture** | Allowed (T5). Changing your mind is not an error. |
| **Attaching a capture that is already attached** | Not an error: it is a move (T4), replacing the old task. |
| **Processing an already-processed capture** | Rejected, 409. Reopen first. The only rejection in the model. |
| **Unattached in Processed** | A valid, visible state covering a dismissal, a task made without the note, and a task since purged. Never cleaned up automatically, and never distinguished, because the actions available are the same in all three cases. |
| **Material on a done or dropped task** | Allowed, nothing detaches on completion. Material stays with a task through its whole life, in any status. |
| **A task is never material** | Only captures attach. Tasks do not attach to tasks, and that stays true when subtasks arrive, since steps belong to a task rather than attaching to it. |
| **Payloads on material** | Expire on schedule (D85). The text persists, the raw collector JSON does not. The privacy promise is about other people's data, and attaching does not change that. |
| **Processed captures and purge** | They are **not** auto-purged. Purging them would need a setting and a background promise, to save a few thousand rows of short text a year for one user. They stay until deleted. |
| **A capture whose text is only a URL** | Already handled by D73's `links` parsing. Unchanged. |
| **A collector capture arriving mid-session** | Lands in the Inbox silently. Nothing interrupts a session except you. |
| **A task note appearing in Processed** | It does. I considered special-casing source `task` out of the view and decided against it: fewer rules beats a tidier list, and Processed is a search target rather than a reading list. |
| **The Inbox badge** | Counts the Inbox only, never Older. With #61's decision it reads `50+` until paged through, which stays true. |
| **An empty-inbox day** | Shows as not processed, because nothing was processed. Section 11, item 9. |

## 14. What it costs, and in what order

Smaller than it looks, because v0.1 is unreleased, there are no deployed clients (D72 says so
explicitly) and the database is one local SQLite file. Each revision has also made it cheaper:
the migration is now one column added and three dropped.

**Docs.** New rows in the Changes sections, never edits to existing rows:

- `decisions.md`: replacing D24 (outcomes, which stop existing), D25 (retired, not restated:
  processing may still make several tasks but nothing links them, see section 8), D27 (direct
  tasks, restated as a task with no material), D26 and D65
  (archive), D28 (the next-action default), D62 and D80 (sweep derived, review removed,
  `items_dismissed` added), D63 (the purge rule), D68 (undo versus reopen), D76 (the two list
  orders), D82 (dropping `activity_events.outcome`), plus new rows for material and for capture
  persistence.
- `frontend-decisions.md`: replacing F11 (the view list and the progress readout) and adding one
  for the if-then form.
- `spec/v0.1.md`: sections 1, 2, 4 (the items table, its rename, `captures.task_id`, dropping
  `tasks.item_id` and both `outcome` columns), 5 (the state machine, which section 5 here can be
  lifted into), 6 (routes).
- `spec/web.md` and the Status section.

**Code.** The item state machine in `packages/core`, which gets considerably smaller; in
`packages/db` the rename, `captures.task_id`, dropping `tasks.item_id`, `items.outcome` and
`activity_events.outcome`, and the steps table, in one migration; routes, schemas and a
regenerated `openapi.json` in `packages/api`; the Inbox screen and its Archive view in
`apps/web`.

**Data.** `tasks.item_id` migrates into `captures.task_id`; the two outcome columns are dropped
without replacement; each task's `next_action` becomes its first step. One user's local file.

**Subtasks** add a steps table (task, text, order, done), make `next_action` a read of the
first incomplete step rather than a column, and touch the task detail screen and the session
screen. They share the task-table migration with everything above, which is why bundling them
into this cycle is cheaper than following it.

**`tasks.description`**, nullable text, is the other new column. It is what lets processing
carry non-actionable context across instead of leaving the capture attached to hold it, and it
is the reason material can stop being the default.

**Order.** Before #69 (Deleted) and #70 (capture offering an item or a task), since both touch
processing and the capture views, and before the release (#33). The current Inbox slice (#66) is
the only work partly redone, and it is recent and small.

1. The decision rows and the spec, in one PR. Nothing builds until the names and section 5 are
   settled.
2. Core and db: the rename, the relation, the dropped columns, the steps table, one migration.
3. API: the four processing actions, the Processed view, attach, detach and move, steps, the
   sweep and review removals.
4. Web: the four views, material on a task and in a session, steps on the task and in the
   session, the if-then form, the progress readout.
5. Then #70 and #69 on the new foundation.

Steps ride along with the task-table work in stages 2 to 4 rather than forming a stage of their
own, because `next_action` becoming the first step is the same migration as the rest.

## 15. What I need from you

Four calls, in the order they block work:

1. **"Capture" as the replacement for "item".** It touches every table, route and screen, so it
   is the one rename that is expensive to change your mind about later.
2. **Processing writes steps and does not attach the capture.** The most visible behaviour in
   the sweep, and a reversal of two earlier rules in this document. The cost is that the sweep
   asks more of you per capture; the benefit is that writing the steps is the planning that
   closes the loop, rather than deferring it behind a note. Section 9 has the argument.
   Related, and worth deciding in the same breath: **whether processing keeps the ability to
   make several tasks at once.** Section 8 argues it should, on the grounds that external
   sources choose their own granularity and Oriel cannot. Since it is now an affordance rather
   than a model feature, dropping it costs nothing structural and the workaround is recapturing
   the second thing.
3. **The two removals you did not ask for:** the `next_action` default (D28), and the sweep and
   review endpoints. Each is defensible to keep. I think each is dead weight.

And the one the comparison in section 4 exists to settle:

4. **One capture to one task, or to many.** Everything turns on two scenarios, S5 and S9.
   Options 2, 3 and 4 are identical in the other seven, option 3 is incoherent without
   restoring provenance, and subtasks landing in v0.1 collapses S5 into "one task with steps"
   most of the time. That leaves S9, the reusable fact, as many-to-many's only real advantage,
   and S9 is the thing being refused on purpose. **I recommend one to one**, with the retyping
   cost and the deletion-promise cost both stated in section 4 rather than hidden.

Two that do not block anything:

- **Material on a subtask.** Section 9 recommends tasks only, since a session already shows
  task-level material while working any step. Worth confirming while steps are being built.
- **Deletions in the activity log.** You listed "what was deleted" among the things worth
  knowing, and it is worth saying that `activity_events` has no delete event type today, so
  deletions are only visible from tombstones until they purge. Adding `item_deleted` and
  `task_deleted` would close that, and it is consistent with D62's reasoning that the log
  outlives the content. I have not put it in the proposal, because it is an addition you did
  not ask for rather than a correction to the flow. Say if you want it and it is two event
  types and a migration.

Files and link previews stay in v0.2 (#36).
