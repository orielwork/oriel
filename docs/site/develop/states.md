---
title: "States"
description: "What a capture, a task and a focus session can be in Oriel, and which actions move each one from one state to the next."
"og:title": "States of captures, tasks and sessions | Oriel"
keywords: ["state machine", "task states", "focus session states", "domain model"]
---

These rules live in `packages/core`. A change that is not allowed answers 409.

## Capture

A capture is unprocessed or processed. Reopening one makes it unprocessed again, and leaves alone any task made from it. Nothing links a capture to its tasks.

## Task

```mermaid
stateDiagram-v2
  [*] --> draft
  [*] --> open
  [*] --> done
  draft --> open: promote
  open --> done: complete
  open --> dropped: drop
  done --> open: reopen, add a step, untick a step
  dropped --> open: reopen
```

- **A task needs an unfinished step to become open.** Once it is open it may have none.
- **Finishing the last step does not finish the task.** You decide that.
- **Completing, dropping or deleting a task ends its session** if one is running.
- The web client calls `dropped` "cancelled".

## Session

Only one session runs at a time.

```mermaid
stateDiagram-v2
  [*] --> focus: start
  focus --> focus: check in
  focus --> interrupted: interrupt
  focus --> break: break
  interrupted --> focus: resume
  break --> focus: resume
  focus --> ended: end
  interrupted --> ended: end
  break --> ended: end
```

The server runs no timers. It works out durations from the times of the events.
