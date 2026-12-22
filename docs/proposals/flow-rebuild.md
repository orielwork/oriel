# Rebuilding the capture-to-done flow

A proposal, not a decision. Nothing here is settled until it has a row in
`decisions.md` or `frontend-decisions.md`. Written 2026-12-22, revised the same day after
review, for the cycle after the current web slices.

**What changed in the revision:** the first draft had two relations, a task's *source* capture
and a capture attached as *material*. Review found the states were not a closed set of
permutations, and that source was a second mechanism doing a job attachment already does.
Source is gone. There is now one relation, it is many-to-many, and section 5 enumerates every
permutation and every transition.

## 1. How to read this

Sections 2 to 5 are the argument and the model, and section 5 is the closed state machine.
Sections 6 to 10 are the concrete proposal: names, the flow, direct answers, additions and
removals. Section 11 walks real scenarios, 12 is the rules and edge cases, 13 is the cost and
order, 14 is what I still need from you.

If you read only two sections, read 5 and 10.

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

And **one relation**, many-to-many:

> A capture can be attached to any number of tasks. A task can have any number of captures
> attached. An attached capture is called that task's **material**.

That is the whole relational model. `tasks.item_id` is dropped. There is no separate "source"
pointer, and section 10 of your questions explains why that was the right call.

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

### Why attachment is many-to-many

Three reasons, and the first is the one that forced it:

1. **One capture can produce several tasks.** "Dentist said 6 months, night guard ready,
   0244..." makes two tasks, and the phone number is material for one of them or both. A
   single nullable pointer cannot express that, which is what made the first draft need a
   second relation.
2. **One piece of information can serve several tasks.** A tax reference number is material
   for "File the return" and for "Claim the rebate".
3. **It makes the states close.** With one relation, a capture's state is `outcome` plus an
   attachment count, and section 5 enumerates the result exhaustively.

## 5. Capture states, closed

This is the section the review asked for. Every permutation is listed, and the ones that
cannot occur say why.

### The two pieces of state

- **`outcome`**: `null`, `task`, `material` or `dismissed`. `null` exactly when `processed_at`
  is `null`. This is **what you decided when you processed it**.
- **attachments**: the set of tasks this capture is attached to, zero or more. This is
  **current state**, and it can change after processing.

Keeping these separate is the fix. The first draft tried to carry a historical decision and a
live relation in one field, and that is where the gaps were.

### Every permutation

| `outcome` | attachments | Valid | What it means |
| --- | --- | --- | --- |
| `null` | zero | **Yes** | Unprocessed. In **Inbox** if inside the window, **Older** if not. |
| `null` | one or more | **Impossible** | Attaching an unprocessed capture processes it. See transition T2. |
| `task` | zero | **Yes** | It produced work, and you did not keep the text. The tasks stand on their own. |
| `task` | one or more | **Yes** | It produced work and the text is material for some of that work. This is the default after processing into a task. |
| `material` | one or more | **Yes** | It produced no task; it is context for the tasks it is attached to. |
| `material` | zero | **Yes** | It was context, and everything it was attached to has been purged, or you detached it. Shown in Processed as unattached, with attach, reopen and delete offered. **Nothing silently disappears.** |
| `dismissed` | zero | **Yes** | Noise. Kept as a receipt, not deleted. |
| `dismissed` | one or more | **Impossible** | Attaching is not offered on a dismissed capture. Reopen it first. See transition T6. |

Six valid states, two structurally impossible. That is the closed set.

### Every transition

| | From | Action | To | Rule |
| --- | --- | --- | --- | --- |
| T1 | `null` | process | `task`, `material` or `dismissed` | The only way out of unprocessed. Sets `processed_at`. |
| T2 | `null` | attach to a task | `material`, attached | A shortcut for "process as material". One action, not two. |
| T3 | `task` or `material` | attach | unchanged, attachments +1 | Available any time, from the capture or from the task. |
| T4 | `task` or `material` | detach | unchanged, attachments -1 | **`outcome` does not change.** Detaching the last task leaves a valid state, see the table above. |
| T5 | any processed | reopen | `null`, all attachments removed | Returns it to the Inbox. The way to change your mind. |
| T6 | `dismissed` | attach | **rejected, 409** | Changing your mind about a dismissal goes through reopen. One route, not two. |
| T7 | `task` | dismiss | **rejected, 409** | It produced work. Reopen it if the work was a mistake. |
| T8 | `material` with attachments | dismiss | **rejected, 409** | Detach first. A capture in use is not noise. |
| T9 | `material` with zero attachments | dismiss | `dismissed` | Legal: the work is gone and you have judged the text noise. |

The design rule under all of this: **`outcome` is only ever set by processing and cleared by
reopen.** Attach and detach never rewrite it. That single rule is what keeps the permutation
table from growing.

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
its outcome and its attachment count, because "dismissed" versus "made two tasks" is exactly
what you are scanning for.

## 6. Names

| Now | Proposed | Why | Confidence |
| --- | --- | --- | --- |
| item | **capture** | "Item" is a noun with no content. "Capture" says what it is, and the verb and the noun agree, which matters when capture is the headline act. Runner-up was "note", rejected because it collides with notes-on-a-task. | High |
| inbox | **inbox** | Universally understood, and it is literally a queue of incoming things. | High |
| archive | **Older** (unprocessed) and **Processed** (dealt with) | One misnamed view splits into two correctly named ones. "Older" is deliberately boring: it should not attract you. "Stale" would be a judgement and design rule 5 forbids that. | High |
| reference | *removed* | See section 10. | High |
| (new) | **material** | A capture attached to a task because the work needs it. Both the outcome and the user-facing noun, so there is one word. | High |
| discarded | **dismissed** | "Discard" sounds like deletion and we have real deletion. "Dismiss" is a judgement: I looked at this and it does not matter. | Medium |
| done now | **already done** | And it stops being a capture outcome. See section 10. | Medium |
| sweep | **process** | "Sweep" is a colloquialism that looks familiar. The verb is process, so the ritual is processing. | Medium |
| trigger | **when** in the UI, **cue** in the docs | "Cue" is the research's own word. "Trigger" carries other connotations for this audience. | Medium |
| next action | **next action** | Concrete, and it matches design rule 2 exactly. Keep. | High |
| triage | *define or cut* | A placeholder in `web.md` with no stated behaviour. I think it meant bulk-planning the backlog, which belongs inside Backlog as a mode, not as a word nobody can define. | High |
| backlog | **backlog** | Standard, and the task equivalent of Older. Keep. | High |
| attachments (v0.2, #36) | **files** | Plain, and it stops overlapping "material". | Medium |

The word "reference" retires completely. The v0.2 feature is files; the thing a task needs is
material. Using one word for both will cause a bad conversation later.

## 7. The flow

```mermaid
flowchart LR
  CAP[Capture<br/>anytime, no decisions] --> IN[Inbox]
  IN -->|past the window| OLD[Older]
  IN --> PR{Process}
  OLD --> PR
  PR -->|a thing to do| T[Task, open]
  PR -->|already done| TD[Task, complete]
  PR -->|context for work| M[Material on a task]
  PR -->|noise| D[Dismissed]
  T --> PL[Plan: a day, an order, a cue]
  PL --> EX[Session on the next action]
  EX --> CL[Close the day]
  CL -->|carried or returned| PL
  EX -.->|interruption| CAP
  M -.->|at the point of performance| EX
  T -.->|keeps its capture as material| M
```

**Capture.** Unchanged, and it must stay unchanged: seconds, no decisions, design rule 1. The
only addition is that a note written on a task is also a capture, born attached.

**Process.** Four actions, three stored outcomes.

| Action | What it creates | Capture `outcome` | Attached by default? | Serves |
| --- | --- | --- | --- | --- |
| Make a task | One or more open tasks, each with a required next action | `task` | **Yes**, to every task it made | Zeigarnik, if-then plans |
| Already done | One task, created with `status = done` and `completed_at` set | `task` | Yes | Monitoring, recording progress |
| Add to a task | Nothing. Attaches to a task you pick | `material` | Yes, by definition | Point of performance (Barkley) |
| Dismiss | Nothing | `dismissed` | No | Zeigarnik, honestly |

"Already done" is not a state a capture can be in. It is a task created complete. That is the
whole point of the change, and it is why the state table has three outcomes and the UI has
four actions.

**On the attach-by-default:** processing should be fast, so asking "keep the note?" on every
capture is a decision per capture and the sweep is where people quit. Attaching by default
with a one-tap "do not keep" in the processing UI is the right asymmetry, because losing a
phone number at the point of performance is a worse failure than a slightly noisy task. The
noise is handled by presentation: material is collapsed on the task by default and expands in
a session.

**Plan.** Unchanged in substance, with one change in shape: the form writes the if-then
sentence. See section 9.

**Execute.** Unchanged, except that a session shows the task's material.

**Close.** Unchanged.

## 8. Your questions, answered

### "What happens to things dismissed, and things marked done, when processing?"

**Dismissed:** `processed_at` and `outcome = dismissed` are set. Nothing else happens. It is
**not deleted**, it appears in Processed, and it can be reopened or deleted from there. An
`item_processed` activity event records the outcome, so "how much of my inbox is noise" stays
answerable even though the capture itself carries no count.

**Already done:** a task is created with `status = done` and `completed_at` set, the capture
gets `outcome = task` and is attached to it. The task appears in the Done view and counts in
`tasks_completed`, which is the entire reason for the change: today a `done_now` is recorded
nowhere you can see.

Neither one deletes anything. Deleting is always a separate, deliberate act.

### "What happens to a task if its material or source is deleted?"

Source no longer exists, so this is one question now. **Deleting a capture never affects a
task's existence.** The task keeps its title, next action, plan and sessions.

The mechanics fall out of the existing soft-delete rules and need no cascade of their own:

| Event | Effect on the attachment | Effect on the other side |
| --- | --- | --- |
| Capture soft-deleted | Link stays; the capture is hidden, so the task shows one less material | Task unaffected |
| Capture restored | The material reappears on the task | Task unaffected |
| Capture purged | Link row removed | Task unaffected |
| Task soft-deleted | Link stays; the task is hidden, so the capture reads as unattached | Capture unaffected, stays in Processed |
| Task restored | Its material reappears | Capture unaffected |
| Task purged | Link rows removed | Captures survive, now with fewer attachments |

The important consequence: **deleting a task does not delete its material.** A capture is your
text, not the task's property, and it may be attached to other tasks. This reverses what the
first draft said, and the reason is many-to-many: a cascade that was safe with one pointer is
not safe with several.

### "Can I make an existing capture material?"

Yes, any time, and from either side: from the capture in Inbox, Older or Processed, or from
the task's material list. Attaching an *unprocessed* capture processes it as material in one
action (T2) rather than making you process it and then attach it.

### "Can I make a source capture material?"

The question dissolves, which is the best evidence that dropping source was right. There is
one relation. A capture that produced a task is attached to it by default, and that attachment
*is* what the first draft called source.

### "Can I have a task with no capture?"

Yes. D27 stands: tasks can be created directly, and a direct task simply has zero attachments.
A task made from a capture where you chose "do not keep" also has zero. Nothing in the model
requires a task to have material, and the material list is empty in the normal direct-task
case.

### "Why not all material and no sources? Is there a strong reason to have captures be sources?"

**No, and you were right.** I went looking for one and could not defend it.

Source gave exactly one thing attachment does not: it distinguished "this capture *created*
that task" from "this capture is *attached to* that task". Three reasons that is not worth a
second relation:

1. **The creation fact is already recorded.** `activity_events` writes `item_processed` with
   `count` (D82) and a `task_created` event per task. History has it.
2. **In practice the two coincide.** With attach-by-default, a capture that made a task is
   attached to it, so the attachment reads as provenance for free.
3. **It was the thing breaking closure.** Two relations meant a capture could be source of one
   task and material of another, and I had no principled answer for what its outcome should
   then be. One relation makes the permutation table finite and small.

You also spotted the one real cost yourself: *"we lose the ability to know the item is
processed and that means we would effectively dismiss it."* Exactly right, and it is why
`outcome` survives as a stored field rather than being derived from the links. **Attachment is
current state; outcome is the decision you made.** A capture that made a task and whose text
you did not keep has `outcome = task` and zero attachments, and that is a different, visible
thing from `dismissed`.

### "Do materials get dismissed as well?"

Not while they are in use. Dismissal means "I judged this to be noise", and a capture attached
to live work is not noise, so T8 rejects it with a 409 and the UI offers detach instead.

Once a material capture has no attachments, whether because you detached it or because its
tasks were purged, dismissing it is legal (T9). It never happens automatically: an unattached
material capture sits in Processed with attach, reopen and delete offered, and waits for you.

## 9. What gets added

**1. The Processed view.** Newest first, each row showing its outcome and attachment count,
reopen available, not promoted. This is what stops processed captures disappearing.

**2. Material.** One join table, an "add to a task" processing action, attach and detach from
both sides, and a material list on the task and in the session.

**3. Notes on a task.** Which is just material created in place: a capture with source `task`,
born processed and attached. No new storage.

**4. A quiet day progress readout, always visible.** The monitoring row is marked Strong and
is unusually specific: *how often* you monitor drives the effect. Stats being a screen you
navigate to means you monitor rarely, so the day's progress belongs in the shell: "3 of 7
done", and perhaps focus time.

This sits against F11, which allows a count on Inbox "and on no other row", to avoid a score.
The tension resolves cleanly and the resolution is worth writing down: **"3 of 7 today" is
monitoring; "5 day streak" is a score.** The research backs the first strongly and the second
weakly, and design rule 7 says weak evidence is never structural. So: a progress readout, no
streaks, no celebration, quiet type.

**5. The plan form writes the if-then sentence.** Today `trigger` is an optional free-text
field. The finding behind it carries the largest effect the research quotes (roughly double
follow-through, d ≈ 0.99), and the form can do the work:

> When **[ after lunch ]**, I'll **[ call the dentist on 0244... ]**

Keep it optional per D29, but show it by default instead of hiding it behind "more", because a
collapsed field on the best-evidenced mechanism in the product is the wrong default.

## 10. What gets removed

**1. The reference outcome.** Section 3. The honest cost: when you capture a good link that
serves no task, the answer is now "dismiss it, and keep that sort of thing where you already
keep it." That will sting the first few times. It is scope discipline rather than a gap, and a
dismissal is recoverable.

**2. Done now as a capture outcome.** It becomes a task created and immediately completed.

One word in your original proposal: you said "a shortcut to make a task and delete it."
**Complete it, do not delete it.** A delete tombstones the row and takes it out of the day's
record, reproducing the disappearing act you objected to. I also think removing it outright is
the weaker option: a thing you have already done would need a title and a next action before
you could close it, which is two decisions to record an act that needed none.

**3. The Archive view as currently defined.** It splits into Older and Processed.

**4. `tasks.item_id`, the source pointer.** Replaced by the one relation. Section 8.

**5. `next_action` defaulting to the title on direct create (D28).** It lets a task exist with
no actual first step, hollowing out the best-evidenced feature in the product. The "smallest
first step" row is about a *small, concrete* step, and a copy of the title is neither. Design
rule 1's no-decisions requirement covers capture, not task creation.

**6. `POST /v1/review`.** It records an activity event, `review` has no `daily_stats` column
(D80), and v0.1 has no review flow (a stated non-goal). An endpoint with no observable effect
should arrive with the flow it serves.

**7. `POST /v1/sweep`, replaced by derivation.** The server already knows: a day with at least
one `item_processed` event is a day you processed your inbox. Deriving it removes an endpoint,
removes a thing to forget, and makes the record impossible to game. The edge case is a day
when the inbox was already empty, which shows as not processed; I think that is correct,
because there was nothing to process.

## 11. Walkthroughs

**A. The morning sweep.** Seven captures. "Dentist said 6 months, night guard ready, 0244..."
becomes two tasks and stays attached to both, so the number is on each. A newsletter link is
dismissed and sits in Processed. "Tax reference GB4471" is added to the existing "File the tax
return" task, so its outcome is `material` and it has one attachment. "Reply to Ama" is replied
to on the spot and becomes a task created complete. Three remain and are planned for today.

**B. A resource arrives for a task in flight.** Mid-session on "File the tax return" you find
the portal URL and write it on the task. It becomes a capture, born attached, on screen for
the rest of the session. No inbox round trip.

**C. The same resource arrives on your phone.** You capture it. Next morning it is in the
Inbox and you attach it to the task, which is transition T2: one action, and it is processed as
material by doing so.

**D. Two weeks away.** Two hundred captures. The Inbox holds the last fourteen days and the
badge counts only those; the rest sit in Older, uncounted, because a badge reading 200 is what
makes people abandon the system. Nothing is overdue and nothing reset.

**E. A mis-tap.** You process a capture into a task and immediately realise it should have been
material. The toast offers undo, which reverses the whole operation including the task. An hour
later the toast is gone, so you find it in Processed, newest first, and reopen it (T5), which
clears its outcome and its attachments and puts it back in the Inbox.

**F. A task is deleted and its material survives.** You drop "Claim the rebate" and delete it.
The tax reference capture was attached to it and to "File the return", so it keeps working on
the return and simply shows one fewer attachment. If it had been attached only to the deleted
task, it would read as unattached material in Processed, and you could attach it elsewhere,
dismiss it (T9) or delete it.

**G. A session with an interruption.** A colleague interrupts; you log it with a note, which
becomes an unprocessed capture in the Inbox, and resume. You end without completing, so the
task stays open. The day's readout moves on focus time, not completion, which is the
delay-aversion row: feedback during the work.

**H. The close.** Three of four done. You carry one to Thursday, the rest return to the backlog
with their day, order and cue cleared. The snapshot is recorded. Nothing is marked late.

## 12. Rules and edge cases

| Case | Proposed rule |
| --- | --- |
| **Undo versus reopen** | Two operations. **Undo** is offered in the moment, requires the operation token the process response returned (the D83 pattern), and reverses everything including the tasks created. **Reopen** (T5) is available any time from Processed, clears the outcome and the attachments, and leaves any created tasks alone. |
| **Reopening a capture whose tasks are alive** | Allowed, and the UI names the consequence ("this made 2 tasks, they will stay"). Informed beats forbidden. |
| **Deleting a capture that is a task's material** | The task is unaffected and loses one material while the capture is deleted. Restore brings it back. This is why material is a link and never a copy. |
| **Deleting a task that has material** | The material survives as captures. No cascade. A capture may serve several tasks and is your text, not the task's property. |
| **Purging** | Purging either side removes the link rows. `tasks.item_id` is gone, so D63's "set it to null" rule is replaced by a cascade on the join table, which is simpler. |
| **Attaching an unprocessed capture** | Processes it as material in one action (T2), rather than two steps. |
| **Attaching a dismissed capture** | Rejected, 409 (T6). Reopen first. One route for changing your mind. |
| **Dismissing an attached capture** | Rejected, 409 (T8). Detach first. |
| **Material with no attachments** | A valid, visible state. Shown in Processed as unattached with attach, reopen and delete offered. Never cleaned up automatically. |
| **Payloads on material** | Expire on schedule (D85). The text persists, the raw collector JSON does not. The privacy promise is about other people's data, and attaching does not change that. |
| **Processed captures and purge** | They are **not** auto-purged. Purging them would need a setting and a background promise, to save a few thousand rows of short text a year for one user. They stay until deleted. |
| **A capture attached to a done or dropped task** | Allowed, no restriction. Material stays with the task through its whole life. |
| **A capture whose text is only a URL** | Already handled by D73's `links` parsing. Unchanged. |
| **A collector capture arriving mid-session** | Lands in the Inbox silently. Nothing interrupts a session except you. |
| **A task note appearing in Processed** | It does. I considered special-casing source `task` out of the view and decided against it: fewer rules beats a tidier list, and Processed is a search target rather than a reading list. |
| **The Inbox badge** | Counts the Inbox only, never Older. With #61's decision it reads `50+` until paged through, which stays true. |
| **An empty-inbox day** | Shows as not processed, because nothing was processed. Section 10, item 7. |

## 13. What it costs, and in what order

Smaller than it looks, because v0.1 is unreleased, there are no deployed clients (D72 says so
explicitly) and the database is one local SQLite file.

**Docs.** New rows in the Changes sections, never edits to existing rows:

- `decisions.md`: replacing D24 (outcomes), D25 and D27 (one capture, several tasks, and
  direct tasks, both restated against the join table), D26 and D65 (archive), D28 (the
  next-action default), D62 and D80 (sweep derived, review removed), D63 (the purge rule for
  the join table), D68 (undo versus reopen), D76 (the two list orders), D82 (the `outcome`
  column's values), plus new rows for material, for the closed state machine in section 5, and
  for capture persistence.
- `frontend-decisions.md`: replacing F11 (the view list and the progress readout) and adding
  one for the if-then form.
- `spec/v0.1.md`: sections 1, 2, 4 (the items table, its rename, and the new join table), 5
  (the state machine, which section 5 here can be lifted into), 6 (routes).
- `spec/web.md` and the Status section.

**Code.** The item state machine in `packages/core`; in `packages/db` the rename, the outcome
enum, the new join table and dropping `tasks.item_id`, in one migration; routes, schemas and a
regenerated `openapi.json` in `packages/api`; the Inbox screen and its Archive view in
`apps/web`.

**Data.** Two outcome values to map and `tasks.item_id` to migrate into the join table, on one
user's local file.

**Order.** Before #69 (Deleted) and #70 (capture offering an item or a task), since both touch
processing and the capture views, and before the release (#33). The current Inbox slice (#66)
is the only work partly redone, and it is recent and small.

1. The decision rows and the spec, in one PR. Nothing builds until the names and section 5 are
   settled.
2. Core and db: the rename, the outcome enum, the join table, the migration.
3. API: the four processing actions, the Processed view, attach and detach, the sweep and
   review removals.
4. Web: the four views, material on a task and in a session, the if-then form, the progress
   readout.
5. Then #70 and #69 on the new foundation.

## 14. What I need from you

Four calls, in the order they block work:

1. **"Capture" as the replacement for "item".** It touches every table, route and screen, so it
   is the one rename that is expensive to change your mind about later.
2. **Section 5 as written.** Specifically the rule that `outcome` is only set by processing and
   cleared by reopen, which is what keeps the permutation table small, and the three 409s
   (T6, T7, T8) that it implies. If you would rather attach and detach could re-decide an
   outcome, the table grows and I would want to rework it rather than bolt it on.
3. **Attach-by-default when processing into a task.** It is the single most visible behaviour
   in the sweep. The alternative is a clean task list and occasionally losing a detail you
   needed.
4. **The two removals you did not ask for:** the `next_action` default (D28), and the sweep and
   review endpoints. Each is defensible to keep. I think each is dead weight.

Two things deliberately out of scope: files and link previews stay in v0.2 (#36), and subtasks
stay out entirely. On subtasks, the model is already forward-compatible: **a task's next action
and its subtasks are the same axis**, so the next action becomes the first incomplete step
rather than a new parallel concept, and nothing here has to change to admit them. The test you
will need is whether the two things can be done independently and each needs its own next
action, in which case they are two tasks, or whether they are steps toward one outcome, in
which case they are steps of one task.
