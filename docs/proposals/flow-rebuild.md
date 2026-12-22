# Rebuilding the capture-to-done flow

A proposal, not a decision. Nothing here is settled until it has a row in
`decisions.md` or `frontend-decisions.md`. Written 2026-12-22, for the cycle after the
current web slices.

## 1. How to read this

Sections 2 to 4 are the argument: what the test is, what is broken, and the model I think
replaces it. Sections 5 to 9 are the concrete proposal: names, the flow stage by stage,
additions and removals. Section 10 walks real scenarios. Section 11 is the rules and the
edge cases. Section 12 is the cost and the order to do it in. Section 13 is what I still
need from you.

If you read only two sections, read 4 and 9.

## 2. The test

Every part of the flow has to answer two questions:

1. **Which research finding does this serve?** `docs/research.md` lists ten findings and
   seven design rules. A feature that serves none of them is a feature we inherited from
   somewhere else, and inherited features are the ones that feel wrong without anyone being
   able to say why.
2. **Would we build it this way if we started from the finding?** This is the harder
   question, and it is the one that caught everything below.

Applying that test is what produced this document. It is worth saying plainly what it found:
**Capture, Plan, Execute and Close each trace back to a research row. Process does not.**

## 3. Diagnosis: three symptoms, one cause

You raised three complaints. They are the same complaint.

**Symptom one: references feel wrong.** The four processing outcomes (task, reference,
discard, done now) are GTD's processing tree with "delegate" removed. GTD is a filing
methodology; its reference file presumes an organising and retrieval discipline. Oriel has
no search (#60 is unbuilt), no tags, no projects and no folders, by decision (D33). So a
reference here is text in an oldest-first list with no retrieval path except scrolling.

That is bad, but the decisive problem is different. Processing exists because of the
Zeigarnik finding, and the research is explicit that writing it down is not enough: the
*plan* is what brings the relief. "Mark as reference" produces no plan. Discard produces no
plan either, but discard is honest, it says this does not matter and the loop closes.
Reference says "this matters, later, somehow", which is precisely the open loop the finding
describes. It preserves the intrusive thought while feeling like it resolved it.

**Symptom two: done now vanishes.** I checked: `daily_stats` has `items_captured` and
`items_processed` and no per-outcome breakdown. A `done_now` is recorded in
`activity_events` and surfaced nowhere. Five two-minute jobs cleared during a sweep leave no
visible trace, which contradicts one of the rows the research marks Strong (monitoring
across 138 studies, with the effect *larger* when progress is recorded) and design rule 4.

**Symptom three: "Archive" is inaccurate.** It holds references plus unprocessed items older
than `archive_after_days`. So it means "the filing cabinet, plus the pile you ignored for two
weeks": the two categories you would least want to open, and nothing you actually finished.
Meanwhile items that *were* processed appear in no view at all.

**The cause.** Processing in Oriel is a **classification** step: it labels an item with an
outcome and leaves the item sitting there. Every symptom follows from that. A classifier
needs a bucket for everything, so it grows a bucket for non-actionable things (reference).
A classifier records a label rather than an act, so finishing something produces a label and
not a record (done now). A classifier leaves labelled things lying around, so you need
somewhere to put them, and that somewhere gets a name that has to cover both the labelled and
the ignored (archive).

The fix is to make processing a **conversion**. A capture goes in, work comes out, and the
capture becomes a receipt.

## 4. The model

Four nouns, and one of them is new only in name.

| Noun | What it is | Lifetime |
| --- | --- | --- |
| **capture** | A piece of text that arrived from somewhere. Typed, shared, pushed by a collector, written during an interruption, or written onto a task. | Forever, unless deleted |
| **task** | Something to do, with a required concrete next action and an optional when/where cue. | Until done, dropped or deleted |
| **session** | A bounded run at one task's next action, with its events. | Minutes |
| **day** | The workspace day: what is planned, what happened, and the close. | A day |

Two relations, each with one meaning, both pointing at a task:

| Relation | Meaning | Shown at the point of performance? |
| --- | --- | --- |
| `tasks.capture_id` | **Source.** This task was made from that capture. | Yes, but secondary |
| `captures.task_id` | **Material.** This capture is something the task needs in order to be done. | Yes, primary |

That second relation is the whole answer to the resource case, and it is one nullable column.

### Why material is a capture and not a text field on the task

The obvious alternative is to give tasks a `notes` field and have "add to task" append the
capture's text to it. It is tempting and I rejected it, for a reason the repo already holds:
D61 removed the note from the `interrupt` event specifically so there would be **one copy of
the text to delete**. Appending capture text into task notes creates two copies and breaks
the same promise D58 makes about truly deleting your data.

So material points, it does not copy. Which has a pleasant consequence: writing a note
directly on a task is just a capture that is born attached (source `task`, already processed,
`task_id` set). There is exactly one text container in the system, and the thing you capture
from the world, the thought that interrupted you, and the note you wrote on a task are all
the same object in different states. That is one concept doing the work of three.

### Why source is secondary and material is primary

This distinction came out of deliberation and I think it matters more than it looks.

A raw source note sitting prominently on a task is a way to **avoid writing a concrete next
action**. "I will work it out from the note." That is exactly the failure processing exists to
prevent, and the next action rests on the largest effect the research quotes (d ≈ 0.99). But
hiding the source note entirely has its own cost: if you paraphrased the note and lost the
phone number, you are stuck at the point of performance, which is the worst place to be stuck.

So the source note stays reachable on the task but quiet, and material, which you explicitly
chose as needed-for-the-work, is what gets shown. The hierarchy encodes the principle without
hiding anything.

### Capture states

| `outcome` | `task_id` | Where it appears |
| --- | --- | --- |
| null | null | **Inbox** if inside the window, **Older** if not |
| `task` | null | **Processed**. One or more tasks point back at it |
| `material` | set | **Processed**, and on the task |
| `dismissed` | null | **Processed** |

Four views, and each is exactly one thing:

- **Inbox:** not yet dealt with, recent. The only place you work. Oldest first (D76).
- **Older:** not yet dealt with, past the window. Same actions, out of the way.
- **Processed:** dealt with. Newest first.
- **Deleted:** tombstones (#58, #69).

**Inbox is oldest first because it is a queue you drain. Processed is newest first because it
is an undo stack.** That is the whole reason the two orders differ, and it is worth writing
down as a decision rather than letting it look like an inconsistency.

A note on Processed: its value is **undo and trust**, not browsing. You process fast, and you
need to find the one you mis-tapped twenty minutes ago after the toast has gone. Its value as
a reading list is close to zero and we should not build it as one: no badge, no promotion in
the sidebar, no count anywhere.

## 5. Names

You asked for names that mean what they do. Confidence noted, because some of these are taste
and some are not.

| Now | Proposed | Why | Confidence |
| --- | --- | --- | --- |
| item | **capture** | "Item" is a noun with no content. "Capture" says what it is, and the verb and the noun agree, which matters when capture is the headline act. Runner-up was "note", rejected because it collides with notes-on-a-task. | High |
| inbox | **inbox** | Universally understood, and it is literally a queue of incoming things. No reason to be clever. | High |
| archive | **Older** (unprocessed) and **Processed** (dealt with) | One misnamed view splits into two correctly named ones. "Older" is deliberately boring: it should not attract you. "Stale" would be a judgement and design rule 5 forbids that. | High |
| reference | *removed* | See section 9. | High |
| discarded | **dismissed** | "Discard" sounds like deletion and we have real deletion. "Dismiss" is a judgement: I looked at this and it does not matter. | Medium |
| done now | **already done** | And it stops being an item outcome. See section 9. | Medium |
| sweep | **process** | "Sweep" is a colloquialism that looks familiar. The verb is process, so the ritual is processing and the day's fact is "inbox processed". | Medium |
| trigger | **when** in the UI, **cue** in the docs | "Cue" is the research's own word. "Trigger" carries other connotations for a product aimed at this audience. | Medium |
| next action | **next action** | Concrete, and it matches design rule 2 exactly. Keep. | High |
| triage | *define or cut* | It is a placeholder in `web.md` with no stated behaviour. I think it meant bulk-planning the backlog, which belongs inside Backlog as a mode, not as a word nobody can define. | High |
| backlog | **backlog** | Standard, and the task equivalent of Older. Keep. | High |
| attachments (v0.2, #36) | **files** | Plain, and it stops overlapping "material". | Medium |

The word "reference" retires completely. The v0.2 feature is files, and the thing you need in
order to do a task is material. Using one word for both will cause a bad conversation later.

## 6. The flow

```mermaid
flowchart LR
  CAP[Capture<br/>anytime, no decisions] --> IN[Inbox]
  IN -->|past the window| OLD[Older]
  IN --> PR{Process}
  OLD --> PR
  PR -->|a thing to do| T[Task]
  PR -->|a thing a task needs| M[Material on a task]
  PR -->|noise| D[Dismissed]
  PR -->|already done| TD[Task, completed]
  T --> PL[Plan: a day, an order, a cue]
  PL --> EX[Session on the next action]
  EX --> CL[Close the day]
  CL -->|carried or returned| PL
  EX -.->|interruption| CAP
  M -.->|at the point of performance| EX
```

**Capture.** Unchanged, and it must stay unchanged: seconds, no decisions, design rule 1. The
only addition is that a note written on a task is also a capture, born processed and attached.

**Process.** Still four actions, but different in kind: every one of them now either produces
work or closes the loop honestly.

| Action | What happens | Stored `outcome` | Serves |
| --- | --- | --- | --- |
| Make a task | One or more tasks, each with a required next action | `task` | Zeigarnik, if-then plans |
| Add to a task | Attached as material to a task you pick | `material` | Point of performance (Barkley) |
| Already done | A task created and immediately completed | `task` | Monitoring, and recording progress |
| Dismiss | Nothing, and the loop closes | `dismissed` | Zeigarnik, honestly |

Note the stored enum has three values, not four: "already done" is not a state a capture can
be in, it is a task that was created complete. That is the whole point of the change, and it
is why the capture state table in section 4 lists three outcomes while the UI offers four
actions.

**Plan.** Unchanged in substance, with one change in shape: the form writes the if-then
sentence. See section 8.

**Execute.** Unchanged, except that a session now shows the task's material.

**Close.** Unchanged.

## 7. Your three questions, answered

### "If an item stops existing when processed, how do you make several tasks from it?"

It does not stop existing. Under this model a processed capture persists as a receipt in
Processed, and the tasks made from it point back at it. So one capture to several tasks still
works, and the question becomes whether it *should*.

**My verdict: keep it, and reframe what the relation means.** D25's justification stands:
one message often holds several things to do, and the alternative is reprocessing the same
note three times. But the relation today reads like parenthood, and that is what makes it
collide with subtasks. It is not parenthood. It is **provenance**: the capture is the text a
task was made from, not a container the task lives inside.

Provenance does not compete with subtasks. Parenthood would. So the fix is conceptual rather
than structural, which is the cheap kind.

### "Especially when we introduce subtasks"

Worth settling now even though subtasks are out of scope, because the answer makes the model
forward-compatible for free.

**Subtasks and the next action are the same axis.** A task's next action already *is* its
first step. When subtasks arrive, the natural model is that the next action is the first
incomplete step, not a new parallel concept. Nothing in this proposal has to change to allow
that.

Which gives you a clean test for task versus subtask, and you will need it:

> If the two things can be done independently and each needs its own next action, they are
> two tasks. If they are steps toward one outcome, they are steps of one task.

"Call the dentist" and "pick up the night guard" are two tasks: either can happen without the
other. "Find the policy number" and "fill in section 3" are steps of one task.

### "Where do items go after being processed: archive or deleted?"

**Neither. A third place, called Processed.** Deleted is for "remove my data" and must keep
that meaning. Archive stops existing as a name.

I also considered purging processed captures after a retention window, like payloads, and
decided against it: it adds a setting, a background rule and a promise to keep, to save a few
thousand rows of short text a year for one user. **Processed captures stay until you delete
them.** Payload expiry (D85) continues to apply, so the raw JSON a collector sent still
expires on schedule; only the text persists.

### "The easiest way to get a capture onto a task"

You said you would add it to the task and delete the capture, and that capture-time attachment
would not work for automated captures. Both right, which is why material is a processing
outcome rather than a capture-time option:

- **Typed by you, for a task you are looking at:** write it on the task. It becomes a capture,
  born attached. No inbox round trip.
- **Typed by you, away from the task:** capture it, attach it when you process. One extra step,
  and it is the step where you decide which task it serves.
- **Pushed by a collector:** it lands in the inbox like anything else and you attach it when you
  process. This is the case capture-time attachment cannot serve, and it is why the processing
  outcome is the general answer.

Attaching does not delete the capture, so nothing is lost and detaching works.

## 8. What gets added

Five things. Three are small, two are the point.

**1. The Processed view.** Newest first, reopen available, not promoted. This is what stops
processed captures disappearing.

**2. Material.** One nullable `captures.task_id`, an "add to a task" processing outcome, and a
material list on the task and in the session. This is the resource case.

**3. Notes on a task.** Which is just material created in place. No new storage.

**4. A quiet day progress readout, always visible.** This one is a genuine research finding
rather than a nicety. The monitoring row is marked Strong and it is unusually specific:
*how often* you monitor is what drives the effect. Stats being a screen you navigate to means
you monitor rarely. So the day's progress should be visible in the shell without navigating:
"3 of 7 done", and perhaps focus time.

This sits against F11, which allows a count on Inbox "and on no other row", for the stated
reason of avoiding a score. I think the tension resolves cleanly, and the resolution is worth
writing down: **"3 of 7 today" is monitoring; "5 day streak" is a score.** The research backs
the first strongly and the second weakly, and design rule 7 says weak evidence is never
structural. So: a progress readout, no streaks, no celebration, quiet type.

**5. The plan form writes the if-then sentence.** Today `trigger` is an optional free-text
field. The finding behind it carries the largest effect the research quotes (roughly double
follow-through, d ≈ 0.99), and the form can do the work: lay it out as

> When **[ after lunch ]**, I'll **[ call the dentist on 0244... ]**

so that filling it in produces an implementation intention rather than two unrelated fields.
Keep it optional per D29, but show it by default instead of hiding it behind "more", because a
collapsed field on the best-evidenced mechanism in the product is the wrong default.

## 9. What gets removed

Six things. Four you raised, two came out of the audit.

**1. The reference outcome.** Section 3. The honest cost: when you capture a good link that
serves no task, the answer is now "dismiss it, and keep that sort of thing where you already
keep it." That will sting the first few times. I think it is correct scope discipline rather
than a gap, because Oriel is not trying to be the only place things live, and a dismissal is
recoverable.

**2. Done now as an item outcome.** It becomes a task created and immediately completed.

Note one word in your own proposal: you said "a shortcut to make a task and delete it."
**Complete it, do not delete it.** A delete tombstones the row and takes it out of the day's
record, which reproduces the exact disappearing act you were objecting to.

I also think removing it outright, which you were leaning toward, is the weaker option. It
costs you friction at the worst moment: a thing you have already done would need a title and a
next action before you could close it, which is two decisions to record an act that required
none, and the sweep is where people quit. Create-and-complete keeps the affordance, lands in
Done, and shows up in stats for free.

**3. The Archive view, as currently defined.** It splits into Older and Processed.

**4. `next_action` defaulting to the title on direct create (D28).** This lets a task exist
with no actual first step, which hollows out the best-evidenced feature in the product. The
"smallest first step" row is about a *small, concrete* step, and a next action that is a copy
of the title is neither. Design rule 1's no-decisions requirement covers capture, not task
creation: processing and creating are allowed to cost something, that is their purpose.

**5. `POST /v1/review`.** It records an activity event, `review` has no `daily_stats` column
(D80), and v0.1 has no review flow (a stated non-goal). It is an endpoint with no observable
effect. It should arrive with the review flow, not before it.

**6. `POST /v1/sweep`, replaced by derivation.** Right now the user declares that they swept.
The server already knows: a day with at least one `item_processed` event is a day you
processed your inbox. Deriving `swept` from the work instead of from a declaration removes an
endpoint, removes a thing to forget, and makes the monitoring record impossible to game.

The edge case is a day when the inbox was already empty, which would show no processing. I
think that is acceptable and arguably correct: there was nothing to process. If you disagree,
the fallback is to record "opened the inbox" instead, which I like less because it rewards
looking rather than doing.

## 10. Walkthroughs

**A. The morning sweep, mixed inbox.** Seven captures. "Dentist said 6 months, night guard
ready, 0244..." becomes two tasks, both pointing back at the capture. A newsletter link is
dismissed. "Tax reference GB4471" is attached as material to the existing "File the tax return"
task. "Reply to Ama" gets replied to on the spot and becomes a task created and completed.
Three remain and are planned for today. The day's readout reads 1 of 4 done before the day has
started, which is honest: one of them is done.

**B. A resource arrives for a task in flight.** Mid-session on "File the tax return", you find
the portal URL. You write it on the task. It becomes a capture, born attached, and it is on
screen for the rest of the session. No inbox round trip, no processing.

**C. The same resource arrives on your phone, away from the task.** You capture it. Next
morning it is in the Inbox and you attach it to the task. One extra step, and that step is
where you decide what it serves.

**D. Two weeks away.** Two hundred captures. The Inbox holds the last fourteen days' worth and
the badge counts only those; everything older sits in Older and is not counted, because a
badge reading 200 is the thing that makes people abandon the system. Nothing is overdue,
nothing reset, and tasks that were planned for days you missed are in the backlog.

**E. A mis-tap.** You process a capture into a task and immediately realise it should have been
material. The toast offers undo, which reverses the whole operation including the task it
created. An hour later, the toast is gone, so you find it in Processed, newest first, and
reopen it. Those are two different operations and section 11 separates them.

**F. A session with an interruption.** Session on the next action. A colleague interrupts; you
log the interruption with a note, which becomes an unprocessed capture in the Inbox, and
resume. You end without completing, so the task stays open. The day's readout moves on focus
time, not on completion, which is the delay-aversion row: feedback during the work.

**G. The close.** Three of four done. You carry one to Thursday, and the rest return to the
backlog with their day, order and cue cleared. The snapshot is recorded. Nothing is marked
late.

## 11. Rules and edge cases

Each of these needs a decision row. They are the ones I found by walking the model, and the
first three are the ones that would otherwise bite.

| Case | Proposed rule |
| --- | --- |
| **Undo versus reopen** | Two different operations. **Undo** is offered in the moment, requires the operation token the process response returned (the D83 pattern), and reverses everything including the tasks created. **Reopen** is available any time from Processed, returns the capture to the Inbox and clears its outcome, and leaves any created tasks alone. |
| **Reopening a capture whose tasks are alive** | Allowed, and the UI names the consequence ("this made 2 tasks, they will stay"). Informed beats forbidden; refusing it with a 409 adds friction and an error state for a case the user can judge. |
| **Deleting a task that has material** | The material goes with it, sharing the task's `deletion_token`, so a restore brings it back. Material exists for the task. |
| **Detaching material** | Clears `task_id` and `outcome`, so it returns to the Inbox. Attach was a decision, and undoing it means deciding again. |
| **Deleting a capture that is a task's source** | The task keeps working; it loses its source note. Correct privacy behaviour, and it is why source is a link and never a copy. |
| **Purging a capture (D63)** | Unchanged: `tasks.capture_id` and `session_events.capture_id` go null. |
| **Payloads on material** | Expire on schedule (D85). The text persists, the raw collector JSON does not. The privacy promise is about other people's data, and attaching does not change that. |
| **Dismissing a capture already attached** | Not offered. Detach first. One state at a time. |
| **One capture, two tasks, one deleted** | The link survives for the other. Nothing special. |
| **A capture whose text is only a URL** | Already handled by D73's `links` parsing. Unchanged. |
| **A collector capture arriving mid-session** | Lands in the Inbox silently. Nothing interrupts a session except you. |
| **A task note appearing in Processed** | It does. I considered special-casing source `task` out of the view and decided against it: fewer rules beats a tidier list, and Processed is a search target rather than a reading list. The view can filter by source later if it is noisy. |
| **The Inbox badge** | Counts the Inbox only, never Older. Combined with #61's decision this means it reads `50+` until paged through, which stays true. |
| **An empty-inbox day** | Shows as not processed, because nothing was processed. See section 9, item 6. |

## 12. What it costs, and in what order

Smaller than it looks, because v0.1 is unreleased, there are no deployed clients (D72 says so
explicitly) and the database is one local SQLite file.

**Docs.** New rows in the Changes sections, never edits to existing rows:

- `decisions.md`: replacing D24 (outcomes), D25 (reframed as provenance), D26 and D65
  (archive), D28 (the next-action default), D62 and D80 (sweep derived, review removed), D68
  (undo versus reopen), D76 (the two list orders), D82 (the `outcome` column's values), plus
  new rows for material and for capture persistence.
- `frontend-decisions.md`: replacing F11 (the view list and the progress readout) and adding
  one for the if-then form.
- `spec/v0.1.md`: sections 1, 2, 4 (the items table and its rename), 5 (the state machine), 6
  (routes).
- `spec/web.md` and the Status section.

**Code.** The item state machine in `packages/core`; the schema rename plus one migration and
the enum change in `packages/db`; routes, schemas and a regenerated `openapi.json` in
`packages/api`; the Inbox screen and its Archive view in `apps/web`.

**Data.** Two outcome values to map, on one user's local file.

**Order.** This should land before #69 (Deleted) and #70 (capture offering an item or a task),
because both touch processing and the capture views, and before the release (#33). The current
Inbox slice (#66) is the only work that gets partly redone, and it is recent and small.

Suggested sequence:

1. The decision rows and the spec, in one PR. Nothing builds until the names are settled.
2. Core and db: the rename, the outcome enum, `captures.task_id`, the migration.
3. API: processing outcomes, the Processed view, material, the sweep and review removals.
4. Web: the four views, material on a task, the if-then form, the progress readout.
5. Then back to #70 and #69 on the new foundation.

## 13. What I need from you

Four calls, in the order they block work:

1. **"Capture" as the replacement for "item".** It touches every table, route and screen, so it
   is the one rename that is expensive to change your mind about later.
2. **Material as a pointer, not copied text.** The whole resource case rests on it, and the
   alternative (a `notes` field on tasks) is genuinely simpler to build but breaks D61's
   one-copy-to-delete promise. I recommend the pointer. You may weigh the promise differently.
3. **Dismissed and deleted staying separate.** They are nearly identical in effect. I kept both
   because dismissing is a processing judgement that stats should see and deleting is a data
   removal, but if that distinction does not earn its place for you, collapsing them removes an
   outcome and a view's worth of rules.
4. **The two removals you did not ask for:** the `next_action` default (D28) and the sweep and
   review endpoints. Each is defensible to keep. I think each is dead weight.

Two things I deliberately left out of scope: files and link previews stay in v0.2 (#36), and
subtasks stay out entirely, with section 7 arguing the model does not need changing to admit
them later.
