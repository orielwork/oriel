# Web client notes

Why the web client is built the way it is, and the traps already paid for. Read the section you are
about to change. What each screen does is in the [web spec](../spec/web.md), and what was decided is
in the [frontend decisions](../frontend-decisions.md).

## Forms and the editor

- **One composer shell serves every form that makes something.** `components/ui/composer.tsx` is
  the card, the title line, the expand and close, the editor wrapper and the footer;
  `components/ui/markdown-editor.tsx` is the BlockNote wiring and the attach menu. The capture
  composer, the new-task composer, `process-dialog` and `add-to-task-dialog` are all built on it
  and differ only in footer controls and the rows under the editor. **Every one of them starts its
  first line flush at the card's edge**: the task picker that replaces the title line in
  `add-to-task-dialog` carries no leading icon for that reason, only a chevron at the end, and
  takes a negative margin so its hover still has something to fill. **A field inside a popover
  draws no box**, which is `bareFieldClasses` in `input.tsx`, shared by the editor's own forms and
  by the picker's filter. New task carries a title, a
  description, a required first step and a deadline token, with a create-more switch; the sweep
  forms add the already-done toggle and the held-task chips. **Making a task from a capture asks
  for the title and never proposes one**, and carries the capture's text into the description
  whole: a first line is not a name, and a field that arrives filled reads as finished and goes
  uncorrected. The already-done tick is a toggle rather than a token, keeping its size and taking
  a fill, and it empties and disables the first step behind it. Dismissing is not in that form at
  all: *Not relevant* is a row action, and the form that makes a task does not also unmake one.
- **Parking a composer as a draft is deliberate, with one exception.** A `Save as draft` control
  sits in each composer's header, shown exactly when there is a title, because a task cannot be
  filed without a name; it writes the draft, empties the form and closes. **Closing is not
  parking**, so the new-task composer keeps what is in it. The sweep is the exception: closing it
  rescues the tasks banked behind create more, which live only in memory until the single
  processing request goes, and the capture is left unprocessed and said so in the toast. An
  already-done entry is written `status = done`, since a draft cannot be finished. Two traps are
  already paid for: **the write belongs to the dialog, not the form**, because react-query drops
  an unmounted observer's callbacks and the sweep's form unmounts the instant it closes, so a save
  started there went through with nothing to say it had; and **parking has to empty the form**,
  because the new-task composer outlives its own closing and would otherwise offer the draft back
  and file a second copy. `use-save-drafts.ts` is the one writer. **The deadline token is
  an hourglass, not a calendar glyph**, because the control is about time running out rather than
  about picking a date, and it opens a month grid with Today, Tomorrow and Next week above it.
  `components/ui/calendar.tsx` wraps `react-day-picker` and names every element itself rather than
  importing the library's stylesheet, so the grid sits on the app's own tokens; today is marked
  with a ring rather than a fill so a day that is both today and the chosen one still reads as
  chosen. Every button that grid renders is a `type="button"`, which is what keeps choosing a day
  from submitting the composer, and a test holds that. **The month arrows are a child of `months`,
  not of `month`**, so `months` is what carries the `relative` they anchor to: one level too deep
  and they left the calendar and landed on the control above it. `calendar.test.tsx` pins both that
  and today's ring. **None of them shows
  the capture back as a preview**, because the description they open with is that text, parsed
  once with `tryParseMarkdownToBlocks` (which is synchronous in 0.59). **That round trip is
  lossy in one visible way**: a single newline comes back as a markdown hard break, a backslash
  before the newline. It renders correctly on every surface here, because they all read markdown,
  but the stored text is not byte-identical to the capture's. Sizing is two floors in
  `FLOORS`, `note` for a composer that is only an editor and `form` for one that also carries a
  field row.
- **A refused save gives back what was typed.** `features/recovery` holds it: the toast keeps the work
  and never times out, and `RefusedWorkHost` in the shell reopens the form from any screen. The task
  panel retries from its toast instead, and shows a refused description when the task is reopened.
  Opening a form uses up its offer, so **the open form is then the only copy**: it reports what it
  holds through `holding`, and the host offers that again when the form is closed unsaved, replaced
  by another, or taken away by signing out.
- **The server adds to a description, so the client's copy has to be out of the way.** A description
  still on its way, or refused, is saved before a capture is added below it, or its later retry would
  overwrite the addition. The cached task is then dropped rather than marked stale, because the
  description editor is filled once, when it opens.
- **A retry keeps the id of the attempt before it**, because a lost reply looks the same as a refusal.
  `POST /v1/tasks` answers 200 with the task as it first landed, so `saveTask` then brings it up to
  date with the form. Processing a capture makes its own tasks and takes no ids: a draft that had
  landed goes to the trash once the sweep succeeds, unless it has been opened since.
- **Every BlockNote surface is overridden**, in `blocknote-view.tsx` and the three modules beside
  it: both toolbars, the slash, block and side menus, the table handles and extend buttons, the
  file panel and the link form. Icons are matched back to lucide from the one string BlockNote
  exposes, and the palette comes from mapping its `--bn-*` tokens onto the app's in `index.css`,
  which is what keeps menus and handles on the app's colours with no `!important` anywhere.
  **Two things had to be true for that mapping to reach anything, and neither was.** The names
  are the skin's, not the core's: the shadcn skin defines 467 `--bn-*` tokens on `.bn-root` from
  literal `oklch` greys of its own, so a mapping has to name those and win on source order, which
  it does; the core stylesheet's own tokens (quote, divider, placeholder, toggle, source popup)
  are all defined by the skin in terms of them, so they come along. And **the colour scheme has to
  be told, not guessed**: left to itself the library reads `prefers-color-scheme`, so choosing Dark
  on a light desktop left the editor alone in the app on light tokens. `BlockNoteView` now passes
  the theme provider's `resolvedTheme`, which is also what lets the library's own dark rule reach
  the eight content hues. Those hues are the one thing still on its literals, deliberately:
  nothing here can apply one, since the side menu offers deleting alone, the toolbar has no colour
  control, and a colour does not survive the markdown round trip.
  The side menu is a floating pill off the block's trailing edge, grip first; its controller drops
  the offset middleware, which was calibrated for BlockNote's own heading sizes and sat visibly
  low on a heading. Its menu offers deleting and nothing else: per-block colours are ten
  decisions in a box whose point is that writing costs none. Deleting reads destructive
  everywhere, through the skin's own `data-variant="destructive"` on the row element, because
  the skin throws on any prop it does not name. A form in the editor is the popover, not a
  bordered control inside one, and `Generic.Form.Root` swaps BlockNote's clipped submit for a
  visible check. **No editor form may submit the form it is embedded in**: a floating element
  with no portal target lands in the editor's wrapper, which is inside the composer's `<form>`,
  so applying a link once created the capture. Both halves are closed, the controllers portal to
  the composer's target and the editor's form stops propagation. A link in a composer is text
  first: only Ctrl or Cmd follows it. Resize handles are hidden, because a width never survives
  the markdown round-trip. **What is not built is URL validation.**
- **jsdom cannot see the editor's floating chrome at all**: floating-ui leaves a popover at
  `visibility: hidden` until it can measure, so a toolbar, menu or file panel that renders
  perfectly is invisible to `*ByRole`. Checking that work means `pnpm dev` and a browser.

## Shell, dialogs and motion

- **The capture control is split, and the button half never asks a question.** Clicking it
  captures and `C` captures; a caret offers Capture or New task, in the sidebar header and in the
  phone screen header beside whatever primary action that screen names. Global shortcuts yield
  while a dialog or menu is open, and closing a dialog returns focus to the caret it was opened
  from, since a menu item unmounts on selection.
- **There is no search.** The command palette, its `Ctrl K` shortcut, `paletteTargets` and `cmdk`
  are gone; #158 holds what search has to be when it returns. `Shortcut` therefore carries no
  `mod`, and `useShortcut` refuses any event with a modifier.
- **Every question closes from one corner and on an outside press.** `components/ui/alert-dialog.tsx`
  is the shell (`AlertShell`, `AlertHeader`, `AlertActions`, `AlertAction`) that `ConfirmDialog` and
  the session's `EndDialog` are both built on, so the footer holds only the act being asked about.
  **The outside press is handled on the overlay, not on the content**, because Radix sets its own
  `onPointerDownOutside` and `onInteractOutside` on an alert dialog's content *after* the props
  given to it, so a handler passed there never runs; the ground is what closes it. The role stays
  `alertdialog`, which is what the tests query. `DialogCloseButton` in `dialog.tsx` is the same
  corner control for the plain dialogs, the day picker and the cue.
- **A pointer press on a row's label takes no focus.** `keepFocusOffPointer` in `lib/utils.ts` is
  one `preventDefault` on `mousedown`, shared by both row kinds: a browser redraws the focus ring
  on a focused element when its window comes back, so clicking a row and switching apps returned
  to a ringed row. Tab still focuses it, and still rings.
- **A breadcrumb is a trail, and it names the way you came.** `DetailPage` takes a list of crumbs
  rather than one back link, because Focus hangs off Tasks and Tasks is read a view at a time: a
  crumb pointing at a bare `/tasks` sent you to Planned however you arrived. `focusHref` carries
  the originating view in `?from=`, which both the Focus crumb and the steps page read, so a task
  started from the Backlog reads **Backlog > Focus > Steps**. The crumb is a `nav` labelled
  Breadcrumb, which is what tells it apart from the sidebar row it usually duplicates, in a
  screen reader and in a test.
- **One arrival, everywhere, and one place that says what it is.** `index.css` holds the keyframes
  (`view-enter`, a 200ms rise and fade; `view-leave`, the same back down in 140ms) and
  `components/layout/view-transition.tsx` holds the two ways of reaching them: `VIEW_ENTER` for
  what is mounted once and never swapped, and `ViewTransition` for everything that changes inside
  a screen. **It takes `id` and `state`, and
  the split is the whole point**: `id` is the view, and changing it plays the leaving half; `state`
  is what that view currently is, loading, error, empty or ready, and changing it rises in with
  nothing to wait for. One id for both would have put 140ms between the data arriving and the rows
  appearing on every single load, which is how the first version of this broke three tests.
  **What is leaving keeps its own DOM**: the children of the last render go on being rendered under
  the same key, so a list fading out is the list that was there and not a second copy of it
  mounting and refetching. Two tests now await the view they switch to rather than reading it off
  the same tick as the url, which is the leaving half being real.
- **A screen on its way out is still at its own address.** `useShownLocation` in
  `components/layout/screen-location.tsx` trails the router by the length of the exit, and the
  layout draws everything in the work area from it: the screen, its header and its card. The
  screen is rendered inside `AtLocation`, because it reads its view and its selection from the
  URL, and without that an Inbox on its way out would read the next screen's `?view=`. That is
  also why the layout is given the screens by path and does not use the outlet, which only knows
  the current one. The wrapper fades (`screen-enter`, `screen-leave`), and content that should
  move has to carry `view-enter` itself: **a pane whose content does not will only fade.**
- **A screen header always ends in a rule.** With view tabs that rule is the tab row's own top
  border; the screens with a one-row header (Activity, Focus, Close, Settings) draw it
  themselves, or the content starts with nothing between it and the chrome.
- **A failure reads inside the working area's card, not against a bare page.** The boundary's
  workspace fallback already sits in that card; the screen-level one, which catches what fails
  before or around the shell, draws the ground and the same `PANE` itself, so Something went wrong
  arrives where every other screen does.

## Lists, rows and selection

- **The inbox list and its loading state are one geometry.** A row is 40px carrying one label and
  the age, `gap-0.5` from the next row; its actions sit over the age on hover or focus, with the
  full set behind an ellipsis that the right-click menu also opens. **The label is one thing, not two**: a titled capture shows its title and keeps its text
  for the detail, an untitled one shows the text in the muted colour the body has anywhere else,
  and nothing marks a captured link in the row. It is capped at `calc(100% - 7rem)` so a long line
  truncates before it reaches the age or runs under the absolutely positioned actions.
  **Nothing stands to the left of the label outside the selection mode**: the slot the box used to
  hold permanently is gone, so the label starts flush at the row's edge and the list reads against
  one left margin. The skeleton dropped that slot with it.
  **An open row menu is the same state as a hover and has to look like one.** The pointer has moved
  onto the menu and focus is inside it, portalled out of the row, so neither the hover nor the
  focus-within the rest of the row keys off still applies: the tint and the hidden age are driven
  off the menu's own open state as well. The actions are ghost buttons with nothing behind them,
  so an age left showing reads straight through them.
  **Closing that menu returns focus nowhere**: its trigger is an invisible point under the cursor,
  so handing focus back to it left the row reading as held open until something else was clicked.
  A right-click is a pointer gesture and the ellipsis is the keyboard door. `capture-skeleton.tsx` redraws that exact row, with fixed widths
  and a staggered pulse, so the list fades in where the placeholders stood. The same module holds
  the detail pane's skeleton and a placeholder for the detail header's actions, which otherwise
  reflowed when they arrived. **Anything that drifts from the real row turns the swap into a
  jump**, and this list reloads on every process, delete and undo.
- **Planned is two panels, and so is the Inbox: one module decides it.** `split-view.tsx` owns
  the `PANE` card, `useSplitPane` and the divider; `detail-pane.tsx` owns the detail header,
  its placeholder and the breadcrumbed page the pair collapses into. The split appears only where
  two 380px panes and a comfort margin clear the sidebar, so a phone gets the page and a narrow
  window gets the list. **Nothing opens in a sheet any more**: the task sheet was a modal over the
  list it came from, which is the wrong shape for a screen you work down. Escape closes the open
  task, unless what has focus is a field.
- **In the mode a row answers for the selection and never for itself.** The bar and the row's menu
  draw the same actions from one declaration, which is what `SelectionActionSpec` is for: the
  screen that owns them hands `SelectionBar` the list and hands the rows a `SelectionRowMenu` built
  from it. A row's menu then carries those and nothing of its own, a right-click adds the row under
  the cursor to the selection before opening it, and the row's trailing actions are not rendered at
  all. The trash's two kinds used to compute their actions inside the bar, which is why
  `use-trash-bulk.ts` exists: it returns the ids, the actions and the confirmation, and **it reads
  each kind's list behind an `enabled` flag** so the kind not on screen is still not fetched for
  the sake of a menu.
- **Selecting rows is a mode, and every list view has it.** `features/selection` is the whole of
  it: `use-selection.ts` holds the mode and the ids, `selection-bar.tsx` is the bar that takes the
  view tabs' row (count, Select all, Invert, the screen's actions, the way out), and `bulk-run.ts`
  is the settled one-request-per-row runner the three screens share. **The row's own menu is the
  door in**: a `Select` item, first in the menu both the ellipsis and the right-click open, enters
  the mode holding that row. Only then does every row carry a box, and in the mode the row toggles
  its own hold rather than opening the record, which is why the label is a button there and a link
  the rest of the time. **The mode is state of its own, not "some row is held"**: unticking the
  last row would otherwise take the whole column of boxes out from under the pointer about to tick
  the next one, so Escape and Clear selection are what leave. A capture row spends its leading slot
  on the box; a task row spends its status slot, in every view rather than only in the trash, since
  a circle that completed a task under a pointer picking rows is the wrong answer to the same
  click. **An action runs on the held rows that can take it**, never refusing the rest for the sake
  of one: the Inbox offers reopen, dismiss and delete to trash, Tasks offers complete, plan for
  today, drop, reopen, promote and delete to trash, and the trash keeps restore and delete
  permanently. Undo is offered only where every row went, because a partial undo cannot say which
  rows it is putting back. The planner's columns carry no selection, being a mode already, and
  changing view or opening the planner resets the one on screen. **The transition is animated on
  purpose**: the box's slot opens and closes (a negative margin cancelling the row's gap while it
  is shut) and the chrome row fades as it changes hands, which needs a `key` or React reuses the
  one element and nothing animates at all.
- **Reordering is one handle, dragged or pressed, never two arrows.** `order-menu.tsx` is the
  grip; `components/ui/sortable.tsx` is the dnd-kit wiring behind it and `lib/reorder.ts` replays
  the server's neighbour placement in the cache so a drop does not snap back. **One control
  answers both gestures, split at five pixels**: move further and it is a drag, release without
  moving and the menu opens. That needs the trigger's own pointer-down suppressed, because a Radix
  menu opens on pointer down and a drag begins with the same press, so the menu is opened from the
  click instead. **Dragging is the pointer's and the menu is the keyboard's**: dnd-kit activates a
  keyboard drag on the Enter and Space that open a menu, so no keyboard sensor is attached at all.
  **`touch-action: none` goes on the grip and nowhere else**, or the list stops scrolling on the
  phone it is meant to be reordered on. Because a touch screen cannot hover, a row's actions stand
  under `(hover: none)` rather than hide, and a task row gives up its trailing fact while they do;
  before that a phone could not reach a row's actions at all. The ends of a list go inert rather
  than absent, and a row with no move in either direction is not draggable. **Deleting a step reads
  destructive**, which is the one thing it must not share with the control beside it. The planner's
  own day rows still carry arrows, being two-line rows in a mode you entered in order to reorder.
  **The reorder is applied by the handler the drop calls, synchronously**, because dnd-kit
  compensates for a list changing under a drop with a derived transform and a zero-duration
  transition, and only when the change lands in the commit it tears down in: from a mutation's
  `onMutate` it is a microtask late, and the row resets to where it started before the correction
  arrives. The mutation carries the pre-move snapshot for its rollback instead. Switching
  `animateLayoutChanges` off was the wrong fix for the same symptom, since it removed the
  compensating transform too.
  **jsdom has no layout and no real pointer**, so the drag itself is held by `lib/reorder.test.ts`
  over the placement rule and by a browser for the rest; what the suite does prove is that the
  click still opens the menu.

## Captures

- **A captured link is previewed by what it turns out to be, and the card is always the same
  shape.** The kind is read off the address in `link-kind.ts`: a known page host answers before
  the extension does, and a file extension marks it `direct`, which decides where the facts come
  from. The browser reads a file's own metadata through the element that previews it; everything
  else is a page described from outside by microlink, the one third party the client talks to.
  **The tile is never empty.** Nothing here asks the server anything.
- **Clear Processed is in a menu beside the Inbox title**, one bounded request the server owns,
  not a loop over rows. It confirms first and offers no undo: the answer is a count, and the
  trash is where any one of them comes back from. **It goes inert where there is nothing
  processed**, which `useHasProcessed` asks of one row rather than of the page the Processed view
  would load, since the Inbox is usually not showing that list; while the answer is in flight the
  control stays live, because not knowing is not the same as knowing there is none.

## Tasks

- **A task row is a capture row that carries a status.** Same 40px, same `gap-0.5`, same actions
  over the trailing slot with an ellipsis and a right-click behind them, and `task-skeleton.tsx`
  redraws it. The leading circle is the control: it completes an open task, reopens a finished
  one, and is not drawn at all for a row in the trash, where the change does not apply.
  **Neither a draft nor a deleted row carries a leading glyph**: the pen stood in a slot on every
  row of the Drafts view to say what the view's own name says, the trash glyph did the same on
  every row of the trash, and both pushed the list off the margin every other list reads against,
  so the skeleton takes `leading={false}` in those two views or the rows jump left as they resolve. The label is
  the title then the next action in muted type; the trailing slot carries **one** fact,
  and where the circle already draws the status that fact is a moment: a done task reports when it
  was completed, a draft when it was written, a cancelled task keeps the word (nothing records
  when it was cancelled, the schema tying `completed_at` to `done` alone), and an open one shows the
  deadline behind an hourglass, else the age. **The Planned view is ordered from the row**, by the
  same handle the steps use, and by nothing in any other view: every other list has an order of
  its own that a move would contradict. **Delete to trash was missing from the client entirely**
  until now, so the trash could hold task rows nothing in the app could put there.
- **The task panel is written in, not just read.** The title is a growing textarea, saved on the
  way out and never emptied; the description is the same BlockNote surface every other markdown
  gets, committed after a pause and on unmount; the deadline is the hourglass token; steps are
  added, renamed, ticked, reordered and deleted in place. **Two traps are paid for here.** The
  writes are plain calls rather than mutations, chained per task, because the panel can close
  mid-save and react-query drops an unmounted observer's callbacks. And **opening a task must
  write nothing**: the markdown round trip is lossy, so the baseline for "unchanged" is what the
  editor makes of the description, not the description itself; comparing against the stored text
  saved the re-serialised form over it the moment a task was opened. A test holds that, and so
  does a browser run. **The day and the cue are not written here**: the panel shows the planned
  day as a control that opens the planner on it, because committing one task at a time to a day
  is what the planner exists to prevent. **The panel shows what it can change and little else.**
  Reopen is a header button beside the menu, the way Complete already is for an open task, which
  leaves a finished task nothing but two destructive rows: the menu's separator is drawn only
  where something stands above it, so a draft and a finished task no longer open on a rule with
  nothing over it. The derived facts are gone, the next action because it is the live step in the
  list directly above it and Updated because it reported a save you had just watched happen, which
  is also why `useTaskEdits` no longer counts writes in flight; the cue and the carry count remain
  and draw their rule only when one of them is there. The column is `gap-4`, not `gap-6`, with a
  rule between the body and the steps doing what the larger gap was doing badly.
- **The task panel's tokens are one line at one height.** No token labels itself, the hourglass
  being the deadline and the calendar glyph the planned day; the status badge is held to the same
  32px as the controls beside it rather than shrinking to its text. **The deadline reads
  destructive when it falls on tomorrow or sooner**, overdue included, which is the one place
  urgency is admitted: the task row still shows a deadline as a plain fact, because a colour in a
  scanned list becomes a ranking. **Adding a step is the list's last row**, the plus being the
  button that submits and disabled until there is something to add.
- **A task is dated from its row, and the label names the act.** A task with no day is offered
  `Plan for today` and `Plan for a day...`; once it has one, the same two controls read
  `Move to today` and `Move to another day...`, the dialog they open takes the same title, and
  the toast says Planned or Moved from a `moved` flag the caller passes, since only the caller
  knows which it was. `Take off the day` keeps its name and now stands next to **`Cancel task`**,
  which is what `Drop` became: two labels that could be read as one act are now the only pair on
  the screen that cannot be confused. **The API's word stays `dropped`** in the route, the status
  and the code that calls them, and only what a person reads says cancelled, the same divergence
  `Not relevant` already makes for a dismissed capture. The selection bar carries the same words
  (`Move selected to today`, `Move selected to a day`, `Take selected off the day`,
  `Cancel selected`), so a group is assigned or emptied in one pass at one request per row.
  `plan-for-dialog.tsx` is the picker, a **dialog rather than a popover** because the menu item it
  was chosen from unmounts with the menu and leaves nothing to anchor to; it restores focus the
  way `confirm-dialog.tsx` does, for the same reason. The grid itself is
  `components/ui/day-panel.tsx`, lifted out of `date-token.tsx` so every surface that picks a day
  cannot drift apart. **Moving to today is offered only to a task not already on today**, which is
  the difference between filling a day and moving one.

## Planning and closing the day

- **There is no planner. The Planned view is read a day at a time.** `?date=<day>` chooses which
  and a bare `/tasks` is the workspace's own day, so today's plan stays under the key every other
  screen shares and a cached day needs no second request. `day-nav.tsx` is two arrows and a date
  beside the title; the date opens the same picker the row's day actions do, and there is **no
  Today button**, the picker's quick options being the way back. The planner's three jobs are each
  elsewhere now: choosing is `Plan for today` and `Plan for a day...`, ordering is the row's drag
  handle, and `Take off the day` is the row action that was its X. **The cue is the task's own**:
  `cue-dialog.tsx` wraps `cue-field.tsx` for the row's `Set a cue...`, the detail panel writes it
  in place, and a cued row shows the phrase where its next action would be, which is what a list is
  actually scanned for. **The prefix is `Start` and only the field shows one**: `When` asked for a
  sentence and got `When when I open my laptop`, since half the cues worth writing already begin
  with a conjunction. A rule separates the prefix from what you type, and the dialog adds a tick,
  Enter not being the only way out of a dialog. What went with the mode is writing a whole
  day's cues in one pass.
- **One calendar, at one size, wherever a day is chosen**, and it marks the days that hold open
  work. A dot under the date, read from `GET /v1/tasks/planned-days` for the month the grid is on
  plus a week either side, asked for only while a grid is on screen. **The count is open tasks
  only**, because a day whose work is finished would otherwise be marked and open an empty list,
  which is what it did. **The planning grid refuses a day that has passed** and so does the server,
  on create and on edit; a deadline in the past is a legitimate fact and is not refused. A day's
  leftovers still arise from a day simply passing, which the close now resolves. The dot is a child of the day's button and takes `currentColor`,
  so a selected day's dot inverts with the fill instead of needing a rule per state; that is why
  the button is a custom `DayButton`, which also has to replicate react-day-picker's own focus
  effect or keyboard navigation stops moving. **The listing could not answer this**: it reads one
  day at a time, so a month grid would have been forty-two requests, and the backlog view excludes
  anything planned for a later day, so nothing could be derived from what the client already held.
- **The close is an action on the day's own list, not a screen.** There is no `/close` route, no
  sidebar row and no `G then E`: `features/close` is now `use-close-preview.ts` (the one read of
  `GET /v1/close`, shared with the day-progress readout in the shell), `use-close-day.ts` (the one
  write) and `close-menu.tsx`, the ellipsis beside the Planned title where the Inbox keeps Clear
  processed. **It is shown only while the view is on the workspace's own day**, because the
  endpoint takes no date and closing a day you are merely looking at is not a thing it can do.
  Two items: `Close the day`, which confirms with the day's tally (`tasks_planned` split into
  done, cancelled and still open) and sends back to the backlog whatever is still open, and
  `Close and move what is left...`, which opens the day grid and carries every open task to the
  day it picks. **The request names the carries and nothing else**, which is the endpoint's own
  division rather than a second one to keep in step: returning is the absence of a list.
  **The ids come from the rows on screen**, so the move is offered only while the loaded list
  covers `tasks_open`: a body naming half the day would return the other half. **The grid refuses
  the close day and everything before it**, which is why `day-panel.tsx` disables a quick option
  behind its own floor: the grid refused Today and the row above it went on offering it. **The
  confirmation takes the ordinary button**, which is what `tone` on `confirm-dialog.tsx` is for:
  the work moves, it does not go. **What is given up is deliberate and worth knowing**:
  `times_carried` moves only when the close itself moves a task, so re-dating one from its row
  first is not counted as a carry. Wholesale deferral is what that counter was for, and counting
  the per-task move would need a flag on `PATCH /v1/tasks/{id}`, which is the backend's decision
  to make.

## Focus

- **Focus is a ring that suggests and never forces.** `features/sessions/display.ts` is the one
  place that decides what the ring is showing: seven phases, finer than the session's four states,
  because focus past its suggestion and a break past its own are still `focus` and `break` to the
  server and neither is a state a session could be put into. `focus-ring.tsx` is the SVG, drained
  with a dash offset and coloured through `currentColor` so one token carries the ring, the dot
  and the words. **Overtime has a hue of its own** rather than amber or red: the only place
  urgency is admitted is a deadline inside a day, and a ring going red at twenty-five minutes
  would make every long sitting read as a failure. The chime is synthesised in `lib/chime.ts`, two
  soft notes, and **it only ever fires on a change of phase**, so arriving at a session already in
  overtime makes no sound. It can be switched off in this browser, because a sound you cannot
  silence is an alarm. The screen shows **two timers**, which is why both carry `role="timer"`:
  the ring counts the current stretch towards or past its suggestion, and the muted line counts
  how long the sitting has run.
- **Focus is a split screen like the Inbox and Tasks, and its steps pane is `StepList`.** The
  screen is `frameless` and assembles `PANE`, `useSplitPane`, `SplitHandle` and `DetailPane`
  exactly as `tasks.tsx` does; too narrow to split, the steps are a `DetailPage`. **Nothing about
  the steps is written twice any more**: the pane renders the task's own `StepList`, polled, so
  the tick, the inline rename, the handle's drag and its two moves, the destructive delete and
  the add row all come with it, and the bespoke column, drawer and folded count are gone.
  `focus-steps.tsx` keeps only what the narrow timer needs, the step being worked on and the link
  to the rest. **The first test to exercise a split in jsdom lives here**: `widenViewport()` in
  `test/render.tsx` is what gets past the 868px floor `useSplitPane` holds two panes to, since
  jsdom reports 1024 and the docked sidebar eats the difference. An element captured before the
  split opens is detached when it does, so a test scopes after awaiting the second pane.
- **Interrupted time is its own measurement, its own phase and its own colour**, separate from
  break time in `SessionDurations`, in `activity_events`, in `daily_stats` and on the ring. It is
  the one pause with no suggested length, so its ring stands full and counts up rather than
  draining: an interruption is open-ended, and a countdown towards the abandonment limit would be
  the pressure the screen exists not to apply. **Interrupt sends the event with no form first**,
  because time at a form was being counted as focus. The note is an ordinary `POST /v1/captures`
  with `source: "interruption"`, so the `interrupt` event of a session run from this client has no
  `capture_id`. The time is on the ring only while the interruption lasts. After Resume
  this screen says nothing about it, and Activity still counts it.
- **One reading drives the ring, the number and the caption.** `ringReading` returns the fraction,
  the time, whether it is counting up and what it is counting, all from the same branch, so the
  ring cannot drain while the words say something else. Every phase whose anchoring instant is
  missing falls back to the session's own length **and says so**, which is the bug that shape
  prevents: three separate functions once let a number count up under the word "left". The
  browser's clock is not the server's, so every span is held inside the window it belongs to in
  both directions.
- **The client does no session arithmetic.** `apps/web` does not depend on `packages/core`, so
  every instant the ring, the check-in and the break are read from arrives over the wire:
  `focus_since`, `focus_carried_ms`, `check_in_due_at`, `break_due_at` and `abandoned_at` on the
  session itself. The ring drains from `focus_since` less `focus_carried_ms`; the check-in reads
  `focus_since` alone, because its answer corrects the current stretch and not the ones before. The
  rule lives once, in `sessionTiming`, which is also what the stored `session_ended` activity row
  is computed with, so a read and the stats cannot drift.
- **The check-in is the ring, not a card under it.** `CheckInPrompt` is what the ring's middle
  shows instead of the timer, cross-faded through the same `ViewTransition` everything else uses;
  `checkInNote` is the sentence that takes the line the phase's note stands on; `CheckInActions`
  are the answers, in the row the session's other controls are already in, with End still at the
  far end of it. The correction's slider is a popover rather than a row that opens under the
  buttons, so the centred column is the same height whether it is open or not: a card below the
  ring pushed the ring off centre and, on a short window, out of the pane.
- **The check-in's two times are `at` and `created_at`, and that is the whole trick.** A check-in
  says "I worked until `at`" and arrives at `created_at`; the stretch it closes counts in full and
  the next one starts at the arrival, so the gap between them counts as neither focus nor break.
  **Restarting the next stretch at `at` instead was the bug worth avoiding**: a seven-hour gap
  would have been credited a second capped hour the moment the answer landed. It needs no new
  column, and it is why `sessionDurations` reads an event's receipt time at all.
- **Decided for Focus, and recorded in all three docs.** **Focus counts only for as long as
  someone attested to it**, which adds a sixth session event, `checkin`, and caps an unattested
  stretch; **a break nobody came back from ends the sitting where it began**, settled by the next
  write or the clean-up and never by a read. **The three limits became workspace settings**
  because they are the author's judgement and not the research's, and Settings grew its first
  editable section to hold them. **A session no longer shows the task's description**, which
  supersedes the row that said it did: a session is the next action and the time it has, and the
  reference material is one click away on the task. **The steps moved out of the centre column
  entirely**, which supersedes both the standing Now and Then headings and the folded count that
  replaced them: they are a column beside the session where the window has room and a drawer where
  it does not, the current step stays on the screen in both, and nothing about them is a
  disclosure. **Then they moved again, into the second pane of an ordinary split screen**, which
  supersedes the column and the drawer both: the pane is the task's own `StepList`, so the
  session inherits every step control the task has instead of carrying a second list of its own.
  The two end buttons became one End that
  asks **Task done?** afterwards, which is when the question can be answered, and cancelling is
  the corner control rather than a third button beside the two answers. **The timer sheds what is
  said elsewhere**: the state's label and the session's running length both live in the sidebar's
  session bar, so neither is repeated here. **Focus is blue and rest is orange**, which is the
  pair most people already read, with an interruption's yellow pulled clear of the new orange.
  **The research is written down with both studies**, and it does not back Pomodoro: preset
  breaks beat self-chosen ones on mood and efficiency in one trial, Flowtime's fatigue rose
  slowest in another, and nothing separated the three on output, so the ring suggests and the
  person overrides. **Confirmed rather than changed:** a past `at` was already accepted, so
  backdating needed no new rule, only the ordering one it already had. **Corrected in place:**
  migration `0007` recomputes the focus, break and interruption totals already written into
  `session_ended` rows under the new caps and rebuilds the daily rollup from them, leaving end
  times alone; a session still running is left to the clean-up, which ends it with a real event.
  **`0006` is the one generated file edited by hand**: drizzle-kit's table rebuild selected the
  four new columns out of the old table, which has none of them, so the SELECT seeds the defaults.

## Trash

- **The trash is the Inbox's shape, one view per kind.** A tab row carries Captures and Tasks,
  each one the real list for its kind (`CaptureList` and `TaskList` with `view="deleted"`), so
  the rows and the skeleton come with them rather than being restated. **A row opens in the
  trash's own detail pane and never navigates away**: both lists take an `hrefFor`, because
  linking a deleted capture into `/inbox?view=deleted` and a deleted task into `/tasks` sent the
  user to screens that answer for live records and offer a tombstone nothing it can act on. The
  kind the tab names is the kind `?item=` identifies, which is why there is one parameter and not
  two. The route is built on `split-view.tsx` and `detail-pane.tsx`, the same shell the Inbox
  uses. **The task preview is read-only and carries no step list**, since a step you could tick
  on a deleted task would be editing a record no working view can see. **A deleted record keeps
  the status it was deleted with**, so anything keyed off status alone would offer to process a
  deleted capture. Restoring sends no token. **Opening a row asks for the tombstone**: a detail
  that does not say `deleted=true` answers 404 for the record it has a row for, for tasks as
  well as captures, which is why `useTask` keys the deleted read as `["task", id, { deleted }]`,
  under the same first two segments `invalidateTasks` reaches. **Both views multiselect**, from the
  same mode every other list has, and each list owns its box: a capture row uses its leading slot,
  a task row spends its status slot, which on a deleted task is only a glyph. The bar stands where
  the view tabs do, as the Inbox's does, and **a selection never crosses a view** (reset during
  render, so the new view never paints a bar counting rows it does not hold). A row leaving the list drops
  its hold too, or the bar counts what is gone. The bulk calls are **one request per row**, which
  is the cost `POST /v1/trash/empty` exists to spare, so they settle rather than race: eight of
  twelve going through must not be hidden by the ninth failing. Retention is read from the
  workspace and now stands in a **dismissible banner** (`components/ui/banner.tsx`, remembered in
  `localStorage`) rather than a paragraph above the list: it is read once and is chrome every
  visit after. **Restore is only the header button** on both kinds, so each menu is left with
  Delete permanently alone and no rule over it.
- **Emptying the trash is one bounded request the server owns** (#137), `POST /v1/trash/empty`,
  reached from a menu beside the title where Clear processed sits on the Inbox. It confirms and
  has no undo. It takes every deleted capture and task in one transaction, with what cascades
  from a task and any session deleted on its own, and writes **one delete event and one tombstone
  per record**, the same as the per-row permanent deletes, moving `last_purged_at` once. It is
  one route for both kinds and takes **no `before=` cut-off**, unlike Clear Processed: the trash
  is already the set chosen for discarding. The count it reports names captures and tasks only,
  because the sessions it also removed went with their tasks and were never rows there. The
  timed purge behind `purge_after_days` stays separate and still writes neither event nor
  tombstone, because it is the workspace's timer rather than a decision anyone made.

## Activity

- **Activity is a column of cards, one reading each.** The focus calendar and the weekday rhythm
  are two cards side by side rather than two halves of one, since nothing ties the two readings
  together. **The session donut's three parts are the whole of the session time**, so they meet:
  the gap that used to separate them exposed the track behind, which read as a fourth, grey
  slice around whichever part was smallest. A tile caption is a rate, not a sentence, because it
  truncates: the focus tile says what a focus day holds and leaves the day count to the table.
- **A reading on Activity draws itself on arrival.** `hooks/use-on-screen.ts` is one
  `IntersectionObserver` that latches: once seen, stays seen, because a chart redrawing every time
  it scrolled past would be noise. **It reports seen immediately where there is no observer**,
  which is jsdom, or every activity test would be asserting against an empty frame. The sweeps are
  **bounded rather than per-item** (`index / (length - 1) * 240ms`), so a year of days reads at the
  pace a fortnight does instead of taking three hundred delays. The panels pass it down a context
  rather than through props, since `Panel` is the card that knows it has arrived and the bars are
  three components below it.

## Settings

- **Floating Settings is still a route.** On a wide window `WorkspaceLayout` keeps the last address
  that wasn't Settings and hands it to the sidebar and the screen through `AtLocation`, so both carry
  on as if nobody had navigated, while the dialog reads the real one. Anything under the layout that
  asks the router where it is gets the address of the screen it is drawn in. **Escape is stopped at the
  dialog**, because the screens behind listen for it on the window to close their open record. **A screen navigates
  with `useScreenNavigate`**, never `useNavigate`: a request it made can be answered after Settings
  has opened over it, and would take the reader away from where they are.
- **Settings is a centred column of rows in a card, and a limit is a stepper.** `components/ui/number-field.tsx` is
  the control: a minus and a plus either side of the number with the unit inside the group, the
  native spinner turned off, and `type="number"` kept for the keyboard it brings up and the role it
  already carries. One `Row` in `settings.tsx`, inside a `Group`, carries every setting, label and
  sentence against the control, centred on each other whatever height either turns out to be.

## How recent decisions fit together

- **Decided this cycle, and recorded in `docs/frontend-decisions.md` and `docs/spec/web.md`.**
  **Every question closes the way every other card closes**: no Cancel in the footer, a corner
  close, and an outside press that leaves. A Delete permanently question no longer names the
  record, Clear processed says what happens rather than how it feels, and the menu carrying it
  stands only on the Processed view, the way the day's menu stands only on Planned. **One arrival,
  everywhere**, which supersedes the motion clause of the row that set the visual language and
  leaves its radii, scale and colour standing: one keyframe pair, one component, every screen and
  every view and both halves of a split and every state a pane can be in, with the Activity
  readings drawing themselves the first time their card is reached. **In the selection mode a row
  answers for the selection and never for itself**, which is the right-click joining the selection,
  the menu carrying the mode's actions alone, and the row's own actions not rendered. **A deleted
  row stands flush at the margin**, the trash glyph going the way the draft's pen went. **The
  check-in is the ring**, which supersedes the card under it: the question takes the middle the
  time was being counted in and its answers take the row the controls are in, so nothing grows for
  it. **Settings reads from the left and a limit is a stepper.** Smaller: the capture composer asks
  in the task composer's words, and `Close and move what is left...` is `Close and move...`,
  which was overflowing the menu it stood in.
- **Fixed rather than decided, and worth knowing.** The editor was never on the app's palette: the
  names mapped in `index.css` were the shadcn skin's, which it does define, but the colour scheme
  was never passed, so the library read `prefers-color-scheme` and a dark app on a light desktop
  had one light surface in it. A pointer press on a row's label now takes no focus, because a
  browser redraws the ring on a focused element when its window comes back and a clicked row came
  back ringed. **A third party was reading the page**: a tweakcn live-preview script sat in
  `index.html`, self-closing, so HTML parsing swallowed the title and the theme bootstrap as its
  contents, and anything it shipped ran with the page's own privileges over the stored token.
  **One keypress reached two handlers**: the task picker's filter answers Enter by picking the one
  match, and the composer submits on Ctrl or Cmd Enter, so the pair wrote a capture's text over the
  task the pick was replacing; the filter stops the key rather than the form reading
  `defaultPrevented`, which an editor keybinding would also have tripped.
