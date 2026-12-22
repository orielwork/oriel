# Rebuilding the capture-to-done flow

A proposal, not a decision. Nothing here is settled until it has a row in
`decisions.md` or `frontend-decisions.md`. Written 2026-12-22, revised twice the same day
after review, for the cycle after the current web slices.

**Revision history, because the model moved twice and both moves matter:**

- **First draft** had two relations: a task's *source* capture (`tasks.item_id`) and a capture
  attached as *material*. Review found the states were not a closed set of permutations, and
  that source was a second mechanism doing the job attachment already does. Source was dropped.
- **Second draft** made attachment many-to-many and claimed that was what closed the states.
  **That claim was wrong.** Closure came from dropping source; the permutation table has the
  identical shape with a single pointer. Review also found that many-to-many invites reuse,
  and reuse is the seed of the knowledge base this whole document exists to avoid. **A capture
  now attaches to at most one task.**

## 1. How to read this

Sections 2 to 5 are the argument and the model, and section 5 is the closed state machine.
Section 6 is names, 7 is the flow with the diagrams redrawn, 8 answers questions directly, 9
is subtasks, 10 and 11 are additions and removals. Section 12 walks scenarios, 13 is the rules
and edge cases, 14 is the cost and order, 15 is what I still need from you.

If you read only two sections, read 5 and 11.

## 2. The test

Every part of the flow has to answer two questions:

1. **Which research finding does this serve?** `docs/research.md` lists ten findings and seven
   design rules. A feature that serves none of them is a feature we inherited from somewhere
   else, and inherited features are the ones that feel wrong without anyone being able to say
   why.
2. **Would we build it this way if we started from the finding?** This is the harder question,
   and it is the one that caught everything below.

Applying that test is what produced this document. It is worth saying plainly what it found:
**Capture, Plan, Execute and Close each trace back to a research row. Process does not.**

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
capture becomes a receipt that you may keep attached to the work.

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
pointer: a capture that produced a task is simply attached to it.

### Why one task and not many

This is the correction from the second draft, and the reasoning is worth keeping because it is
the clearest statement of what separates Oriel from a knowledge base.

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
attach one capture to two tasks is usually a symptom of not splitting the capture**, which is
what processing is for. The constraint turns into a useful prompt rather than a limitation.

And when a fact genuinely does serve two tasks, there is an escape hatch that costs a
deliberate act: **write it on the second task**, which creates a second capture, born attached.
One copy per piece of work, made on purpose. No linking, no library. Two captures the user
chose to create is a different thing from one text the system stored twice, which is what D61
was about.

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

## 5. Capture states, closed

Every permutation is listed, and the ones that cannot occur say why.

### The two pieces of state

- **`outcome`**: `null`, `task`, `material` or `dismissed`. `null` exactly when `processed_at`
  is `null`. This is **what you decided when you processed it**.
- **`task_id`**: null, or the one task this capture is attached to. This is **current state**,
  and it can change after processing.

Keeping these separate is the fix. The first draft tried to carry a historical decision and a
live relation in one field, and that is where the gaps were.

### Every permutation

| `outcome` | `task_id` | Valid | What it means |
| --- | --- | --- | --- |
| `null` | null | **Yes** | Unprocessed. In **Inbox** if inside the window, **Older** if not. |
| `null` | set | **Impossible** | Attaching an unprocessed capture processes it. See transition T2. |
| `task` | null | **Yes** | It produced work, and you did not keep the text. The task stands on its own. |
| `task` | set | **Yes** | It produced work and is kept as material on it. The default when processing makes one task. |
| `material` | set | **Yes** | It produced no task; it is context for that task. |
| `material` | null | **Yes** | It was context, and its task was purged, or you detached it. Shown in Processed as unattached, with attach, reopen and delete offered. **Nothing silently disappears.** |
| `dismissed` | null | **Yes** | Noise. Kept as a receipt, not deleted. |
| `dismissed` | set | **Impossible** | Attaching is not offered on a dismissed capture. Reopen it first. See T6. |

Six valid states, two structurally impossible. That is the closed set, and note that it has the
same shape it had with a join table: **closure came from dropping source, not from the
cardinality.**

### Every transition

| | From | Action | To | Rule |
| --- | --- | --- | --- | --- |
| T1 | `null` | process | `task`, `material` or `dismissed` | The only way out of unprocessed. Sets `processed_at`. |
| T2 | `null` | attach to a task | `material`, attached | A shortcut for "process as material". One action, not two. |
| T3 | `task` or `material`, unattached | attach | unchanged, `task_id` set | Available any time, from the capture or from the task. |
| T4 | `task` or `material`, attached | detach | unchanged, `task_id` null | **`outcome` does not change.** The result is a valid state, see above. |
| T5 | `task` or `material`, attached | move to another task | unchanged, `task_id` changes | Detach plus attach in one step, so a mis-filed note is one action to fix. |
| T6 | `dismissed` | attach | **rejected, 409** | Changing your mind about a dismissal goes through reopen. One route, not two. |
| T7 | `task` | dismiss | **rejected, 409** | It produced work. Reopen it if the work was a mistake. |
| T8 | `material`, attached | dismiss | **rejected, 409** | Detach first. A capture in use is not noise. |
| T9 | `material`, unattached | dismiss | `dismissed` | Legal: the work is gone and you have judged the text noise. |
| T10 | any processed | reopen | `null`, detached | Returns it to the Inbox. The way to change your mind. |

The design rule under all of this: **`outcome` is only ever set by processing and cleared by
reopen.** Attach, detach and move never rewrite it. That single rule is what keeps the
permutation table from growing.

### The four views

- **Inbox:** `outcome` is null, created inside `archive_after_days`. The only place you work.
  Oldest first (D76).
- **Older:** `outcome` is null, created before that. Same actions, out of the way.
- **Processed:** `outcome` is not null. Newest first.
- **Deleted:** tombstones (#58, #69).

**Inbox is oldest first because it is a queue you drain. Processed is newest first because it
is an undo stack.** Worth writing down as a decision rather than letting it look like an
inconsistency.

Processed exists for **undo and trust**, not browsing. You process fast, and you need to find
the one you mis-tapped twenty minutes ago after the toast has gone. Its value as a reading
list is near zero: no badge, no promotion in the sidebar, no count anywhere. Each row shows
its outcome and the task it is attached to, because "dismissed" versus "made a task" is
exactly what you are scanning for.

## 6. Names

| Now | Proposed | Why | Confidence |
| --- | --- | --- | --- |
| item | **capture** | "Item" is a noun with no content. "Capture" says what it is, and the verb and the noun agree, which matters when capture is the headline act. Runner-up was "note", rejected because it collides with notes-on-a-task. | High |
| inbox | **inbox** | Universally understood, and it is literally a queue of incoming things. | High |
| archive | **Older** (unprocessed) and **Processed** (dealt with) | One misnamed view splits into two correctly named ones. "Older" is deliberately boring: it should not attract you. "Stale" would be a judgement and design rule 5 forbids that. | High |
| reference | *removed* | See section 11. | High |
| (new) | **material** | A capture attached to a task because the work needs it. Both the outcome and the user-facing noun, so there is one word. | High |
| discarded | **dismissed** | "Discard" sounds like deletion and we have real deletion. "Dismiss" is a judgement: I looked at this and it does not matter. | Medium |
| done now | **already done** | And it stops being a capture outcome. See section 11. | Medium |
| sweep | **process** | "Sweep" is a colloquialism that looks familiar. The verb is process, so the ritual is processing. | Medium |
| trigger | **when** in the UI, **cue** in the docs | "Cue" is the research's own word. "Trigger" carries other connotations for this audience. | Medium |
| next action | **next action** | Concrete, and it matches design rule 2 exactly. Keep, and see section 9 on what happens to it if subtasks arrive. | High |
| triage | *define or cut* | A placeholder in `web.md` with no stated behaviour. I think it meant bulk-planning the backlog, which belongs inside Backlog as a mode, not as a word nobody can define. | High |
| backlog | **backlog** | Standard, and the task equivalent of Older. Keep. | High |
| attachments (v0.2, #36) | **files** | Plain, and it stops overlapping "material". | Medium |

The word "reference" retires completely. The v0.2 feature is files; the thing a task needs is
material.

## 7. The flow

The previous draft had one diagram that mixed stages, object states and relations into a
single graph, which is why it did not read. Here are three smaller ones, each showing one
thing.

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

The states from section 5, and nothing else. Note that **no arrow turns a task into
material**: a task is never material, only a capture is.

```mermaid
stateDiagram-v2
  [*] --> Unprocessed: captured
  Unprocessed --> Task: process into a task
  Unprocessed --> Material: attach to a task
  Unprocessed --> Dismissed: dismiss
  Task --> Unprocessed: reopen
  Material --> Unprocessed: reopen
  Dismissed --> Unprocessed: reopen
  Material --> Dismissed: dismiss, once unattached
  note right of Task
    Attached or not.
    Attaching never changes
    the outcome.
  end note
```

### What a task is made of

```mermaid
flowchart TB
  subgraph TASK[A task, in any status: open, done or dropped]
    TITLE[title]
    NA[next action, required]
    CUE[cue: when and where, optional]
    PLAN[planned_for + rank, set by Plan]
    MAT[material: zero or more captures]
  end
  SESS[A session runs on the next action<br/>and shows the material] --- TASK
```

**Capture.** Unchanged, and it must stay unchanged: seconds, no decisions, design rule 1. The
only addition is that a note written on a task is also a capture, born attached.

**Process.** Four actions, three stored outcomes.

| Action | What it creates | Capture `outcome` | Attached? |
| --- | --- | --- | --- |
| Make a task | One or more open tasks, each with a required next action | `task` | Yes by default when it makes **one** task; you pick which one, or none, when it makes several |
| Already done | One task, created with `status = done` and `completed_at` set | `task` | Yes by default |
| Add to a task | Nothing. Attaches to a task you pick | `material` | Yes, by definition |
| Dismiss | Nothing | `dismissed` | No |

"Already done" is not a state a capture can be in. It is a task created complete. That is why
the state table has three outcomes and the UI has four actions.

**On attach-by-default:** processing should be fast, so asking "keep the note?" on every
capture is a decision per capture, and the sweep is where people quit. So it attaches by
default when there is one task to attach to. When processing makes several tasks there is no
non-arbitrary default, so you pick, and that prompt is useful: being unsure which task needs
the note is the signal that the capture should have been split.

## 8. Your questions, answered

### "The diagram shows open tasks having their capture used as material. Is that the capture or the task itself?"

**The capture, never the task.** A task is not material and cannot be attached to anything.
That arrow was badly drawn and is gone; the capture state diagram above has no arrow from a
task at all, because a task is not part of a capture's state machine.

### "Material only seems to apply to open tasks. Completed tasks don't lead to that."

That was the diagram's fault, not the model's. **Material applies to a task in any status:
open, done or dropped.** Nothing detaches when a task is completed, and you can attach to a
done task (useful when you need the receipt for something you finished). The third diagram
above says "in any status" explicitly for this reason.

### "What is a plan? Does it require subtasks?"

**No, and the confusion is my fault for compressing it into a node label.**

Plan is the stage where you decide *when* you will do a task, not *how*. It writes three things
and nothing else:

| Field | Means |
| --- | --- |
| `planned_for` | The day you chose to do it. A future date is a snooze. Separate from `deadline`, which the outside world sets (D30). |
| `rank` | Where it sits in that day's order. Execution order, not priority (D75, D77). |
| `trigger`, to be renamed cue | The optional "when X, I'll do Y" if-then. This is the d ≈ 0.99 mechanism. |

That is the whole stage. It is deliberately separate from processing because design rule 3
says so: planning is a separate, deliberate step, and the deadline is never the same thing as
the planned day. Subtasks are not involved and are not required.

### "How is material connected to a session? Can the user just read it while working?"

**Yes, that is exactly it, and there is no more to it than that.** A session is a run at one
task's next action, so the session screen shows that task's material inline. Nothing is
recorded about reading it, material is not owned by a session, and there is no per-session
material.

The reason it matters is the one thing in the research that frames the whole product: Barkley's
point of performance. Help has to **arrive as an external cue at the moment of performance**
rather than sit somewhere you would have to remember to go and look. A tax reference filed in
a list you must navigate to has failed that test. The same reference sitting on the screen
while the timer runs has passed it. That single sentence is the entire justification for
material existing.

### "Does many-to-many reopen the knowledge-base problem?"

Yes, and that is why it is gone. Section 4 is the full argument, and the short form is that
many-to-many invites reuse, reuse is how a library starts, and the use case I offered for it
was literally a reusable fact. One capture to one task makes it a structural guarantee rather
than a discipline: nothing can accumulate as a shared resource, because there is nowhere to
put it.

I should also own that my third reason for many-to-many, that it was what closed the states,
was simply wrong. The permutation table has the same shape either way.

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
| Procrastivity, the Ramsay source already cited in `research.md` | **Against, and specifically.** That source is about avoidance that looks like productivity. Breaking a task into twelve subtasks is the clearest example of it: it feels like progress and is not. |

So: justified, with a real and cited hazard. The hazard is not subtasks, it is **decomposition
as an upfront ritual**. A checklist you build before starting is procrastivity. A next step you
discover as you go is the evidence working for you.

### The shape I would build, when we build it

**A task has an ordered list of steps, and the next action is the first incomplete step.**

This is your own instinct ("maybe the first step could just be a first subtask") and I think it
is right, for three reasons:

1. It adds no concept. `next_action` stops being a separate field and becomes a read of the
   first incomplete step, so there is one thing where there would otherwise be two.
2. A task with exactly one step is precisely a task as it exists today, so it is a migration
   rather than a redesign.
3. Completing a step **advances the next action automatically**, which is feedback during work
   and granular progress in one move, serving two research rows at once.

The guardrails that keep it on the right side of the hazard: steps are added as you go rather
than demanded upfront, the form never asks you to enumerate, and nothing in the UI rewards a
longer list.

### My recommendation: not this cycle, and nothing here blocks it

This cycle is already a rename, a state machine and four views. Adding subtasks on top is how a
cycle stops shipping. Defer it, with one guarantee in hand: because `next_action` is a required
non-blank text field today, turning it into "the first step" later is a data migration and
nothing more. No decision in this proposal needs revisiting.

The honest counter-argument, which you may prefer: we are already touching the task table and
rewriting the spec, so bundling subtasks pays one migration instead of two. That is defensible.
I would still split them, because the state machine in section 5 is the part that needs careful
review and I would rather it not share a pull request with a second new concept.

## 10. What gets added

**1. The Processed view.** Newest first, each row showing its outcome and what it is attached
to, reopen available, not promoted. This is what stops processed captures disappearing.

**2. Material.** One nullable `captures.task_id`, an "add to a task" processing action, attach,
detach and move from both sides, and a material list on the task and in the session.

**3. Notes on a task.** Which is just material created in place: a capture with source `task`,
born processed and attached. No new storage.

**4. A quiet day progress readout, always visible.** The monitoring row is marked Strong and is
unusually specific: *how often* you monitor drives the effect. Stats being a screen you
navigate to means you monitor rarely, so the day's progress belongs in the shell: "3 of 7
done", and perhaps focus time.

This sits against F11, which allows a count on Inbox "and on no other row", to avoid a score.
The resolution is worth writing down: **"3 of 7 today" is monitoring; "5 day streak" is a
score.** The research backs the first strongly and the second weakly, and design rule 7 says
weak evidence is never structural. So: a readout, no streaks, no celebration, quiet type.

**5. The plan form writes the if-then sentence.** Today `trigger` is an optional free-text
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

**2. Done now as a capture outcome.** It becomes a task created and immediately completed.

One word in your original proposal: you said "a shortcut to make a task and delete it."
**Complete it, do not delete it.** A delete tombstones the row and takes it out of the day's
record, reproducing the disappearing act you objected to. Removing it outright is also the
weaker option: a thing you have already done would need a title and a next action before you
could close it, which is two decisions to record an act that needed none.

**3. The Archive view as currently defined.** It splits into Older and Processed.

**4. `tasks.item_id`, the source pointer.** Replaced by the one relation.

**5. `next_action` defaulting to the title on direct create (D28).** It lets a task exist with
no actual first step, hollowing out the best-evidenced feature in the product. Design rule 1's
no-decisions requirement covers capture, not task creation.

**6. `POST /v1/review`.** It records an activity event, `review` has no `daily_stats` column
(D80), and v0.1 has no review flow (a stated non-goal). An endpoint with no observable effect
should arrive with the flow it serves.

**7. `POST /v1/sweep`, replaced by derivation.** The server already knows: a day with at least
one `item_processed` event is a day you processed your inbox. Deriving it removes an endpoint,
removes a thing to forget, and makes the record impossible to game. A day when the inbox was
already empty shows as not processed, which I think is correct: there was nothing to process.

## 12. Walkthroughs

**A. The morning sweep.** Seven captures. "Dentist said 6 months, night guard ready, 0244..."
makes two tasks, so you are asked which keeps the note and you pick "Book the follow-up". A
newsletter link is dismissed and sits in Processed. "Tax reference GB4471" is added to the
existing "File the tax return" task, giving it `outcome = material`. "Reply to Ama" is replied
to on the spot and becomes a task created complete, attached by default. Three remain and are
planned for today.

**B. A resource arrives for a task in flight.** Mid-session on "File the tax return" you find
the portal URL and write it on the task. It becomes a capture, born attached, on screen for the
rest of the session. No inbox round trip.

**C. The same resource arrives on your phone.** You capture it. Next morning it is in the Inbox
and you attach it to the task, which is T2: one action, processed as material by doing it.

**D. The note is on the wrong task.** You attached the portal URL to "Claim the rebate" by
mistake. Move it (T5), one action, no detach-then-attach dance.

**E. Two weeks away.** Two hundred captures. The Inbox holds the last fourteen days and the
badge counts only those; the rest sit in Older, uncounted, because a badge reading 200 is what
makes people abandon the system. Nothing is overdue and nothing reset.

**F. A mis-tap.** You process a capture into a task and immediately realise it should have been
material. The toast offers undo, which reverses the whole operation including the task. An hour
later the toast is gone, so you find it in Processed, newest first, and reopen it (T10).

**G. A task is deleted and its material survives.** You delete "Claim the rebate". Its material
is not deleted with it: once the task is purged, the capture reads as unattached material in
Processed, where you can attach it elsewhere, dismiss it (T9) or delete it.

**H. A session with an interruption.** A colleague interrupts; you log it with a note, which
becomes an unprocessed capture in the Inbox, and resume. You end without completing, so the
task stays open. The day's readout moves on focus time, not completion, which is the
delay-aversion row: feedback during the work.

**I. The close.** Three of four done. You carry one to Thursday, the rest return to the backlog
with their day, order and cue cleared. The snapshot is recorded. Nothing is marked late.

## 13. Rules and edge cases

| Case | Proposed rule |
| --- | --- |
| **Undo versus reopen** | Two operations. **Undo** is offered in the moment, requires the operation token the process response returned (the D83 pattern), and reverses everything including the tasks created. **Reopen** (T10) is available any time from Processed, clears the outcome and detaches, and leaves any created tasks alone. |
| **Reopening a capture whose task is alive** | Allowed, and the UI names the consequence ("this made a task, it will stay"). Informed beats forbidden. |
| **Deleting a capture that is a task's material** | The task is unaffected and shows one less material while the capture is deleted. Restore brings it back. This is why material is a link and never a copy. |
| **Deleting a task that has material** | The material survives as captures. **No cascade**, even now that the relation is one-to-one: deleting a task often means "I am not doing this", and the information may still matter. A delete should remove the one thing you aimed it at, never your text as a side effect. |
| **Purging** | Purging either side clears the link. `tasks.item_id` is gone, so D63's rule about nulling it is replaced by nulling `captures.task_id` when a task is purged. |
| **Attaching an unprocessed capture** | Processes it as material in one action (T2), rather than two steps. |
| **Attaching a dismissed capture** | Rejected, 409 (T6). Reopen first. One route for changing your mind. |
| **Dismissing an attached capture** | Rejected, 409 (T8). Detach first. |
| **Attaching a capture that is already attached** | Not an error: it is a move (T5), and it replaces the old task. |
| **Material with no task** | A valid, visible state. Shown in Processed as unattached with attach, reopen and delete offered. Never cleaned up automatically. |
| **Material on a done or dropped task** | Allowed, nothing detaches on completion. Material stays with a task through its whole life, in any status. |
| **A task is never material** | Only captures attach. Tasks do not attach to tasks, and that stays true when subtasks arrive, since steps belong to a task rather than attaching to it. |
| **Payloads on material** | Expire on schedule (D85). The text persists, the raw collector JSON does not. The privacy promise is about other people's data, and attaching does not change that. |
| **Processed captures and purge** | They are **not** auto-purged. Purging them would need a setting and a background promise, to save a few thousand rows of short text a year for one user. They stay until deleted. |
| **A capture whose text is only a URL** | Already handled by D73's `links` parsing. Unchanged. |
| **A collector capture arriving mid-session** | Lands in the Inbox silently. Nothing interrupts a session except you. |
| **A task note appearing in Processed** | It does. I considered special-casing source `task` out of the view and decided against it: fewer rules beats a tidier list, and Processed is a search target rather than a reading list. |
| **The Inbox badge** | Counts the Inbox only, never Older. With #61's decision it reads `50+` until paged through, which stays true. |
| **An empty-inbox day** | Shows as not processed, because nothing was processed. Section 11, item 7. |

## 14. What it costs, and in what order

Smaller than it looks, because v0.1 is unreleased, there are no deployed clients (D72 says so
explicitly) and the database is one local SQLite file. The one-to-one relation also makes it
cheaper than the second draft: one nullable column instead of a join table.

**Docs.** New rows in the Changes sections, never edits to existing rows:

- `decisions.md`: replacing D24 (outcomes), D25 and D27 (one capture, several tasks, and direct
  tasks, both restated against the one relation), D26 and D65 (archive), D28 (the next-action
  default), D62 and D80 (sweep derived, review removed), D63 (the purge rule), D68 (undo versus
  reopen), D76 (the two list orders), D82 (the `outcome` column's values), plus new rows for
  material, for the closed state machine in section 5, and for capture persistence.
- `frontend-decisions.md`: replacing F11 (the view list and the progress readout) and adding one
  for the if-then form.
- `spec/v0.1.md`: sections 1, 2, 4 (the items table, its rename, `captures.task_id`, and
  dropping `tasks.item_id`), 5 (the state machine, which section 5 here can be lifted into), 6
  (routes).
- `spec/web.md` and the Status section.

**Code.** The item state machine in `packages/core`; in `packages/db` the rename, the outcome
enum, `captures.task_id` and dropping `tasks.item_id`, in one migration; routes, schemas and a
regenerated `openapi.json` in `packages/api`; the Inbox screen and its Archive view in
`apps/web`.

**Data.** Two outcome values to map and `tasks.item_id` to migrate into `captures.task_id`, on
one user's local file.

**Order.** Before #69 (Deleted) and #70 (capture offering an item or a task), since both touch
processing and the capture views, and before the release (#33). The current Inbox slice (#66)
is the only work partly redone, and it is recent and small.

1. The decision rows and the spec, in one PR. Nothing builds until the names and section 5 are
   settled.
2. Core and db: the rename, the outcome enum, the relation, the migration.
3. API: the four processing actions, the Processed view, attach, detach and move, the sweep and
   review removals.
4. Web: the four views, material on a task and in a session, the if-then form, the progress
   readout.
5. Then #70 and #69 on the new foundation.

Subtasks are a later cycle, on the shape in section 9.

## 15. What I need from you

Four calls, in the order they block work:

1. **"Capture" as the replacement for "item".** It touches every table, route and screen, so it
   is the one rename that is expensive to change your mind about later.
2. **Section 5 as written.** Specifically the rule that `outcome` is only set by processing and
   cleared by reopen, which is what keeps the permutation table small, and the three 409s (T6,
   T7, T8) it implies. If you would rather attach and detach could re-decide an outcome, the
   table grows and I would want to rework it rather than bolt it on.
3. **Attach-by-default when processing makes one task.** It is the most visible behaviour in the
   sweep. The alternative is a cleaner task list and occasionally losing a detail you needed.
4. **The two removals you did not ask for:** the `next_action` default (D28), and the sweep and
   review endpoints. Each is defensible to keep. I think each is dead weight.

And one scoping call that does not block anything: **subtasks this cycle or the next.** Section
9 recommends the next, with the shape named so nothing here has to be revisited.

Files and link previews stay in v0.2 (#36).
