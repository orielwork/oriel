# Oriel web client specification

Part of v0.1 [D86]. Frontend decisions are `F##` in
[`../frontend-decisions.md`](../frontend-decisions.md); backend and product decisions are
`D##` in [`../decisions.md`](../decisions.md).

The web client is a responsive single-page app in `apps/web`. It covers the full daily
loop on desktop and phone. Native mobile and shell clients are later, and so is offline
use [F01, F07].

## 1. Stack and boundaries

- React, Vite, TypeScript, Tailwind CSS and shadcn/ui on Radix primitives [F03].
- TanStack Query for server state, React Router for screens, React Hook Form and Zod for
  forms [F03].
- API types are generated from `packages/api/openapi.json` and called with
  `openapi-fetch`. There is no tRPC layer [F02].
- The API remains the only contract for other clients [D13, D14].

## 2. Serving and authentication

`apps/server` serves the built app at `/` and keeps the API under `/v1` [F04]. In
development, Vite proxies `/v1` to the Bun server.

The client has a token screen. A valid token is sent as `Authorization: Bearer
<token>` and kept in browser storage with an expiry, so a reload keeps the session
until it expires. Logout clears it, and a 401 clears it and returns to the token
screen. There are no accounts or cookie sessions in v0.1 [D17, F04, F10].

## 3. Layout and navigation

Every screen size navigates with the same sidebar: docked beside the work area on desktop,
a drawer over it on phones. Bottom tabs wait for the native clients [F11].

The sidebar has two groups and the workspace menu [F11]:

| Group | Rows |
| --- | --- |
| Primary | Inbox, Tasks, Stats: the screens you work in |
| Views | Older, Processed, Deleted, Backlog, Done, Focus |

**Stats stays in v0.1** [D117, F26]. Its row stays in the primary group, and the day-progress
readout below remains the always-visible monitoring in the shell.

The Views group is collapsible and sits below the primary rows. Every row in it is also
reached from the screen that owns it: Older and Processed are views of Inbox,
Backlog and Done are views of Tasks, and Focus is reached from the session bar.
**Deleted is a screen of its own**, with its own two views, because it answers
for records that are in no working list. Views live in the URL as `?view=`.

**Planning a day happens in the day's own list** [F41]. The Planned view is read one day at a
time through `?date=`, a task is given a day from its own row or from the selection bar, the
order of a day is dragged on its rows, and a task leaves a day through `Take off the day`. There
is no planning mode and no second pool beside the list.

**Closing the day is an action on that same list, not a screen** [F70]. A menu beside the
Planned title carries it, shown only while the view is on the workspace's own day, because the
close takes no date. Carrying a single task forward is not part of it: that is
`Move to another day...` on the task's own row, before the close.

A row's group decides how it is marked, not what it points at. A primary row takes the full
mark, a filled background, for its whole screen and everything under it: whichever view is
open, and while Focus is open, Tasks stays marked. A row in Views takes the
quieter mark, the text colour alone, when it is the surface you are on. So switching views
never moves the full mark.

**Counts.** The Inbox row carries a **bounded count** of unprocessed captures: exact from 1 to 9
and `9+` beyond, read from the first page only so loading more never moves it [F24]. **Older is
excluded from it**, because returning after a gap to a badge reading 200 is what makes people
abandon a system. No other row carries a count. Separately, a **quiet day-progress readout sits in the
shell**, reading "3 of 7 done" with focus time optional: no streaks, no celebration, no
colour. It is not a row, which is why it does not break the rule above, and it reads the tasks
table directly rather than any deferred stats machinery [F14]. It sits in the **persistent screen
header** and stays visible across desktop and mobile layouts, whatever the sidebar or the drawer is
doing: neither of those is always on screen, and always visible is the whole reason it is a readout
rather than a screen. **When nothing is planned it shows no fraction**, reading "Nothing planned
for today." instead; the count appears only once the day holds at least one task, so an empty day
is never framed as failure, inactivity or a score. The numbers are `tasks_planned` and
`tasks_done` from `GET /v1/close` [F19, D112].

Every row has a two-key sequence, `G` then its letter, shown in the row's tooltip: Inbox
`G then I`, Tasks `G then T`, Older `G then O`, Processed `G then C`, Deleted `G then X`,
Backlog `G then B`, Done `G then D`, Drafts `G then R`, Stats `G then P`, Focus `G then F`,
Settings `G then S` [F08, F13]. The close has no sequence, being an action rather than a screen.
No two rows share a letter, and a test fails on any repeat rather than leaving a row with a dead
shortcut.

From 768px wide, Settings floats over the screen it was opened from, with its sections in a
column of its own, and closing it returns to that screen and view. On a narrow screen it is a
page, and its sections replace the rows in the drawer, with a way back to the app above them [F73].

The sidebar's header carries the collapse toggle and the capture action, which is available
from every screen. **There is no search**: the palette that sat behind it listed screens and
views the sidebar and the key sequences already reach, so it is gone and searching records is
later work (#158) [F28]. On a phone the sidebar is behind the drawer, so the screen header
carries the capture action as well. The foot carries the session bar and the
workspace menu. While a session is active the bar shows its elapsed time, its state and **the
title of the task it is on**, and opens the Focus screen [F05, F11, F21]. The state keeps its
words whatever else the bar says, and the session's own controls stay on Focus [F21].

Each screen opens with a header of two rows: the screen's name with its count and its
actions, including the primary action (`New capture` on Inbox, `New task` on Tasks) and a
quick-actions menu, then a row carrying the screen's views and, later, its filters [F11].

The capture action opens a composer over `POST /v1/captures` from any screen, and the inbox
queries refresh when it saves [F11]. **The composer never asks for a title**: capture has to
take seconds and involve no decisions, so a title is something collectors set and processing
offers, not something the composer collects [D93].

**The control is a split one, and the button half never asks a question**: clicking it captures
and the `C` shortcut captures, while a caret beside it offers Capture or New task. The phone's
screen-header control carries the same pair. The `New task` action in the Tasks header opens
the same composer the caret does [F23, F27].

**Every form that makes a task is this composer with more rows** [F27]. One shell serves the
capture composer, the new-task composer, making a task from a capture and adding one to a task:
the same card, the same title line, the same expand and close, the same editor for the body and
the same footer, differing only in which controls the footer carries and which rows sit under
the editor. New task asks for a title, a description, a **required first step** on its own line
above the footer, and a deadline beside the attach control [D118], with a **create more** switch
that empties the form and keeps it open. The deadline control is an **hourglass**, not a calendar
glyph, and opens a month grid with Today, Tomorrow and Next week above it; its quick options and
the day it marks are read from the workspace's `current_day`, never from the browser's clock. **None of them carries any planning field**: no day, no
cue, no rank. Making a task from a capture **asks for the title rather than proposing one and
carries the capture's text into the description whole** [D119]; it adds the *already done* tick,
which empties and disables the first step behind it, and it holds each task it collects as a
chip, since one capture is processed in one request. *Not relevant* is a row action and is not
offered in that form. Adding to a task swaps the
title line for a filterable picker over every open task, whatever its day [D140], and says whose description is being replaced.
**The picker reads as the title line it replaces**: the task's name, flush at the card's edge with
no icon ahead of it, and a chevron at the end. Its popover is the frame, so the filter inside it
draws no box of its own.
Neither shows the capture's text back as a preview, because the description they open with is
that text.

**Any of them can park what is in it as a draft** [F30]. A small `Save as draft` control sits in the
header, shown exactly when there is a title, since a task cannot be filed without a name; it
writes the draft, empties the form and closes. **Closing is not parking**: the new-task composer
keeps what is in it, so shutting it to look something up loses nothing. The sweep is the
exception, and rescues only the tasks already set aside behind **create more**, which until then
live only in memory; it says how many it saved and that the capture is still in the inbox. An
already-done entry is written with `status = done`, because a draft cannot be finished.

## 4. Screens

| Screen | Reached from | Does |
| --- | --- | --- |
| Login | No credential | Enter, test and clear the API token |
| Inbox | Sidebar | Capture, oldest-first inbox, and processing: **make a task** (with an *already done* tick and a *create more* switch), **Not relevant**, or **add to a task** through a filterable picker [F16, F17, F27]. A row is one line carrying one label and its age, with its actions over the age on hover and the full set behind an ellipsis or a right-click; a titled capture shows its title, an untitled one shows its text in muted type, the label stands flush at the row's edge outside the selection mode, and it truncates before it can reach either. While it loads, rows of the same geometry stand in its place [F29]. A menu beside the title carries the actions that belong to the list rather than a row, which today is **Clear processed**, shown only while the Processed view is the one on screen [D95, F63] |
| Inbox, Older view | Sidebar, Inbox | Unprocessed captures past the window. The same actions, deliberately dull, and **not counted** in the Inbox badge |
| Inbox, Processed view | Sidebar, Inbox | Everything dealt with, **newest first**, with reopen and delete. For undo and checking an original, not for browsing: no badge, no count |
| Deleted | Sidebar | The trash, built on the Inbox's shape: a tab row with one view per kind, **Captures** and **Tasks**, each the real list for its kind with the same rows and the same skeleton, and **a row opens in this screen's own detail pane rather than navigating to the screen that holds live records** [F31]. Restoring is indefinite and needs no token; delete-permanently confirms. **Both views multiselect**, started from a row's own menu like every other list, with Restore selected and Delete selected permanently in the bar that stands where the view tabs do; a selection never crosses a view, and a partial failure reports what went and what did not [F31, F36]. The task preview is read-only and carries no step list. A menu beside the title carries **Empty trash**, the screen's own action, which confirms and has no undo [D120]. Retention is read from the workspace, and a workspace that purges nothing says so |
| Tasks | Sidebar | The day's list beside the open task's details, two panels with a divider between them [F32]. **Planned is read a day at a time**, `?date=` choosing which and a bare path meaning the workspace's own day; two arrows and a date beside the title move between days, the date opening the picker the row's own day actions use, with a dot under every day that already holds something [F41, F44]. Create and edit tasks, reorder, complete, cancel, start a session. A row is one line carrying a status circle that completes or reopens it, the title with its next action in muted type, and one trailing fact: when it was completed, when a draft was written, when a deleted one was deleted, else **Cancelled** for a cancelled task, else the deadline (named Today or Tomorrow inside a day, and destructive there), else the age. The muted half of the label is the **cue** where there is one and nothing where there is not, shown as the user wrote it with no prefix [F45, F46, F49]. Neither a draft nor a deleted row carries a leading glyph: both stand flush at the margin [F66]. Its actions sit over that fact on hover, with the full set behind an ellipsis or a right-click: **Plan for today** and **Plan for a day...** for a task with no day, **Move to today** and **Move to another day...** once it has one, **Take off the day**, **Cancel task**, **Delete to trash** and, in Planned, a handle that is dragged to a new place or pressed for Move up and Move down [F33, F37, F39, F40, F69]. **A menu beside the title carries the close** while the view is on the workspace's own day: `Close the day`, which confirms with the day's tally and sends what is still open back to the backlog, and `Close and move...`, which picks a later day and carries every open task to it in one `POST /v1/close` [F70]. Drafts live here too, quietly |
| Tasks, Backlog view | Sidebar, Tasks | Every open task that is unplanned or planned before the day being looked at, **newest first**, deadlines shown but not sorted on, with a plan-to-today action. A task planned for a later day is deferred rather than unplanned, so it is not here [D90, D111] |
| Tasks, Done view | Sidebar, Tasks | Tasks already finished or cancelled |
| Task detail | Tasks | Title, markdown description, deadline, **cue** and the ordered **steps**, **all of them editable where they are read**: the title on leaving the field, the description after a pause and on the way out, the steps in place, reordered by dragging that same handle or by the Move up and Move down it opens, and deleted destructively [F35, F38, F40]. The first incomplete step is the next action, read from the list rather than restated under it. Completing an open task and reopening a finished one are header actions beside the menu, and its menu carries the same day actions the row does, with **Cancel task** under them [F69]. Steps are added as the work reveals them; the form never asks you to enumerate them. The tokens carry no labels of their own and stand at one height; the deadline reads destructive when it falls on tomorrow or sooner, which is the only place urgency is admitted [F42]. The planned day is a control that reschedules it, named for the act it performs, and the cue is written here as the sentence it is [F41]. A cancelled task's badge reads **Cancelled** |
| Focus | Sidebar, session bar | The active session as a **ring**: it drains over the session's `planned_focus_minutes` with the time left inside it, and at zero it chimes, takes the overtime colour and counts up with a `+`. Nothing ends: Break becomes the emphasised control and the break's own ring drains over the length the server suggests, after which it chimes again, says **Break's up** and waits for Resume [F53]. **The steps are the second pane of a split screen**, resized by the same divider the Inbox and Tasks use, and a page of their own with a breadcrumb back where the screen cannot split [F61]. The pane is the task's own **`StepList`**, so a step is ticked, renamed, reordered by its handle and deleted exactly as it is on the task; where the panes cannot split, the step being worked on stays on the timer with a link to the rest. The timer half keeps the ring, the task's title and the controls and nothing else: the state's label and the session's running length both live in the sidebar's session bar [F61]. **No description**: that is the task's, not the sitting's [D127]. **Interrupt** stops the focus clock at once and the ring counts the interruption up in its own colour, with **Write it down** opening the capture composer for anyone who wants it; after Resume, the ring carries on from where it stopped and the interrupted time stays on it as a thin inner arc and a line of text [F74, F75]; one **End** asks **Task done?** after it is pressed [F56]; and once focus stops counting the ring itself asks **Still focusing?**, its middle cross-fading from the timer to the question, with the answers taking the row the other controls are in and the late one adding nothing unless its slider is asked to [F57, F67] |
| Stats | Sidebar | Activity: focus, tasks and captures by day for a chosen range from `GET /v1/stats`, with a summary, a daily chart, breakdowns and active days newest first [D80, D117, F26] |
| Settings | Workspace menu | Sections, each a view in the URL: General, Appearance, Focus, Workspace and Activity. Each is a centred column with its heading outside and its settings as rows in one card [F78] |
| Settings, General | Settings | The default home view, the browser's session and its token, and logging out [F79] |
| Settings, Appearance | Settings | Theme and motion for this browser, each system, or set by hand [F12], plus font size, which sidebar rows show, pointer cursors and underlined links [F79] |
| Settings, Focus | Settings | The focus limits and the break length as steppers, with a switch for longer breaks after longer focus, a minus and a plus either side of the number, each written on the way out of its field and never emptied, plus a Chime switch belonging to this browser alone [F58, F68] |
| Settings, Workspace | Settings | The workspace's name, time zone, day start, when the inbox ages out, how long payloads are kept and whether the trash empties itself, all editable, with `last_purged_at` beside the last one. Turning the last one on asks first, because it deletes permanently [F77] |
| Settings, Activity | Settings | Explains the activity log behind the stats and erases it, behind a confirmation, the only client surface for `DELETE /v1/activity` [F77] |

A record's details open as a **second panel beside its list**, never as a sheet over it: the
list is one card, the details another on the trailing edge, and a divider resizes the pair. The
split appears only where both panes fit; below that the details are the screen, with a
breadcrumb back to the list, which is what a phone gets [F32]. The open record is carried in the
URL beside the view, as `?capture=`, `?task=` or `?item=`, so a detail can be reloaded or
shared, and Escape closes it. **Focus is the same shape**, with the session in one pane and the
task's steps in the other, and `?steps=open` naming which of the two a narrow screen is showing
[F61]. That breadcrumb is a **trail**, not one step back: a screen hanging off another names
every level, and the Tasks view a session was started from travels in `?from=` so the way back is
the list you actually came from rather than whichever view a bare `/tasks` opens on [F62].

## 5. Interaction rules

- Desktop is keyboard-first: key sequences to every screen and view, a capture shortcut, a
  new-task shortcut and list shortcuts [F08]. The palette that was the keyboard path is gone,
  and the sequences are what reach the screens now [F28].
- Phone is touch-first: large targets, bottom sheets and no hover-only actions [F08]. The
  sidebar drawer traps focus while it is open, closes on Escape and returns focus to the
  control that opened it. **A row's hover actions are an addition, never the only way**: the
  same actions are in the row's menu and on the record's own detail [F29].
- **Selecting rows is a mode, and every list view has it** [F36]. Nothing stands on a row until
  it starts: the row's own menu carries `Select`, which enters the mode holding that row, and only
  then does every row in the list carry a box. In the mode the row toggles its own hold instead of
  opening the record, **its own actions are gone from the trailing slot and from its menu, which
  carries the mode's actions alone**, and a right-click adds the row under the cursor to the
  selection before opening that menu [F65]. The bar takes the view tabs' row with the count, `Select all`, `Invert`,
  the actions and the way out; Escape or `Clear selection` leaves, and emptying the selection does
  not. An action runs on the held rows that can take it, one request per row, and reports a settled
  count rather than racing; where every row went, the toast carries the one undo that reverses it.
  A selection never crosses a view. On Tasks the bar carries **Move selected to a day** beside
  Move selected to today, which opens the same day picker a row's own day action does, so a group
  is assigned to one day in a single pass, and **Take selected off the day** beside them, which is
  how a day that has passed is emptied by hand [F39, F69].
- **There is no plan mode** [F41]. Choosing a day's tasks is `Plan for today` and
  `Plan for a day...`, moving them afterwards is `Move to today` and `Move to another day...`,
  ordering them is the row's drag handle, taking one off is `Take off the day`, and the cue is
  `Set a cue...` in the row's menu, written in place in the detail panel and shown on a planned
  row where its next action would be.
- **The words name the act, in every surface that offers it** [F69]. A task with no day is
  planned for one; a task that has one is moved to another or taken off the day; and a task you
  have decided against is cancelled, which is the word on the row, in the panel's badge, in the
  Done view and in Activity, wherever the API says dropped.
- **A reorder handle answers two gestures and the split is five pixels** [F40]. Moving further than
  that drags the row to a new place; releasing without moving opens Move up and Move down. The drag
  is the pointer's and the menu is the keyboard's. `touch-action: none` is set on the handle alone,
  so the list still scrolls on a phone, and because a touch screen cannot hover a row's actions
  stand rather than hide there, a task row giving up its trailing fact while they do. The drop is
  applied by the handler the drop calls, in that same commit, which is what dnd-kit assumes when
  it compensates for a list changing under a drop; the mutation carries the snapshot it rolls back
  to [F48, F51].
- **One calendar wherever a day is chosen** [F45]: the same 40px grid and quick options in the
  deadline popover, the day nav, the day dialog a row opens and the one the close opens, with a
  dot under every day that holds open work. The planning grid refuses a day that has passed and
  the close's grid refuses the day it is closing, quick options included; a deadline in the past
  is a fact and is refused nowhere [F70].
- **A screen's notice is a strip in its chrome**, between the header and the scrolling list, and
  dismissal is remembered [F47].
- Task actions update optimistically and roll back with a toast on failure [F08].
- **A save that fails gives back what was typed.** The error offers **Open again**, which reopens
  the form with everything in it, and only the tasks that failed when several were being saved. It
  stays until it is used or dismissed. The task panel keeps a refused description as typed and
  offers **Try again** [F71].
- Lists show empty, loading and error states. A retry is always available after an error. A
  loading list is drawn as rows of the list's own geometry, so the real rows rise in where the
  placeholders stood rather than arriving somewhere else [F29, F64].
- Deleting shows an undo in the toast. The delete answers `204` with no body, and the
  restore's token is optional, so the undo restores by id and reads nothing back [D108].
  **Past the toast, the Deleted view is how anything is restored**, indefinitely and
  without a token, since picking a row identifies it [F13, F22]. A session deleted on its own is
  the exception: it is in no list, so it is reversible only while its toast is up. Reversing
  a Clear Processed is the one restore that sends a token, the batch token the clear
  returned, and it restores the trash rows carrying it one by one.
- **Emptying the trash is one request, and the only action on that screen that is not a row's.**
  It sits beside the title where Clear processed sits on the Inbox, confirms first, names the
  steps and sessions that go with the tasks, and says plainly that nothing comes back. The count
  it reports is captures and tasks: the sessions it also removed went with the tasks they
  belonged to and were never rows here [D120].
- **Deleting permanently always confirms, and the confirmation names what goes.** The API takes
  a live row as readily as a tombstoned one and keeps no undo, so nothing but the client stands
  between the action and the data [D110]. A task names its steps and sessions, since those go
  with it, and a running session is ended by the removal rather than left behind. It does not name
  the record itself: the question was asked from the row that record is on [F63].
- **A question closes the way every other card closes** [F63]. There is no Cancel button in a
  confirmation: leaving is the corner close control, and pressing outside the card leaves too, so
  the only button in the footer is the act being asked about.
- **One arrival, everywhere** [F64, F72]. Anything coming onto a screen rises a short distance
  while fading in; anything a change of screen or view replaces goes back down while fading out
  first. Between screens the panels only fade, and the content inside them is what moves. One
  definition serves every screen, every view inside one, both halves of a split, and every state a pane can be in, the
  skeleton and the error view included. A change of state within one view skips the leaving half,
  so content is never held back behind a fade. On Activity each reading draws itself the first
  time its card is scrolled to.
- **"Today" is what the screen says; `planned` is what the query asks for** [D111]. The API view
  was renamed once a date could be supplied, and the sidebar keeps its own words. The client
  reads the day from the workspace's `current_day` rather than the device's clock, and a cached
  task list is keyed by the date it was asked for, or one day's list would be served under
  another. A tab left open past the day boundary refetches the workspace rather than planning
  into yesterday.
- **Undoing a processing replays from the response**, which names the capture and every task
  it created. There is no operation token to hold [D98].
- The Focus screen hides everything that is not the session [F08]. Adding a step mid-session
  fits inside that rule rather than widening the screen: a button reveals one field and closes
  again once the step is written, and completed steps are counted rather than listed [F20, F54].
  **A count is never a control**: a line that opens onto a list must have something to open onto,
  so finished steps are plain text and the only thing you can press is the step itself [F59].
- **The ring suggests and never enforces**, which is the rule the evidence actually supports: no
  break technique beat the others, so the structure is offered and the person overrides it. Past
  the ring is its own hue and never the destructive one, since the only place urgency is admitted
  is a deadline inside a day [F42, F53].
- No streak counters, guilt copy or overdue styling [D31, F08]. The day-progress readout is
  monitoring, not a score: it reports where the day stands rather than pushing the user to
  finish, and it never celebrates and never resets anything [F14, F19].
- **A link in a capture always gets a preview card, and the card always says what the link
  points at.** The kind is read from the address: a known host names its service, a file
  extension names the resource and means the browser can read its own metadata (an image
  previews itself and reports its dimensions, a video shows a frame and its running time, an
  audio file reports its running time), and anything else is a page, described by the metadata
  the page carries, read through a third-party reader. A page that carries none falls back to
  its host. When there is no picture to show, the card shows the icon for its kind rather than
  an empty frame, so the card is the same shape whatever the link turns out to be.
- **Clear Processed asks first and offers no undo of its own.** It is one bounded request the
  server owns, and it answers with a count rather than the rows it moved, so the toast reports
  how many went to the trash and the Deleted view is where any of them comes back from. **It is
  inert where there is nothing processed**, which the client asks of one row rather than of the
  page the Processed view would load; until that answer is in, the control stays live, because
  not knowing is not the same as knowing there is none.
- Text that comes from the user is rendered as text, never as HTML. A task's description is
  markdown, so it is rendered through a sanitising renderer rather than raw [D91].

## 6. Data and polling

Clients poll; there is no real-time sync in v0.1 [D02]. The active session and today list
poll while their screens are visible. A mutation refetches the affected queries.

Pagination uses the API cursors [D16]. Filters live in the URL so a screen can be
reloaded or shared.

## 7. PWA and offline

v0.1 ships a responsive web app without an offline queue. A web manifest and installable
shell may be added during polish. A service worker, cached shell, offline capture,
replay and conflict handling are a later task [F07].

## 8. Testing

- Component and hook tests with Vitest, Testing Library and MSW [F06].
- A Playwright smoke flow after the main screens settle [F06].
- Web lint, typecheck and tests run through Turborepo with `pnpm check`. CI runs
  `pnpm build` separately [F06].
