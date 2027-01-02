# Invariants

Rules that are easy to break by accident. Each one cost something to arrive at. Read these before
changing how the product behaves.

- **Nothing links a capture to a task, in either direction.** The association is an activity
  row, for analysis only. A foreign key would undo the point of the rebuild.
- **The first-step rule gates entry into `open`, and nothing else.** An open task may have no
  incomplete step, and it can still be planned. Draft, done and dropped are exempt.
  `next_action` is read from the first incomplete step, never stored. Adding a step to a done task, or
  unticking one, reopens it; a dropped task is revived by reopen alone.
- **A step is one line at all three doors**, the step routes and both `first_step` doors.
- **An already-done task may still carry its first step.** The route takes both and records the
  step as done, while the web form empties and disables the field when the tick is on.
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
  from the research. The break length is one too. Only what longer focus
  adds to it (3 and 5 minutes) stays in `packages/core`.
- **A pause is judged while it is open and never again.** Every write that ends or resumes a
  session settles it first, so a stored `resume` or `end` was accepted under the limits of its
  moment. Replaying it against today's limits would let a settings change discard work.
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
