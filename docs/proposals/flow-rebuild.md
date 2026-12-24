# Rebuilding the capture-to-done flow

A proposal, not a decision. Nothing here is settled until it has a row in `decisions.md` or
`frontend-decisions.md`. Written 2026-12-22, revised six times under review, for the cycle after
the current web slices.

## The recommendation, in short

Everything after this section is the argument. This is the answer.

**Things arrive. You turn each one into work or decide it does not matter. Separately, you
choose what you are doing today. Then you work on one thing at a time. At the end of the day you
tidy up what did not get done.**

### The two things that exist

**A capture** is a piece of text that arrived, from you, an interruption or an automation. One
fact is stored about it: whether you have dealt with it. No categories, no types, no outcome
labels, and it points at nothing.

**A task** is a title, an optional description, an ordered list of steps, an optional cue, and
once planned, a day and a position in that day. **The next action is the first unfinished step**
rather than a field of its own.

**No data flows between them after processing.** Processing copies text out of a capture and into a
task, and nothing is shared or linked afterwards: the task holds everything it needs and the
capture holds its original. **Neither table references the other in any direction**, so nothing
links a task to the capture it came from or to any capture whose text was added to it. What
produced what is recorded in the activity log, for analysis, and undoing a processing is offered in
the moment from the operation's own response (section 8).

### The sweep: two choices per capture

| You choose | What happens |
| --- | --- |
| **Make a task** | You write the title, the first step and any context worth keeping. The capture keeps its text and is marked as dealt with |
| **Dismiss** | You looked and it does not matter. It stays in Processed in case you were wrong |

Making a task carries an **already done** option: tick it and the task is created finished, so a
two-minute job counts in the day instead of vanishing. It is a variant of making a task rather
than an action beside it, because it *is* making a task, and because it should work when creating
a task directly too, with no capture involved.

Plus one convenience that is not a third kind of thing: **add to a task** opens the chosen task with
the capture's **full text already placed** in the description, for you to keep, trim or turn into a
step. It moves text under your direction and never appends silently, and the default is the whole
thing, so losing a detail takes a deliberate deletion rather than a lapse while summarising.

The central rule: **context is carried into the task by writing it**, and writing it is the
planning that stops the thought nagging. There is no way to pin a note and defer the thinking.

### Four lists

| List | Holds | Order |
| --- | --- | --- |
| **Inbox** | Not dealt with, inside the window. Where processing normally happens | Oldest first |
| **Older** | Not dealt with, past the window. Same actions, uncounted, so a gap is not a wall | Oldest first |
| **Processed** | Dealt with | Newest first, it is an undo stack |
| **Deleted** | Removed | |

### The sweep and planning are different jobs

The two stages people most often collapse into one, so this is the fastest way to hold them
apart. **The sweep empties the inbox. Planning fills the day.**

| | Sweep (process) | Planning |
| --- | --- | --- |
| **Reads** | Captures, one at a time | All open tasks, together |
| **Asks** | "Is there work here, and what is it?" | "What am I doing today, in what order?" |
| **Writes** | Tasks: title, description, first step, and the deadline if the capture names one | `planned_for`, `rank`, the cue |
| **Produces** | Tasks sitting in the backlog, undated | Today's list |
| **Scope** | One item at a time | The whole set at once |

The scope row is why they cannot merge: a capture can be judged in isolation, a day cannot be
committed in isolation. Section 8 has the full reasoning, including why planning is a day-level
act even though it writes task-level fields.

### When each kind of planning happens

| | When | Why |
| --- | --- | --- |
| Title, description, first step | In the sweep | An unfinished thought nags until a plan exists |
| The cue | At planning, which is still in advance | It only works if set before the moment arrives, and the close clears it along with the day |
| Which day, what order | At planning | You need everything in view or you overcommit |
| The remaining steps | While you work | Listing every step upfront is procrastination in costume |

A session opens straight on the next step. It never opens by asking you to plan.

### New, gone, and kept

**New:** `tasks.description` and steps; the Processed list; a quiet day-progress readout in the
shell; a planning form that writes the if-then sentence; and a rule that a collector emits one
capture per thing.

**Gone:** references; material, so no capture is ever attached to a task to be read from; "done
now" as a special case, since it is now just a finished task; the Archive, split into Older and
Processed; every outcome label on a capture, including in the activity log; `POST /v1/sweep` and
`POST /v1/review`; and `next_action` defaulting to the title.

**Kept despite pressure to cut:** making several tasks from one capture, because a forwarded
message bundling unrelated asks is real; dismiss, because an irrelevant capture holds the only
copy of its text; planning as its own stage, because planning one capture at a time overcommits
the day; and the capture keeping its text after processing, because duplication is an annoyance
while losing the original is unrecoverable.

## Revision history

The model moved six times, and every move removed something without adding anything to compensate,
which is the sign it was carrying ideas it had not earned. The fifth briefly put one column back
and the sixth took it out again; that round trip is recorded rather than tidied away, because the
arguments made during it settled several other things. The reasoning is kept because each wrong
turn produced something useful.

| | What it had | Why it went |
| --- | --- | --- |
| 1 | Two relations: a task's *source* capture (`tasks.item_id`) and a capture attached as *material* | The states were not a closed set of permutations, and source was a second mechanism doing attachment's job. **Source dropped** |
| 2 | Material, many-to-many | The claim that many-to-many closed the states was wrong, closure came from dropping source. And many-to-many invites reuse, which is how a knowledge base starts. **Reduced to one task** |
| 3 | A three-value outcome enum (`task`, `material`, `dismissed`) | `task` and `material` were functionally identical, separated only by provenance, the fact source was dropped for. `dismissed` was the same stored state as a task made without keeping the note. **Enum dropped, from the capture and from `activity_events`** |
| 4 | Material, narrowly, for what could not be transcribed | Adopting `tasks.description` destroyed the justification: the three cases cited (a link, a long reference, quoted prose) are all copy-paste into a description, and the two scenarios called fatal to having no relation are both just editing one. **Material dropped entirely** |
| 5 | No link at all between the two tables | With material gone, nothing answered "where did this task come from" for checking a transcription or undoing a mis-processing, and revision 1 had dropped the source pointer *because material covered it*. **`tasks.capture_id` restored, recording origin only**, under four constraints |
| 6 | `tasks.capture_id`, recording origin only | Each justification fell: analysis already had the activity log, in-the-moment undo works from the operation response without a stored column, and verification could not justify pointing at the originating capture while refusing the same for captures added later, since the need is identical. **Dropped again; the two tables reference each other in no direction** |

Revision 4 is worth dwelling on, because the error was mine and it is instructive. Material was
kept on the argument that without it a task needs a description field and the text would then
duplicate. Then the description field was adopted and the duplication accepted, which left the
justification standing on nothing. **A reason for keeping something has to be rechecked when the
thing it depended on changes.**

That rule then cut the other way, which is revision 5. Revision 1 dropped the source pointer
*because material covered the same ground*, so once material went, nothing answered "where did this
task come from". A pointer came back as `tasks.capture_id`, recording origin only.

**Revisions 5 and 6 cancel out, and that is worth being honest about rather than quietly tidying
away.** The pointer survived two rounds of review and then failed a third, when each of its
justifications was checked separately: analysis already had the activity log, undo turned out to
need nothing stored, and verification could not justify serving the originating capture while
refusing the same service to captures added later. The round trip was not wasted, because the
arguments made along the way are what settled four other things: that deleting a task must never
restore contributing captures, that "no longer relevant" is `drop` rather than delete, that text
editing is the only genuinely irreversible operation, and that "add to a task" should paste the
full text by default.

## 1. How to read this

Sections 2 to 4 are the argument and the model, 5 is the capture's state, 6 is names, 7 is the
flow, 8 answers questions directly, 9 is subtasks, 10 and 11 are additions and removals. Section
12 walks scenarios, 13 is the rules and edge cases, 14 is the cost and order, 15 is what remains
to decide.

If you read only the summary above, you have the whole recommendation.

## 2. The test

Every part of the flow has to answer three questions. The first two produced the diagnosis; the
third removed most of what the early drafts added.

1. **Which research finding does this serve?** `docs/research.md` lists ten findings and seven
   design rules. A feature serving none of them was inherited from somewhere else, and inherited
   features are the ones that feel wrong without anyone being able to say why.
2. **Would we build it this way if we started from the finding?**
3. **Does this piece of state change anything the user would do?** If two states lead to the same
   available actions, they are one state wearing two labels.

What the first two found, stated precisely, because an earlier draft of this line overstated it and
review was right to catch that. **Process does have a research row: `docs/research.md` applies the
Zeigarnik finding (Strong) as "processing turns captures into next actions".** So question 1 passes.

It is **question 2 that Process fails, and alone among the five stages.** Starting from that
finding, what you build is a step that produces a plan. What is actually built is a four-way
classification inherited from GTD, in which two of the four outcomes produce no plan at all.
Capture,
Plan, Execute and Close were each derived from their row; Process was derived from a methodology and
had the row attached afterwards.

The distinction matters, because the fix follows from it: the stage stays, its implementation
changes.

## 3. Diagnosis: three symptoms, one cause

**Symptom one: references feel wrong.** The four processing outcomes (task, reference, discard,
done now) are GTD's processing tree with "delegate" removed. GTD is a filing methodology whose
reference file presumes an organising and retrieval discipline. Oriel has no search (#60 is
unbuilt), no tags, no projects and no folders, by decision (D33), so a reference here is text in
a list with no retrieval path except scrolling.

The decisive problem is different though. Processing exists because of the Zeigarnik finding,
and the research is explicit that writing it down is not enough: the *plan* is what brings the
relief. "Mark as reference" produces no plan. Discard produces no plan either, but discard is
honest, it says this does not matter and the loop closes. Reference says "this matters, later,
somehow", which is the open loop the finding describes. It preserves the intrusive thought while
feeling like it resolved it.

**Symptom two: done now vanishes.** `daily_stats` has `items_captured` and `items_processed` and
no per-outcome breakdown, so a `done_now` is recorded in `activity_events` and surfaced nowhere.
Five two-minute jobs cleared during a sweep leave no visible trace, contradicting one of the rows
the research marks Strong (monitoring across 138 studies, with the effect *larger* when progress
is recorded) and design rule 4.

**Symptom three: "Archive" is inaccurate.** It holds references plus unprocessed items older than
`archive_after_days`, so it means "the filing cabinet, plus the pile you ignored for two weeks":
the two categories you would least want to open, and nothing you actually finished. Meanwhile
items that *were* processed appear in no view at all.

**The cause.** Processing is a **classification** step: it labels an item and leaves it sitting
there. A classifier needs a bucket for everything, so it grows one for non-actionable things
(reference). It records a label rather than an act, so finishing something produces a label and
not a record (done now). And it leaves labelled things lying around, so the place they go needs a
name covering both the labelled and the ignored (archive).

The fix is to make processing a **conversion**: a capture goes in, work comes out, and what the
capture held is now in the task.

## 4. The model

Four nouns.

| Noun | What it is | Lifetime |
| --- | --- | --- |
| **capture** | A piece of text that arrived from somewhere. Typed, shared, pushed by a collector, or written during an interruption | Until you delete it |
| **task** | Something to do: a title, an optional description, ordered steps, an optional cue | Until done, dropped or deleted |
| **session** | A bounded run at one task's next action, with its events | Minutes |
| **day** | The workspace day: what is planned, what happened, and the close. **A date, not a row**: nothing owns tasks, they point at it through `planned_for` [D31] | A day |

And **no relation between captures and tasks.** No foreign key in either direction, no join table,
nothing to cascade, nothing to keep consistent.

A pointer recording a task's origin was proposed and argued at length in review before being
dropped: analysis never needed it, in-the-moment undo works from the operation's response without
it, and verification could not justify pointing at the originating capture while refusing the same
for captures added later. Section 8 has the full argument.

### How context gets from a capture to a task

By being written into it. Processing reads the capture and fills in the task:

| The capture holds | Goes into |
| --- | --- |
| What needs doing | The title and the first step |
| Why, or any constraint | The description |
| A link, a reference number, a quoted paragraph | The description, by copy-paste |
| A date someone else set | `deadline` |
| Nothing worth keeping | Nowhere. Dismiss it |

The cue is not on that list on purpose: it is written at **planning**, not here, because it is
part of committing to a day and the close clears it alongside one. Section 8 has the reasoning.

**`tasks.description` is what makes this work.** A paragraph of rationale is not a step, so
without a description there is nowhere for non-actionable context to live, and that absence is
what made earlier drafts reach for a pointer back to the capture. With it, the task is
self-contained.

### Why no pointer, when four drafts had one

Three reasons, in increasing order of strength.

**It has no job left.** Every case a pointer was kept for (a link, a long reference string,
quoted prose) is copy-paste into a description. So is a reference that arrives later for an
existing task, and so is a note written mid-session, which were the two scenarios said to make
"no relation" impossible.

**Transcription is the better path on the evidence.** Writing the steps and the description *is*
the planning that relieves the Zeigarnik intrusion. Attaching a raw note and moving on defers the
thinking, so the plan does not exist yet and the loop is not closed. "I will work it out from the
note" is the failure this document flagged in its first draft, and keeping a pointer made that
failure the path of least resistance.

**It closes the knowledge-base door structurally.** A capture that cannot be attached to anything
cannot become a shared resource, however long the product lives and whatever the docs say. This
was the concern raised repeatedly in review, and a schema that cannot express a library is a
stronger answer than a convention against building one.

**The honest cost.** The capture keeps its text after processing, so the same words exist in both
the capture and the task's description. Three end-states were considered:

| | Text lives | Processed view | Undo |
| --- | --- | --- | --- |
| **Keep the capture and its text** | Twice | Useful, the original is readable | Full |
| **Move the text out, keep a contentless stub** | Once | A log with no content | Operation window only |
| **Delete the capture on processing** | Once | Nothing, only the activity log | Tombstone window only |

**The first is recommended.** For a single-user local tool, data loss is the worst outcome, and
duplication costs only a privacy caveat the user can clear whenever by deleting the capture. The
second is rejected outright: moving the text destroys the original phrasing, discards collector
payloads, and makes a mis-processed capture unrecoverable, which is the wrong trade for an
audience that mis-taps.

The second cost: if you transcribe badly, the original is in Processed rather than on the task,
so you have to go and look. That friction is the incentive to transcribe properly.

### Provenance, for analysis only

`activity_events` carries `item_id`, `task_id` and `session_id` as plain nullable ids with no
foreign keys (`docs/spec/v0.1.md:148`), so recording what produced what costs no schema change. Two
corrections to an earlier draft of this paragraph, which had the direction of the work backwards:

1. **`task_created` already sets `item_id`** (`packages/db/src/repository.ts:485`). The draft
   offered this as "a one-row amendment to D82". There is nothing to amend; it is current behaviour,
   and D82 does not govern the id columns at all, only `source`, `outcome`, the measurements and
   `count`.
2. **`item_processed` does *not* set `task_id`, and now must.** The insert sets `item_id`, `source`,
   `outcome`, `age_ms` and `count` only (`repository.ts:437-445`). Several things in this document
   read that column: "add to a task" is recorded nowhere else, and `items_dismissed` is defined as
   activity rows that created no task **and touched none**, which cannot be derived without it. This
   is the D82 amendment the model actually needs.

That is history, not function. It answers "what came from what" for analysis, it adds no live
relation, nothing cascades, and it is erasable with the rest of your history (D81). Nothing in
the product reads it.

## 5. Capture state

One field. `processed_at` is null or a time.

| `processed_at` | Where it appears | Means |
| --- | --- | --- |
| null | **Inbox** if created inside `archive_after_days`, **Older** if not | Not dealt with |
| set | **Processed** | Dealt with |

Two states. `deleted_at` and `deletion_token` are orthogonal and behave as they already do
(D58, D83), which is why Deleted is a view rather than a state here.

### The whole lifecycle, in one place

Set out plainly, because review reasonably read the sections above as implying that a processed
capture is waiting to be cleared.

| | What it is | Where it shows | Reversible by |
| --- | --- | --- | --- |
| **Unprocessed** | Arrived, not yet dealt with | Inbox, or Older past the window | Nothing to reverse |
| **Processed** | Dealt with: it made a task, or it was dismissed | Processed, indefinitely | Reopen |
| **Deleted** | Being removed | Trash | Restore |
| **Gone** | Permanently deleted | Nowhere | Nothing |

Four operations move a capture between them:

- **Process** or **dismiss** sets `processed_at`.
- **Reopen** clears it and returns the capture to the Inbox.
- **Delete** sends it to the trash, **from either side**, processed or not.
- **Delete permanently**, or emptying the trash, destroys it.

**`deleted` is orthogonal to processed, and that is what makes the model whole.** A capture can be
deleted from the Inbox or from Processed, so every capture has a route out that passes through a
reversible state, including the one that was never dealt with.

**Processed is not a waiting room.** Most captures will sit there permanently and that is the
expected outcome, not a backlog. It is where dealt-with things live, in the way a receipt drawer is
not a bin. Clearing it is optional housekeeping.

Two tempting simplifications are both wrong, and worth recording so they are not re-proposed:

**Processed is not the trash.** Collapsing them would leave an unprocessed capture with nowhere to
go when deleted, and that is precisely the capture that most deserves a reversible step, since
nothing has been transcribed and it holds the only copy of its text.

**Dismissing is not deleting.** Dismissing is a judgement about relevance and is counted as one;
deleting is about data. Merging them would mean removing something sensitive records "I judged this
irrelevant", which is false, and would make a routine tidy-up indistinguishable from a decision
about your work.

### What a processed capture actually is

Worth stating plainly, because earlier drafts called it a "receipt" and that word was both vague
and used elsewhere in this document for the opposite thing (the rejected option where the text is
moved out and a contentless stub remains).

**A processed capture is the original, unchanged.** It keeps its full text, `processed_at` is set,
and it appears in Processed. Nothing is taken out of it and nothing links it to any task.

It is kept for two reasons and no others:

1. **Undo.** You mis-processed, so reopening puts the original back in the Inbox.
2. **Verification.** You suspect you transcribed badly or dropped a detail, so you read the
   original and check.

**The program never reads it.** It is listed, and it can be reopened, and that is the whole of its
remaining function. A processed capture is inert: it exists for you, not for the system, which is
why nothing is lost by deleting it once you are confident the task says what it needs to.

### Transitions

| From | Action | To | Rule |
| --- | --- | --- | --- |
| unprocessed | process | processed | Sets `processed_at`. May create one or more tasks, may copy text into an existing task, may do neither. The sweep actions are all this with different arguments |
| processed | reopen | unprocessed | Back to the Inbox. The way to change your mind |
| processed | process again | **rejected, 409** | Reopen first. The only rejection, and it falls out of the spec's existing rule that an unlisted transition is a 409 |

Earlier drafts had six to ten transitions and up to three rejections. Every one of the removed
rejections existed to protect an enum or a relation rather than the user.

### The four views

- **Inbox:** unprocessed, inside the window. Where processing normally happens, though Older
  offers the same actions. Oldest first (D76).
- **Older:** unprocessed, past the window. Same actions, out of the way. Keeps re-entry cheap
  after a gap, which is design rule 6.
- **Processed:** dealt with. Newest first.
- **Deleted:** tombstones. #69 builds it; see section 8 on what #58 leaves unresolved.

**Inbox is oldest first because it is a queue you drain. Processed is newest first because it is
an undo stack.** Worth a decision row, so it does not read as an inconsistency.

Processed exists for **undo and trust**, not browsing: you process fast and need to find the one
you mis-tapped after the toast has gone. No badge, no promotion in the sidebar, no count.

## 6. Names

| Now | Proposed | Why | Confidence |
| --- | --- | --- | --- |
| item | **capture** | "Item" is a noun with no content. "Capture" says what it is, and the verb and noun agree, which matters when capture is the headline act. Runner-up "note" was rejected for colliding with notes-on-a-task | High |
| inbox | **inbox** | Universally understood, and literally a queue of incoming things | High |
| archive | **Older** and **Processed** | One misnamed view splits into two correctly named ones. "Older" is deliberately boring: it should not attract you. "Stale" would pass judgement on you for not getting to it, which is the kind of thing design rule 5's reasoning argues against even though the rule itself is about overdue counts and streaks | High |
| reference | *removed* | Section 11 | High |
| material | *removed* | Revision 4. There is no word for it because there is no such thing | High |
| discarded | **"Not relevant" in the UI, `dismiss` in the API** | The one place the two layers differ on purpose. "Not relevant" states the judgement in the user's own words, while `dismiss` is the verb the route and the activity log want. Explicitly **not** "ignore", for the reason in section 8 | High |
| done now | **already done** | An option on the task form, not an action of its own. Section 7 | Medium |
| sweep | **process** | "Sweep" is a colloquialism that looks familiar. The verb is process, so the ritual is processing | Medium |
| trigger | **when** in the UI, **cue** in the docs | "Cue" is the research's own word. "Trigger" carries other connotations for this audience | Medium |
| next action | **next action** | Concrete and matched to design rule 2. Keep the term, but section 9 makes it a read of the first unfinished step rather than a column | High |
| triage | **rename to Close** | **Not** a placeholder, and an earlier draft of this row was wrong to call it one. `web.md:85` states its behaviour in full: the day summary, carrying unfinished tasks, returning the rest, close, sweep and review. **Triage is the close screen**, and the word describes none of that. See the note below, because this document also removes two of its five actions | Medium |
| backlog | **backlog** | Standard, and the task equivalent of Older | High |
| attachments (v0.2, #36) | **files** | Plain. Nothing to overlap with now that material is gone | Medium |

**The Triage screen needs respecifying, not just renaming.** `web.md:85` gives it five actions: the
day summary, carrying unfinished tasks, returning the rest, close, **sweep** and **review**. This
document removes the last two (section 11), so two of its controls disappear and the screen is left
with the close itself, which is what it was always for. That also corrects section 7's claim that
Close is "unchanged": the stage is unchanged, but **the screen that performs it loses two
controls.** Renaming it Close and dropping those controls is the minimum; whether the day summary
lives there or on Tasks is a frontend decision that belongs in an F row.

## 7. The flow

Three diagrams, each showing one thing. An earlier draft had a single graph mixing stages,
states and relations, which is why it did not read.

### The daily loop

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

```mermaid
stateDiagram-v2
  [*] --> Unprocessed: captured
  Unprocessed --> Processed: process
  Processed --> Unprocessed: reopen
  note right of Processed
    One state, however you
    got here: a task was made,
    text was copied into an
    existing task, or it was
    dismissed. The actions
    available are the same.
  end note
```

### What a task is made of

```mermaid
flowchart TB
  subgraph TASK[A task, in any status: open, done or dropped]
    TITLE[title]
    DESC[description: context written<br/>in at processing, optional]
    STEPS[steps, ordered. The next action<br/>is the first unfinished one]
    CUE[cue: when and where, optional]
    PLAN[planned_for + rank, set by Plan]
  end
  SESS[A session opens on the next action<br/>and lets you add steps as you go] --- TASK
```

Nothing in that diagram points at a capture, which is the whole change in revision 4.

### The stages

**Capture.** Unchanged, and it must stay unchanged: seconds, no decisions, design rule 1.

**Process.** Two actions and one convenience.

| Action | Creates | Touches a task? |
| --- | --- | --- |
| Make a task | One or more tasks, each with a title, a first step and optionally a description and a deadline. The cue, the day and the order all belong to Plan, not here. An **already done** option creates the task with `status = done` and `completed_at` set | Creates them |
| Dismiss | Nothing | No |
| *Add to a task* | Nothing | Opens that task with the capture's full text already placed, for you to keep or trim |

**Why "already done" is an option on the form and not an action beside it.** An earlier draft
listed it as a third sweep action, which was wrong three ways. It *is* making a task, differing
only in `status` and `completed_at`, so presenting it as a peer reintroduces at the UI layer the
distinction this document deleted from the model. As a one-tap action nothing forces you to
describe the work, so Done fills with raw capture text and `tasks_completed` becomes a pile of
unreadable strings. And it is a property of **task creation**, not of processing, so it has to
work when creating a task directly, with no capture involved, which an action in the sweep cannot
do.

It costs almost no friction, which was the worry. A task created already done needs **a title and
nothing else**: there is no next action because there is nothing next, so steps and cue are moot.
That falls out of the steps model for free, since the next action is the first unfinished step and
a task with none correctly has no next action.

"Add to a task" is a text operation, not a link. It is also **not a silent append**: it opens the
task with the capture's text already in the description and lets you decide what it becomes, kept
whole, trimmed, or turned into a step. An append that happened without you would be the same
mistake as attaching by default, deciding on your behalf what a piece of text means to the work.
The point is to save the navigation, not the thinking.

**The default is the full text**, because context goes missing when it is summarised rather than
when it is copied. Starting from everything and trimming makes a loss deliberate; starting from an
empty field and retyping the gist makes it a lapse. Section 8 works through why this matters more
than it looks, since it is most of the answer to "what if I missed something from a capture I
added".

**Plan.** Sets `planned_for`, `rank` and the cue. Nothing else. Deliberately separate from
processing, see section 8.

**Execute.** A session opens on the next action and shows the task's description. Steps can be
added as you go.

**Close.** Unchanged.

## 8. Questions answered

### "Why does a capture need an outcome at all?"

It does not, and removing it was the second-largest simplification here.

`task` and `material` were functionally identical: two processed captures both sitting on a task,
separated only by whether the capture created it, which is **provenance**, the exact fact
`tasks.item_id` was dropped for. The relation was deleted and the same fact re-encoded as an enum
value, which is a rename and not a simplification.

`dismissed` was not a third state either. It sets `processed_at`, attaches nothing and creates
nothing, which is identical to "made a task and kept no note". Three labels, one state.

The category error underneath: **the outcome described the processing event, not the capture.**
Events are history, and history has a home.

### "What about stats, now that the outcome is gone?"

Nothing is lost, and `activity_events.outcome` goes too. The log already carries `count` (tasks
created by the request) and a nullable `task_id`, which describe every processing action without
an enum: tasks created means `count` is one or more, text copied into a task means `task_id` is
set, and a dismissal is neither. So "how many processed", "how many dismissed" and "how many
tasks came out of the inbox" are all answerable from columns that already exist, which is exactly
what D80 means by `daily_stats` being a read-through projection. `items_dismissed` is worth adding
as a derived count.

**"Already done" needs an activity event, and an earlier draft of this paragraph got that wrong.**
It said no marker was needed, because such tasks are ordinary completed tasks and would therefore
count in `tasks_completed`. They would not. `daily_stats.tasksCompleted` is derived **only** from
`task_completed` events, and task creation writes `task_created` and nothing else, so a task created
complete would contribute **zero** to the count: symptom two, reproduced exactly by the feature
introduced to fix it.

The correction is small but it has to be stated, because it is the difference between the change
working and not working. **Creating a task already done writes `task_created` and `task_completed`,
in the same transaction.** No new event type and no new column: it is the same pair of events the
create-then-complete path already produces, written in one request instead of two. What the earlier
draft was right about is that no *distinct* marker is needed, which is a different claim from no
marker at all.

### "Does the research back planning in the sweep, or before a session?"

The most useful question asked of this document, and the research answers it, but with neither
option. Three findings divide by **what kind** of planning.

**The cue must be formed in advance, and this part is decisive.** An implementation intention
works by linking a situational cue to a response *before* the opportunity arrives, so that the
cue fires the action. Forming it as you begin is not an implementation intention at all, it is
just starting. This is the **only** effect size the research quotes at all (d ≈ 0.99), which is not
the same as being the largest, since monitoring is equally Strong and carries no number. What it
does mean is that the mechanism is precise about *when* it works, so it is the one to
protect.

**Intrusion relief wants planning early.** Masicampo and Baumeister found an unfinished goal
keeps surfacing until a plan exists, so relief arrives when the plan does. The earliest
reasonable point wins, which is the sweep.

**Decomposition wants to happen late.** The procrastivity source already in `research.md` is
about avoidance that looks like productivity, and enumerating eight steps during a sweep is the
textbook case. The "smallest first step" row supports having *a* concrete first step, not all of
them.

| What | When | Why |
| --- | --- | --- |
| Title, description, the **first** step | In the sweep | Intrusion persists until a plan exists |
| The cue | At Plan, which is still **in advance** of the opportunity | Implementation intentions only work before the opportunity, and D78 already clears the cue with the day at close, so it shares planning's lifecycle |
| The day and the order | At Plan | Needs the whole candidate set in view |
| Remaining steps | **As the work happens** | Upfront enumeration is the procrastivity hazard |

**So a session must not open with a planning step.** The proposal that a task is only described at
processing, with "plan it" as the first action of every session, is the part to reject. It
defeats the cue mechanism, which needs the if-then to pre-date the moment of action, and it puts a
planning ritual at the hardest moment: the smallest-first-step finding is about getting an avoided
task *started*, and opening a session with "now decompose this" invites procrastination exactly
where friction is most expensive.

The salvageable half is adopted: **a session opens on the existing next action and lets you add
steps as you discover them.** The difference is between permitting decomposition during the work
and requiring it before work can start.

### "Should the sweep also assign the day, so nothing needs to persist?"

No, and this is the one place where merging stages is genuinely risky.

**Processing is per-capture; planning requires seeing the whole set.** Plan each capture as you
process it and you commit your day before you know how much there is: the first goes to today,
the second goes to today, and by the seventh you have overcommitted, because the candidates were
never in front of you together. For this audience an unfinishable today list is the failure that
ends in "I failed again", which is what D31 is built to avoid when it rules that nothing is ever
overdue and unfinished work returns quietly to the backlog. Design rule 3 already says planning is
separate and deliberate, and this is why.

(An earlier draft cited design rule 5 here. That rule says "never punish a missed day: no overdue
counts, no streak resets", which is about what happens *after* a day goes wrong rather than about
committing to too much in the first place. The conclusion stands; the citation did not.)

The benefit does not depend on the risky half: self-contained tasks come from processing writing
the detail, not from processing assigning days.

### "Does processing really create one or more tasks?"

Yes, and with no relation at all it is now purely a convenience of the processing screen. Three
tasks made from one capture are indistinguishable from three created directly; only the activity
log knows they shared an origin. D25, which said each task keeps `item_id`, is retired rather than
restated.

**Why keep it.** Not the reason an earlier draft gave. That draft cited D23's collectors and was
wrong about exactly them: a GitHub issue is one thing, an RSS entry is one thing, a bot command is
one command. Structured sources are atomic by construction, and the correction is a rule worth
having:

> **A collector emits one capture per thing.** A digest saying "3 PRs need review" is three
> captures. Where an automated source bundles, that is the collector's bug, not a shape the flow
> absorbs.

What actually justifies it is narrower: **a human message bundling unrelated asks**, which reaches
v0.1 through the share sheet. "Can you review the Q4 deck before Thursday, and also send me last
month's numbers?" is one message and two outcomes, and you cannot make the sender split it.

**Why subtasks cannot do this job.** Where a capture has a containing outcome, one task with steps
is exactly right: "for Ama's party: book the venue, email the caterer, confirm headcount" is one
outcome with three steps, and three tasks would scatter one piece of work. Sam's message has no
containing outcome, because "Sam is satisfied" is not something you do. Forcing it into one task
means inventing a parent, and that parent is wrong three ways:

1. **Its next action is not its own.** It borrows a step from a child.
2. **Its completion is a conjunction, not an outcome.** "Done" means "both children done", which
   is bookkeeping rather than a result you can picture.
3. **Partial progress measures nothing.** Reviewing the deck is not progress toward sending the
   numbers, so one-of-two is a meaningless reading.

The requirement is not that a capture owns tasks, it is that **processing never forces you to drop
part of a capture**, because the dropped part is an open loop.

### "Is there a way to split a capture?"

No, deliberately, and an early draft implied otherwise by saying a capture "should have been
split". The capture records what arrived; splitting it would rewrite that record. The resolutions
are writing concrete steps, and where context genuinely belongs on a second task, writing it there.

### "Does dismiss still exist, and what does it do?"

Yes, as an action name.

**What it does, precisely:** sets `processed_at`, which moves the capture from the Inbox to
Processed, and writes an `item_processed` activity event with no task created and no task
touched, which is what makes a dismissal countable. It does not delete the capture, does not
alter its text, and does not touch any task. One state change and one log line.

It can be reopened back to the Inbox at any time. The state it leaves is the same one
reached by making a task, which is why it is not stored separately.

**What it is not:** a delete.

| | Dismiss | Delete |
| --- | --- | --- |
| Intent | Not relevant, or not now | Remove this data |
| Where it goes | Processed, visible | Tombstoned, hidden |
| Getting it back | Reopen it, no ceremony | Needs the deletion token (D83) |
| Permanence | Stays until you delete it | Stays in Deleted until you empty it, or permanently if you chose that |

**Why it has to exist:** without it, clearing a non-actionable capture out of the inbox means
deleting it, which makes a data-removal operation the routine sweep action and tombstones every
piece of noise you ever received.

**Why it is not called "ignore".** Two reasons, and the first is functional.

**Oriel already has ignoring, and it is a different behaviour.** Ignoring a capture means not
processing it: it stays in the Inbox and ages into Older. That is real, it is the re-entry
mechanism behind design rule 6, and it is already built. A control labelled Ignore that actually
marked things processed would collide with it directly.

**And dismissing is a decision, where ignoring is the absence of one.** The loop closes because
you judged the thing, not because it left the screen, which is the Zeigarnik argument this whole
redesign rests on. Naming the one action whose entire value is the judgement after a non-action
would undercut the mechanism, since skipping something leaves the loop open.

Read as a set, the sweep actions answer one question, *what does this mean for my work?* It means
work, whether still to do or already done; or it means nothing. "Ignore" answers a different
question, *will I deal with this?*, and leaving the capture in the Inbox already answers that one.

**Settled: the UI says "Not relevant", the API says `dismiss`.** The two layers want different
things from the word. On screen, next to "Make a task", the judgement should be in the user's own
words and unmistakable. In the route and the activity log, `dismiss` is the verb, and a label
cannot be a verb. This is the one deliberate divergence between the vocabularies, so it belongs in
a decision row rather than being left to whoever writes the component. Rejected: "skip" (implies
deferral), "drop" (taken by task status) and "discard" (sounds like deletion).

### "Should an irrelevant capture just be deleted instead?"

No, and the instinct is inverted, because of **where the only copy lives**.

- **Irrelevant capture:** nothing was transcribed, so the capture holds the *only* copy. This is
  the case that most deserves indefinite recoverability, which the next question makes the default
  rather than something a timer takes away.
- **Processed into a task:** the content is now in the task, so deleting loses nothing. This is
  where deleting is safe, and it is the natural tidy-up.

A judgement that something is noise is the judgement most worth being able to revisit.

### "Should deleted captures and tasks stay restorable beyond the purge window?"

Yes, and getting there means changing what deletion means rather than widening a timer, because
the current rule exists for a reason that a longer timer would quietly break.

**Today:** a delete sets `deleted_at`, and `purge_after_days` (default 30) removes the record for
good. D58's justification is "users must be able to truly delete their data", so the purge is not
housekeeping, it is the promise being kept.

**The problem with simply extending it:** every value is wrong. Thirty days loses things to the
calendar; a year is still a cliff; never purging breaks D58 outright. The window is the wrong
instrument, because two different needs are stacked on one timer: "I changed my mind" and "remove
this permanently". Those want opposite behaviour.

**Proposed: split them into two operations.**

| | Delete | Delete permanently |
| --- | --- | --- |
| Means | I do not want this in my way | Remove this from the database |
| Effect | Sets `deleted_at`, hidden everywhere, listed in Deleted | Hard delete, in the moment |
| Reversible | **Indefinitely**, from the Deleted view | No |
| Keeps D58's promise? | Not its job | **Yes, and sooner than a purge did** |

Deleting becomes a bin with nothing watching the clock, and permanent deletion becomes something
you ask for, which **honours D58 better than the purge does**: the promise is kept the moment you
invoke it, rather than thirty days later. `purge_after_days` stops being a deadline and becomes an
optional automatic empty, **off by default**.

**And nothing is retained past a permanent deletion.** It was worth asking, and the answer is a
firm no: a retention window behind "delete permanently" would make the operation a lie, and leave
the user with no way to actually remove data, which is the problem the split exists to solve. The
safety lives in the first step, since nothing reaches permanent deletion without either an explicit
request or an auto-empty the user switched on.

Three things this depends on:

1. **It needs the Deleted view**, which F11 currently decides against. Indefinite restore from a
   toast is not restore; a restore you can reach whenever needs a list to reach it from.

   **#58 (tombstone enumeration) is closed, not open**, which earlier drafts of this document got
   wrong in three places. Its substance still matters though, and it splits in two. #58's first gap
   was that processed items were unreachable because both view predicates excluded them; **this
   proposal closes that half for free**, since Processed is now a list and `?deleted=true` on it
   reaches every processed capture. The second gap it names is **not** closed and is fatal to the
   promise made here: *"a session deleted on its own: not reachable. There is no session list."* An
   independently deleted session cannot be restored from any list, which contradicts the
   reversibility audit below. Either sessions get a tombstone list, or they are excluded from the
   trash and the audit says so. #58 also notes that `?deleted=true` means *include* deleted rather
   than *only* deleted, so the view needs `view=deleted` or `deleted=only`, which is unspecified.
2. **`deletion_token` loses most of its job.** D83 introduced it because a timestamp cannot tell
   two deletions apart, which mattered when restore ran through an undo affordance. Restoring by
   picking a row from a list needs no token, so the token narrows to the in-the-moment undo path.
3. **Payload expiry (D85) must stay as it is.** Collector payloads hold other people's data and
   should keep expiring on schedule whatever the user's own text does. Indefinite retention is a
   promise about *your* content, not about everything that arrived with it.

### "Should a task point at the capture it came from, or at captures added to it?"

**Neither. The two tables reference each other in no direction at all.** This was the longest
argument in the review and it ended where revision 4 had it, so the reasoning is recorded rather
than the conclusion alone.

**What was proposed.** A nullable `tasks.capture_id`, written when processing creates a task, for
two uses: reading the original to check a transcription, and undoing a mis-processing.

**Why it did not survive.**

1. **Provenance for analysis never needed it.** `activity_events` already takes `item_id` on
   `task_created` at no schema cost, so "which capture produced which task" is answerable from the
   log. That use was never an argument for a live column.
2. **Undo does not need a stored pointer either.** The processing response returns the capture and
   the tasks it created, so the client holds everything an in-the-moment undo requires. A column
   would only serve undoing *weeks later, from the task*, and the one scenario that calls for undo
   is a mis-tap, which is noticed in the moment or not at all.
3. **Verification could not justify origin-only.** If reading the original is worth a pointer for
   the capture that made a task, it is worth one for a capture whose text was added later: the need
   is identical, text moved by hand either way. Pointing at both means `captures.task_id`, which is
   the material column revision 4 removed, guarded only by a promise about rendering. Pointing at
   one and not the other is an inconsistent middle that only looked principled while undo seemed
   strong.
4. **And a processed capture's text is a duplicate.** Verification means checking a copy against
   its original, and when the copy is wrong the repair is to fix the task, not to keep a permanent
   path back to a second copy of the same words.

**What replaces it.**

| Need | Answer |
| --- | --- |
| Undo a processing in the moment | The toast, from the operation response. No schema support required |
| Correct a mis-tap found later | Reopen the capture from Processed |
| Read the original again | Find it in Processed, which is what search is for (#60) |
| Know what produced what | `activity_events`, for analysis |
| Not lose context when adding to a task | "Add to a task" pastes the **full text** by default, so a loss takes a deliberate deletion rather than a lapse while summarising |

**What this costs, stated plainly:** with no search yet, finding the capture behind an existing
task means scrolling Processed, and that gets harder the longer a task sits in the backlog. The
cost is real and it is accepted, because the alternative is a relation that becomes material by
habit, and because #60 fixes it for every capture rather than only the ones a task happens to point
at.

**One thing that is settled whichever way this had gone:** deleting a task must never return
contributing captures to the Inbox. Adding a capture to a task is a judgement genuinely made, and
restoring it would unmake a real decision rather than correct a false one. A task collecting three
captures over a fortnight, completed and later deleted while tidying, would otherwise refill the
Inbox with weeks-old captures at exactly the wrong moment.

### "Why would anyone ever undo a processing?"

Worth keeping, because the answer shaped the decision above.

**Most candidate scenarios collapse:**

| You think | What you actually want |
| --- | --- |
| "The task is badly written" | Edit the task |
| "This should not be a task at all" | Delete the task. Returning the capture to the Inbox means deciding about it again, which is worse |
| "This should have been two tasks" | Create the second one |
| "I want to re-read the original" | Find it in Processed. No state change needed |

So **recovering content is not the justification.**

**The case that survives is processing the wrong capture.** A mis-tap in a list, and you dealt with
Y when you meant X. Delete the task and Y is still marked processed, which is a **false claim that
you made a judgement you never made**, and the Inbox then reports itself emptier than it is. The
loop closes because you judged the thing, so a capture marked processed without a judgement is an
open loop wearing a closed one's clothes.

That is why undo exists, and why it is scoped the way it is: a mis-tap is noticed immediately or
not at all, so the toast is the right home for it and no stored relation is needed.

| | Means |
| --- | --- |
| **Delete the task** | This work should not exist |
| **Undo the processing** | I never made this decision |

### "Shouldn't there be a simpler way to deal with finished and irrelevant tasks?"

There is, and it is already in the spec rather than anything this document adds. Two clarifications,
because the question suggests deletion is doing more than it should.

**Deleting a task never touches a capture at all.** With no link between the two tables there is
nothing for a delete to reach, so deleting is simply deleting. An earlier draft had the delete
dialog offer to undo the processing as well; that offer needed a stored pointer and went with it.

**And neither case calls for deletion at all.** These are task statuses, which D31 already defines:

| The task is | Use | What it does |
| --- | --- | --- |
| Finished | **complete** | `status = done`, `completed_at` set. Appears in Done, counts in `tasks_completed` |
| No longer relevant | **drop** | `status = dropped`. Out of every working view, still in history |
| Something you want gone from the database | **delete** | To the trash, restorable, nothing to do with workflow |

Complete and drop are both reversible by reopening, both leave the task visible in history and
stats, and **neither touches a capture**. So no second delete variant is needed: the thing being
reached for is `drop`, which exists. **Deletion is for removing data, not for finishing work**, and
keeping that line clean is what stops routine tidying from generating tombstones.

### "Is there a general undo for misclicks?"

The requirement is right, and the useful version of it is narrower than an undo stack: **no single
misclick should cause irreversible loss.** That is an audit, not a subsystem, so here is the audit.

| Operation | Reversible by | Gap? |
| --- | --- | --- |
| Delete a capture or task | Restore from trash, indefinitely | None |
| Permanently delete | Nothing, by design | None: it is explicit and confirmed |
| Dismiss a capture | Reopen | None |
| Process a capture | Reopen, or undo-processing in the moment | None |
| Complete or drop a task | Reopen | None |
| Erase the activity log | Nothing, by design (D81) | None: it is explicit |
| **Edit text, or delete a step** | **Nothing** | **This is the real gap** |

Everything built on a state change is already reversible, because the state can be set back. What is
not reversible is **editing**, since the previous text is not kept anywhere, and that is a
versioning problem rather than an undo problem. Document history is out of scope for v0.1, so the
honest position is that text edits are not recoverable and the model should not pretend otherwise.

**What should be systematic is the in-the-moment reversal**, and an earlier draft of this paragraph
described it wrongly, in a way worth correcting precisely because the whole case for dropping the
capture pointer rests on this mechanism.

The draft said "D83 has compound operations return a token the client can use to reverse them;
processing uses it". **Both halves are false.** D83 defines `deletion_token`, a *column on
soft-deleted rows* set by deletes only. There is no generic operation token, processing returns
none, and there is nowhere to store one. The draft then also claimed undo needs "no schema support"
while elsewhere requiring "the operation token the process response returned", which cannot both be
true: a token the server validates is server state.

**Reversal replays from the response, and there is no token.** The processing response already names
the capture and every task it created, so the client holds everything a reversal needs: delete those
task ids, clear `processed_at` on that capture. Nothing is stored, nothing expires server-side, and
the toast's lifetime is the client's business. The reversal call is an ordinary request made with
ids the caller already holds, which is why it needs no new table and no TTL.

That is the whole of undo-processing, rather than a convenience layered on a column, and it is why
dropping the pointer cost less than it first appeared to. `deletion_token` keeps its own, narrower
job: proving a restore matches the delete it undoes (D83).

Past the toast, recovery is by state: trash for deletions, reopen for statuses. Two layers, no undo
stack, and the only thing genuinely unprotected is text you typed over.

### "Should a capture be processable more than once, with a process count?"

No. **Processing is one operation in one transaction.** It may create several tasks but cannot
half-finish: abandon it and nothing is created, so `processed_at` is set exactly once and the
ambiguity raised in review, where two passes separated by a long gap could not both be
represented, never arises. A genuine second pass is reopen and process again, overwriting the one
timestamp, and the activity log dates every processing event for analysis.

The sharper hazard in partial processing is not the timestamp: it is returning a week later having
forgotten two tasks were already made, and making them again. Provenance is the only thing that
would catch that, and provenance is deliberately not live, so keeping processing atomic is what
keeps that door shut.

### "What is the difference between the sweep and planning?"

**The sweep empties the inbox. Planning fills the day.** The side-by-side comparison is in the
summary at the top of this document; what follows is the reasoning behind it.

**The scope difference is why they cannot merge.** You can judge one capture in isolation; you
cannot commit a day in isolation. "Is this work?" needs only the capture in front of you, while
"am I doing this today?" needs every candidate in view, including the backlog and whatever the last
close returned. Planning per-capture commits the day before you know how much there is, producing
the unfinishable today list D31's no-overdue rule exists to keep you out of.

They are not coupled either. A task created directly, with no capture, lands in the backlog and is
planned identically, so planning works on tasks regardless of origin and does not require a sweep.

**And they fail differently, which is the reason that matters most in practice.** A bad sweep
leaves vague tasks; a bad plan leaves an unfinishable day. Keeping the stages apart means a day
can be re-planned without re-processing the inbox, and the inbox can be processed without
disturbing the day. Merged, every inbox session becomes a re-commitment of the day, and every
change of mind about today drags you back through captures. This is also why design rule 3 says
planning is a separate, **deliberate** step: deliberate means a chosen act rather than a side
effect, and planning that happens as a by-product of processing is not deliberate even when it
happens at the right moment.

### Is planning for the day, or for the task?

**The act is for the day. The data lives on the task.**

No day object owns tasks. A day is a date that tasks point at through `planned_for` and `rank`,
which is deliberate: D31 chose it so there is no separate "today" status to keep in sync and no
scheduled job. (`daily_stats` has a row per day, but that is a read-through stats projection, not
something planning writes.)

So planning is **a day-level act recorded as task-level fields**, and that decides the screen.
Because the act is day-level, the planning surface has to show the day and the candidates
together. **A date field on a task detail page is not planning.** Setting dates one task at a time
is per-task commitment, carrying the identical flaw that rules out planning during the sweep: the
load being committed to is not in view. The argument against merging the stages forces planning to
be day-centric, or it contradicts itself.

One task-at-a-time date operation is legitimate, and naming it separately keeps the rule clean:
**deferring.** Looking at one task and deciding "not this week" pushes it out of consideration
rather than committing to do it, and deferring one at a time is safe in a way that committing one
at a time is not.

The honest wrinkle, since D31 makes a future `planned_for` act as snooze: defer twenty tasks to
next Monday and Monday arrives pre-loaded, so the overcommitment surfaces later rather than never.
That is not broken, because Monday gets planned when Monday comes and whatever does not fit is
unplanned then. It does mean a rule worth stating: **planning today is a commitment; planning a
future day is a guess**, the difference being whether the full set was in view.

**The cue belongs to planning, not the sweep.** The research only requires the if-then to be formed
before the opportunity, and planning in the morning for "after lunch" satisfies that, so there is
nothing to gain by writing it earlier. And D78 already clears `planned_for`, `rank` and `trigger`
together at close, so the cue shares planning's lifecycle: one written during the sweep would be
wiped at the next close if the task went unfinished, which would read as arbitrary. The rule that
follows is easy to hold:

> **The sweep decides what a thing is. Planning decides when you will do it, and under what cue.**

### "Can any planning detail be known at processing time?"

Asked to decide whether the processing form should offer those fields at all. The answer splits
by field, and the split is clean enough to settle the UI.

| Field | Known at processing? | What the form should do |
| --- | --- | --- |
| `deadline` | **Often.** "before Thursday" is usually right there in the capture | **Capture it.** It is a fact from the outside world, not a decision |
| `planned_for` | **Sometimes.** An appointment, or work tied to a dated event | **Do not offer it** |
| `rank` | **Never.** It is a position relative to other tasks on a day, which do not exist yet | Cannot be offered |
| cue | The wording may be obvious, but committing to it is a planning act | **Do not offer it** |

**The thing that is genuinely known early is the deadline, and the deadline is not a planning
field.** D30 separates it from `planned_for` precisely because the outside world sets one and you
choose the other. So the form records the deadline and offers nothing else, which needs no hidden
fields and no discipline from the user: the temptation to plan during the sweep never appears,
because the controls are not there.

The dated case resolves through the deadline rather than through `planned_for`. A task whose
deadline is Thursday shows "due Thursday" when you plan, so the knowledge arrives at the moment
the commitment is made. **The fact is recorded at processing; the commitment happens at planning.**

### "Is a session bound to a task or to a step?"

**To a task.** D38 stands unchanged, and steps do not disturb it.

The reason is what a session is for: a bounded run at the work, with feedback arriving *during*
it, which is the delay-aversion row. Bind sessions to steps and finishing a step ends the session,
so the time-box fragments and the feedback becomes "your session is over" instead of "you made
progress". The opposite is what you want: **a session spans steps, and completing one inside it is
the feedback.** It also keeps D37's single-active-session rule simple, and keeps the `session_ended`
measurements coherent, since focus, break and interruption totals describe a stretch of work rather
than a stretch of one step.

Which step a session worked on is still worth knowing, and it goes where every other historical
fact in this document goes: a step completion is an activity event with its own timestamp. **That
one is not free, though**, and an earlier draft wrongly implied it was by saying "no binding
required": `activity_events` carries `item_id`, `task_id` and `session_id` and nothing else, so
recording *which* step completed needs a new `step_completed` type **and** a `step_id` column. Worth
the column, but it belongs in the migration list rather than being waved through.

### "What is a plan?"

The stage that decides *when*, not *how*. (This heading went missing in an earlier revision, which
left the table below reading as part of the session answer.)

| Field | Means |
| --- | --- |
| `planned_for` | The day you chose. A future date is a snooze. Separate from `deadline`, which the outside world sets (D30) |
| `rank` | Position in that day's order. Execution order, not priority (D75, D77) |
| cue | The optional "when X, I'll do Y" |

### "What does the research actually say about keeping reference material?"

Nothing, and earlier drafts overclaimed it. They cited Barkley's point of performance, but that
line is about cues for self-regulation, the prompt to act now, and its own wording ("rather than
as information stored somewhere") arguably cuts the other way.

Stated correctly, since an earlier version of this sentence inverted the row: **the research
mandates the if-then plan**, which is the cue carrying d ≈ 0.99. The required *next action* is
Oriel's own application of that finding (D28, D29), not something the research asks for by name. And
it is **silent on reference material** altogether. That silence is part of why material did not
survive: there was nothing holding it up once the description field existed.

## 9. Subtasks

Settled: **subtasks are in v0.1.** An earlier draft recommended deferring them, and the
counter-argument it conceded is the deciding one: this cycle already rewrites the task table and
the spec, so bundling pays one migration instead of two.

### What the evidence supports

| Finding | Reads on subtasks |
| --- | --- |
| Monitoring progress (Strong, 138 studies, larger effect when progress is *recorded*) | **For.** Steps give progress something to record between "started" and "finished" |
| The smallest first step (Moderate, clinical consensus) | **For, narrowly.** It supports *a* small concrete first step, not enumerating all of them |
| Delay aversion (Moderate) | **For.** Completing a step is feedback during the work |
| Procrastivity | **Against, but this is a judgement and not a finding.** Breaking a task into twelve subtasks feels like progress and is not. See the note below: `research.md` cites Ramsay on procrastivity as the *source* for the smallest-first-step row (Moderate, clinical consensus), not as a row of its own, and the underlying source is a blog post |

Justified, and the hazard is not subtasks but **decomposition as an upfront ritual**.

**An honest note on that hazard's standing**, because earlier drafts treated it as a graded finding
and review was right to object. In `research.md` procrastivity is not a row: the Ramsay link is the
*source* for the smallest-first-step row, which is graded **Moderate (clinical consensus)** and is
about *starting* avoided tasks rather than about the risks of decomposition. The underlying source
is a blog post.

That matters because design rule 7 says anything with weak evidence is optional and never
structural, and this document uses the hazard structurally: it is why the form never asks you to
enumerate, why remaining steps are left until the work, and why a session must not open with a
planning step. **Those guardrails are a design judgement, defensible but not evidence-backed**, and
they should be labelled that way rather than borrowed authority. The cleanest fix is to add
procrastivity to `research.md` as its own row with an honest strength, which is a change to the
research table and so belongs in the same pull request as the decision rows.

### The shape

**A task has an ordered list of steps, and the next action is the first unfinished step.**

1. It adds no concept: `next_action` stops being a field and becomes a read of the first
   unfinished step.
2. A task with one step is exactly a task as it exists today, so it is a migration.
3. Completing a step **advances the next action automatically**, which is feedback during work and
   granular progress in one move.

Guardrails: steps are added as you go rather than demanded upfront, the form never asks you to
enumerate, and nothing in the UI rewards a longer list.

### Steps are why material is gone

Steps changed the case for a capture-to-task link more than anything else here. **Before steps a
task could not hold much**: one `next_action` meant a capture holding three facts could not be
transcribed, so a pointer did real work. **With steps and a description, a capture can be fully
transcribed**, and the pointer has nothing left to carry.

### Subtasks and multi-task processing are not alternatives

They answer different capture shapes, so deciding one does not decide the other. **Subtasks divide
one outcome into steps. Multi-task processing separates a capture holding several unrelated
outcomes.** The test turns on whether a real containing outcome exists, not on the capture's
shape:

> If the things can be done independently and each needs its own next action, they are separate
> tasks. If they are steps toward one outcome you could picture finishing, they are steps of one
> task.

Captures from structured sources almost always have a containing outcome, so they are one task
which you may divide into steps as you work it. That is why the collector rule and the subtask
model reinforce each other.

### Steps belong to tasks, and nothing attaches to a step

With no capture-to-task relation there is nothing that could attach to a step either, so this
question answers itself. A session runs on a task and works its current step, showing the task's
description throughout.

## 10. What gets added

1. **`tasks.description`**, nullable text. The thing that makes a task self-contained, and
   therefore the thing that made the capture-to-task relation unnecessary.
2. **Steps**, ordered, with the next action as the first unfinished one (section 9).
3. **The Processed view.** Newest first, showing when each capture was processed, reopen
   available, not promoted.
4. **`items_dismissed` in `daily_stats`.** A derived count, from activity rows where no task was
   created and no task was touched.
5. **A quiet day progress readout, always visible.** The monitoring row is marked Strong and is
   unusually specific: *how often* you monitor drives the effect. Stats being a screen you navigate
   to means you monitor rarely, so the day's progress belongs in the shell: "3 of 7 done", and
   perhaps focus time.

   This sits against F11, which allows a count on Inbox "and on no other row", to avoid a score.
   The resolution: **"3 of 7 today" is monitoring; "5 day streak" is a score.** The research is
   Strong on monitoring, and what it says about streaks is a **warning rather than a recommendation**
   (habits take a median 66 days and a missed day does not derail them; broken streaks demotivate).
   An earlier draft called the streak evidence "weak" and invoked design rule 7; both rows are
   Moderate, and rule 7 is about body doubling and gamification, so the right citation is design
   rule 5, which forbids streak resets outright. So: a readout, no streaks, no celebration, quiet
   type.
6. **The plan form writes the if-then sentence.** The cue is the one mechanism the research gives a
   number for, so the form should do the work:

   > When **[ after lunch ]**, I'll **[ call the dentist on 0244... ]**

   Keep it optional per D29, but shown by default rather than behind "more", because a collapsed
   field on the best-evidenced mechanism in the product is the wrong default.
7. **The collector rule:** one capture per thing (section 8).
8. **Delete and delete permanently, as two operations**, with a Deleted view and indefinite
   restore (section 8). Reverses F11's "no Deleted screen", and leaves one gap from #58 open: an
    independently deleted session appears in no list.
9. **One reversal pattern, applied uniformly.** Every compound or destructive operation returns
   enough in its response for the client to replay the reversal, and offers it in a toast. **No
   operation token and no server-side state**; `deletion_token` keeps its own narrower job.
   Not an undo stack: past the toast, recovery is by state, through the trash for deletions and
   reopening for statuses (section 8).
10. **Clearing Processed, as a bulk delete.** One route that sends processed captures to the trash,
    optionally only those processed before a given date, so housekeeping does not mean deleting
    them one at a time. Deliberately **not** a second removal path: it is the same delete, applied
    to many rows, so the trash and its auto-empty still finish the job and a mis-aimed clear is
    still recoverable. An age filter matters here because the outcome enum is gone, so Processed
    cannot tell a dismissal from the receipt of work just done, and clearing everything would take
    the recent receipts with the noise.

## 11. What gets removed

1. **The reference outcome.** Section 3. The honest cost: a good link serving no task is now
   dismissed, and you keep that sort of thing wherever you already keep it. That will sting the
   first few times. It is scope discipline rather than a gap, and a dismissal is recoverable.
2. **Every link between a capture and a task, in both directions.** The only one that exists in the
   schema is **`tasks.item_id`**, dropped so nothing records which capture a task came from
   (revision 6); section 8 has that argument, which was the most contested decision in the review.
   `captures.task_id` was only ever proposed here and never built, so there is nothing to migrate
   for it: it is listed so nobody writes a migration looking for it.
3. **`items.outcome`**, and `ITEM_OUTCOMES` in `packages/core` with it. A capture's state is
   `processed_at`. The `items_processed_consistent` check goes too, with nothing replacing it, since
   a single nullable column has no partner to stay consistent with.
4. **`activity_events.outcome`.** `count` and `task_id` describe every processing action instead,
   once `task_id` is actually set on `item_processed` (section 8).
5. **Done now, as both a stored outcome and an action of its own.** It becomes an option on the
   task form: a task created already complete (section 7).

   One word on the original proposal for this, which was "a shortcut to make a task and delete
   it": **complete it, do not delete it.** A delete tombstones the row and takes it out of the
   day's record, reproducing the disappearing act being complained about. Removing it outright is
   also weaker: it is the cheapest possible record of work actually done, and the only cost is a
   title.
6. **The Archive view as currently defined.** It splits into Older and Processed.
7. **`next_action` defaulting to the title on direct create (D28).** It lets a task exist with no
   real first step, hollowing out the best-evidenced feature in the product. Design rule 1's
   no-decisions requirement covers capture, not task creation.
8. **`POST /v1/review`.** It records an activity event, `review` has no `daily_stats` column
   (D80), and v0.1 has no review flow. An endpoint with no observable effect should arrive with
   the flow it serves.
9. **`POST /v1/sweep`, replaced by derivation.** A day with at least one `item_processed` event is
   a day you processed your inbox. Deriving it removes an endpoint, removes a thing to forget, and
   makes the record impossible to game. A day when the inbox was already empty shows as not
   processed, which is correct: there was nothing to process.

## 12. Walkthroughs

**A. The morning sweep.** Seven captures. "Dentist said 6 months, night guard ready, 0244..."
becomes two tasks: "Book the follow-up" with the step "call the dentist on 0244 123456", and "Pick
up the night guard". The number is in the step, so the capture moves to Processed with its text
intact and nothing else to do.
A newsletter link is dismissed and sits there too. "Tax reference GB4471" is added to the existing
"File the tax return" task, which opens it with the reference to hand so you put it in the
description yourself. "Reply to Ama about the invoice" you
reply to on the spot, so you make a task with that title, tick **already done**, and skip the step
field since there is nothing next; it counts in `tasks_completed`. Nothing has been planned yet.

**B. Planning.** You open Tasks and see every candidate at once, including three from this sweep
and whatever returned to the backlog yesterday. You pick four for today, order them, and give one
a cue: "when I sit down after lunch, I'll call the dentist."

**C. A resource arrives for a task in flight.** Mid-session on "File the tax return" you find the
portal URL and paste it into the task's description. No capture, no inbox round trip.

**D. The same resource arrives on your phone.** You capture it. Next morning it is in the Inbox and
you add it to the task, which opens it with the capture's text placed in the description for you to
keep or trim, and marks the capture processed when you save.

**E. You change your mind about a dismissal.** A link you dismissed last week turns out to matter.
Reopen it and process it properly, or just open the task and paste it in. No ceremony either way;
earlier drafts answered 409 here to protect an enum that no longer exists.

**F. Two weeks away.** Two hundred captures. The Inbox holds the last fourteen days and the badge
counts only those; the rest sit in Older, uncounted, because a badge reading 200 is what makes
people abandon the system. Nothing is overdue and nothing reset.

**G. A mis-tap.** You process a capture into a task and immediately realise it was wrong. The toast
offers undo, which reverses the whole operation including the task. An hour later the toast is
gone, so you find it in Processed, newest first, and reopen it.

**H. A session with an interruption.** A colleague interrupts; you log it with a note, which
becomes an unprocessed capture in the Inbox, and resume. You add a step you have just discovered
and finish the current one. You end without completing, so the task stays open. The day's readout
moves on focus time, not completion, which is the delay-aversion row.

**I. The close.** Three of four done. You carry one to Thursday, the rest return to the backlog
with their day, order and cue cleared. The snapshot is recorded. Nothing is marked late.

## 13. Rules and edge cases

| Case | Proposed rule |
| --- | --- |
| **Undo versus reopen** | Two operations. **Undo** is offered in the moment and replays from the processing response, which names the capture and the tasks it created, so it reverses everything including those tasks. No token and no stored state (section 8). **Reopen** is available any time from Processed, clears `processed_at`, and leaves any created tasks alone |
| **Reopening a processed capture** | Allowed, and **deliberate**: it is never a side effect of another action, and it warns that anything processing created is left alone, neither removed nor reconciled. The warning is worded generally because without a live pointer the capture cannot name what it produced |
| **Deleting a capture** | No effect on any task. There is nothing to cascade |
| **Deleting a task** | No effect on any capture. **Never returns a capture to the Inbox**, whatever it was made from or had added to it: those judgements were genuinely made and are not unmade by the work turning out to be unnecessary |
| **Purging** | D63 simplifies on one leg and extends on another: there is no `tasks.item_id` to null, but `session_events.capture_id` still nulls, and steps now cascade with their task |
| **Captures added to a task with "add to a task"** | Nothing records the connection in live data; the activity log carries it for analysis, since `item_processed` **gains** `task_id`, which it does not set today. Section 8 |
| **Processing an already-processed capture** | Rejected, 409. Reopen first. The only rejection in the model |
| **Processed and unattached** | There is no attached state, so Processed is one undifferentiated list, deliberately. Whether a task was made, text was copied, or it was dismissed, the available actions are the same |
| **Payloads** | Expire on schedule (D85). The text persists, the raw collector JSON does not |
| **Processed captures and purge** | **Not** auto-purged. Nothing expires out of Processed on a timer; captures stay until deleted, and clearing is something the user asks for (section 10, item 10) |
| **Clearing Processed** | A bulk delete to the trash, not a destroy. Optionally limited to captures processed before a given date, since Processed cannot distinguish a dismissal from a receipt and clearing everything would take recent receipts with the noise |
| **Duplication between a capture and a task description** | Accepted. Section 4 sets out why, and deleting the capture collapses it whenever the user wants |
| **A capture whose text is only a URL** | Already handled by D73's `links` parsing. Unchanged |
| **A collector capture arriving mid-session** | Lands in the Inbox silently. Nothing interrupts a session except you |
| **A note written on a task** | Is just text in the task's description. No capture is created, which is simpler than the earlier "a capture born attached" |
| **The Inbox badge** | Counts the Inbox only, never Older. An earlier draft cited "#61's decision" here; **#61 is still open**, and the behaviour on `develop` has since changed anyway, so the count moves with the list and is no longer capped. The rule that survives is only the first sentence |
| **An empty-inbox day** | Shows as not processed, because nothing was processed. Section 11, item 9 |

## 14. What it costs, and in what order

Smaller than it looks, because v0.1 is unreleased, there are no deployed clients (D72 says so
explicitly) and the database is one local SQLite file. Each revision also made it cheaper: there
is no join table and no new foreign key.

**Docs.** New rows in the Changes sections, never edits to existing rows:

- `decisions.md`: replacing **D02** (the non-goal carve-in that keeps a recordable review in scope),
  **D23** and **D59** (the fields and noun these rows define), D24 (outcomes, which stop existing),
  D25 (retired: processing may still make several tasks but nothing links them), D27 (direct tasks,
  now the only kind), D26 and D65 (archive, **including whether `archive_after_days` renames**, since
  D65's precedent was to rename the setting with the view), D28 (the next-action default),
  **D61** (`session_events.item_id`, renamed and now the only surviving capture-to-anything
  relation), D62 and D80 (sweep derived, review removed, `items_dismissed` added), D63 (the purge
  rule simplifies, but **extends** to the steps cascade), **D66** (the purge leg goes inert once
  auto-empty is off by default), **D68** (`done_now` reopening, which stops existing: an earlier
  draft labelled this row "undo versus reopen", which is issue #68 and D83, not D68),
  **D73** and **D74** (both phrased in terms of items), D76 (the list orders, now three: Inbox and Older oldest first, Processed and the backlog newest first), D82 (dropping
  `activity_events.outcome` and **adding `task_id` to `item_processed`**; note `item_id` on
  `task_created` is already current behaviour and needs no row), D58, D83 and **D84** (delete splits
  in two, restore becomes indefinite, `purge_after_days` becomes an optional automatic empty, and
  `last_purged_at` needs a ruling on whether a permanent delete moves it), plus new rows for
  `tasks.description`, steps, capture persistence, sessions binding to tasks rather than steps, and
  the processing form recording a deadline and no other planning field.
- `docs/research.md`: row 1's application column cites D28, which is being replaced, and row 2
  cites D62, which is being amended. Rule 3 names the research table as one of the places decision
  IDs legitimately live, so it is part of this change and not a separate tidy-up. If procrastivity
  becomes its own row (section 9), that lands here too.
- `frontend-decisions.md`: replacing F11 three times over (the view list, the progress readout, and
  again for the Deleted view it ruled out), plus new rows for the if-then form and for the UI
  saying "Not relevant" where the API says `dismiss`.
- `spec/v0.1.md`: sections 1, 2, 4 (the items table and its rename, `tasks.item_id` and both
  `outcome` columns dropped, `tasks.description` and the steps table added), 5 (the state machine,
  which section 5 here can be lifted into), 6 (routes, including the bulk clear and the split
  between delete and delete permanently).
- `spec/web.md` and the Status section.

**Code.** The item state machine in `packages/core`, which becomes nearly trivial, and
`ITEM_OUTCOMES` deleted with the columns it backs; in `packages/db` the rename,
`tasks.description`, the steps table, `daily_stats.items_dismissed`, `activity_events.step_id`, the
`purge_after_days` constraint change, and dropping `tasks.item_id`, `tasks.next_action` with its
check, `items.outcome` and `activity_events.outcome`; routes, schemas and a regenerated
`openapi.json` in `packages/api`, **including that the capture detail response drops its `tasks`
array**, which `ItemDetailJson` currently carries and the process and reopen responses reuse; and in
`apps/web` the Inbox screen, the process dialog, the item detail drawer and the Archive view.

**Data, and this is more than one migration's worth of care.** `tasks.item_id` and both outcome
columns are dropped without replacement. `items.outcome` is referenced by `items_inbox_idx` and by
the `items_processed_consistent` check, and `tasks.item_id` by `tasks_item_idx` and a foreign key,
so both tables need full recreate-copy-drop-rename cycles with `session_events.item_id`'s foreign
key repointed. **`drizzle-kit` does not infer table renames**, so a non-interactive `pnpm
db:generate` would emit `DROP TABLE items` plus `CREATE TABLE captures` and lose the data: the
migration has to be hand-written, as does the `next_action` backfill.

Three data questions the backfill must answer, and they are not cosmetic:

1. **Done and dropped tasks.** `next_action` is `NOT NULL` on every row including finished ones.
   Migrated into a step with no completion state, a finished task gains an *unfinished* step, so
   "the next action is the first unfinished step" would report outstanding work on something you
   completed. The backfill must mark those steps complete.
2. **D28-defaulted tasks.** Where `next_action` equals the title, the migration bakes in exactly
   the "no real first step" that removing D28 is meant to prevent. Either accept it for existing
   rows or flag them.
3. **Existing `reference` and `done_now` items.** References move to Processed rather than Older,
   reversing where they live today, and `done_now` items become indistinguishable from dismissals,
   so the work they recorded goes permanently dark. One unreleased user makes this cheap, but it
   should be accepted explicitly rather than discovered.

**Order.** Before #70 (capture offering an item or a task) and #69 (the Deleted screen), since both
touch processing and the capture views, and before the release (#33). **The rework is larger than an
earlier draft claimed**: it said the Inbox slice was "recent and small", but #66 has since merged
(`f8713e4`) with roughly 1,100 lines across the process dialog, item detail, rows, lists, hooks and
a 339-line test, essentially all of it coupled to the four outcomes and the Archive view. Add the
outcome assertions in `packages/api/src/routes/items.test.ts`, `packages/core/src/item.test.ts` and
the db tests. None of that changes the recommendation, but the estimate should not be quoted as
small.

1. The decision rows and the spec, in one PR. Nothing builds until the names and section 5 are
   settled.
2. Core and db: the rename, the dropped columns, `tasks.description`, the steps table, one
   migration.
3. API: the two processing actions plus add-to-a-task, the Processed view, steps, the sweep and
   review removals.
4. Web: the four views, description and steps on the task and in the session, the if-then form,
   the progress readout.
5. Then #70 and #69 on the new foundation.

## 15. What remains to decide

These are carried forward, with a recommendation and an alternative each, in
[`flow-data.md`](flow-data.md) section 1, alongside the field-level decisions they interact with.
Take them there rather than here, since several of them only make sense next to the schema.

Five calls, in the order they block work:

1. **"Capture" as the replacement for "item".** It touches every table, route and screen, so it is
   the one rename expensive to reverse later.
2. **Processing writes the task's detail, and nothing links back.** The most visible behaviour in
   the sweep, and the end point of six revisions. The cost is that the sweep asks more of you per
   capture; the benefit is that writing it is the planning that closes the loop.
3. **Whether processing keeps the ability to make several tasks at once.** Section 8 argues it
   should, on the share-sheet case. It is now purely an affordance, so dropping it costs nothing
   structural.
4. **Removing the `next_action` default (D28).**
5. **Removing `POST /v1/sweep` and `POST /v1/review`.** Note that the second changes a **non-goal's
   carve-in**, not just a route: D02 keeps "a review can be recorded and shown as a count" explicitly
   in scope while keeping the flow out, so removing the endpoint needs a D02 row.

One that does not block anything:

- **Delete events in the activity log.** "What was deleted" was named as worth knowing, and
  `activity_events` has no delete event type today, so deletions are only visible from tombstones
  until they purge. Adding `item_deleted` and `task_deleted` would close it, consistent with D62's
  reasoning that the log outlives the content. Left out as an addition rather than a correction:
  two event types and a migration if wanted.

### Settled during review, recorded here

- **The cue is written at planning, not in the sweep** (section 8).
- **"Add to a task" never appends silently.** It opens the task with the capture's text to hand and
  lets you place it.
- **The UI says "Not relevant", the API says `dismiss`.**
- **Reopening is deliberate and warns** that anything processing created is left alone.
- **Processing copies text and leaves the capture intact**, neither cleared nor deleted.
- **The activity log is enough for analysis.** No provenance column on the task for stats purposes.
- **Sessions bind to tasks, not steps** (section 8).
- **The processing form records a deadline and offers no other planning field** (section 8).
- **Deleting and deleting permanently split**, with indefinite restore from a trash, an auto-empty
  that is off by default, and nothing retained past a permanent deletion (section 8).
- **No link between a capture and a task, in either direction** (section 8). The most contested
  decision in the review, settled after a pointer was added and then removed again. Undo works from
  the operation response, analysis from the activity log, and finding an original is search's job
  (#60).
- **Deleting a task never returns a capture to the Inbox**, whatever it was made from or had added
  to it.
- **"Add to a task" pastes the capture's full text by default**, so losing context takes a
  deliberate deletion rather than a lapse while summarising.
- **Finished and irrelevant tasks are `complete` and `drop`**, which D31 already defines. Deletion
  is for removing data, not for finishing work.
- **One reversal pattern: the response is replayed, and there is no operation token** [D98]. The
  response names everything a reversal needs, so undo is an ordinary request made with ids the
  caller already holds: nothing is stored and nothing expires server-side. `deletion_token` keeps
  its own narrower job of matching a restore to its delete [D83]. A toast in the moment, state
  recovery after. Text editing is the only genuinely irreversible operation and stays so in v0.1.
- **Processed is not a waiting room and not the trash**, and dismissing is not deleting (section 5).
  Clearing Processed is a bulk delete to the trash, optionally age-filtered, rather than a second
  way to destroy things.

### Deliberately not in this document

- **Captures and tasks as documents**: a title with markdown content, an attachments section, and
  fields such as tags, priority and effort, in the shape Linear or GitHub Projects use. Deferred
  until the flow is settled, and it needs its own decision rows, because **tags and priority are
  current non-goals** (D02, D33) and D77 rejects a numeric priority outright on the grounds that
  collapsing importance, urgency and order into one score adds a decision to every task. Reviving
  them is a change to settled decisions, not an extension of this one. Two notes for when it is
  taken up: the research is silent on effort estimation, and Barkley's time-blindness finding is a
  reason to be careful about asking for estimates at all; and markdown content would reopen the
  question this document answered about where text lives, since a rich task body is a more
  inviting place to paste a capture wholesale than a plain description is.

Files and link previews stay in v0.2 (#36).
