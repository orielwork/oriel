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
| Views | Older, Processed, Deleted, Backlog, Done, Focus, Close |

**Stats stays in v0.1** [D117, F26]. Its row stays in the primary group, and the day-progress
readout below remains the always-visible monitoring in the shell.

The Views group is collapsible and sits below the primary rows. Every row in it is also
reached from the screen that owns it: Older, Processed and Deleted are views of Inbox,
Backlog and Done are views of Tasks, Focus is reached from the session bar, and Close is an
action on Tasks. Views live in the URL as `?view=`.

**Planning is a mode on Tasks, not a row** [F13]. It shows the chosen day's list and the
candidate pool together, candidates being open tasks that are unplanned or planned for an
earlier day. It cannot be a date field on a task page: planning is a day-level act, so the
surface has to show the day and its candidates at once, and committing one task at a time is
how a day gets overcommitted.

**Triage is renamed Close** [F13]. Its sweep and review controls are gone with the endpoints
they called, leaving the close itself, which is what the screen was always for.

A row's group decides how it is marked, not what it points at. A primary row takes the full
mark, a filled background, for its whole screen and everything under it: whichever view is
open, and while Focus or Close is open, Tasks stays marked. A row in Views takes the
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
Close `G then E`, Settings `G then S` [F08, F13]. No two rows share a letter, and a test
fails on any repeat rather than leaving a row with a dead shortcut.

Settings replaces the sidebar's rows with its own sections while it is open, with a way
back to the app above them. Switching between the app's rows and the settings sections
animates.

The sidebar's header carries the collapse toggle, search and the capture action, which is
available from every screen. The search control and the `Ctrl K` shortcut open the command
palette [F25]. On a phone the sidebar is behind the drawer, so the screen
header carries the capture action as well. The foot carries the session bar and the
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
screen-header control carries the same pair. **New task opens a composer over `POST /v1/tasks`
asking for a title and a first step and nothing else**, since those are what a task cannot be
open without; a day, a deadline and a cue are decided on the Tasks screen. The `New task` action
in the Tasks header opens that same composer [F23].

## 4. Screens

| Screen | Reached from | Does |
| --- | --- | --- |
| Login | No credential | Enter, test and clear the API token |
| Inbox | Sidebar | Capture, oldest-first inbox, and processing: **make a task** (with an *already done* tick and a *create more* switch), **Not relevant**, or **add to a task** through a filterable picker [F16, F17] |
| Inbox, Older view | Sidebar, Inbox | Unprocessed captures past the window. The same actions, deliberately dull, and **not counted** in the Inbox badge |
| Inbox, Processed view | Sidebar, Inbox | Everything dealt with, **newest first**, with reopen and delete. For undo and checking an original, not for browsing: no badge, no count |
| Inbox, Deleted view | Sidebar, Inbox | The trash: deleted captures and tasks in one view, each under its own heading, restorable indefinitely, with delete-permanently per row. Retention is read from the workspace, and a workspace that purges nothing says so. Emptying the trash in one action waits on an endpoint for it (#137) |
| Tasks | Sidebar | The day's list, create and edit tasks, reorder, complete, drop, start a session. Drafts live here too, quietly |
| Tasks, Plan mode | Action on Tasks | The chosen day's list and the candidate pool together. Writes the day, the order and the if-then cue, laid out as a sentence [F13, F15] |
| Tasks, Backlog view | Sidebar, Tasks | Every open task that is unplanned or planned before the day being looked at, **newest first**, deadlines shown but not sorted on, with a plan-to-today action. A task planned for a later day is deferred rather than unplanned, so it is not here [D90, D111] |
| Tasks, Done view | Sidebar, Tasks | Tasks already finished or dropped |
| Task detail | Inbox, Tasks | Title, markdown description, and the ordered **steps**. The first incomplete step is the next action. Steps are added as the work reveals them; the form never asks you to enumerate them |
| Focus | Sidebar, session bar | Active session on the task's current step, elapsed time, interrupt with a note, break, resume, end, complete the task, and add a step as it is discovered. The current step stands under **Now** with the only Done control, the ones behind it under **Then**, and finished steps are counted rather than listed; adding one is a disclosure, not a standing field [F20] |
| Close | Sidebar, action on Tasks | Day summary, carry unfinished tasks to future dates, return the rest, close. Renamed from Triage, and its sweep and review controls are gone with the endpoints [F13] |
| Stats | Sidebar | Daily stats for a chosen date range from `GET /v1/stats` (screen UI still pending) [D80, D117, F26] |
| Settings | Workspace menu | Sections, each a view in the URL: General, Appearance, Workspace and Activity |
| Settings, General | Settings | The browser's session and its token, and logging out |
| Settings, Appearance | Settings | Theme and motion for this browser, each system, or set by hand [F12] |
| Settings, Workspace | Settings | Workspace name, day settings, retention settings and `last_purged_at` |
| Settings, Activity | Settings | Explains the activity log behind the stats and erases it, the only client surface for `DELETE /v1/activity` |

Item and task details open as a page on phone and as a drawer on desktop. The open record
is carried in the URL beside the view, as `?item=`, so a detail can be reloaded or shared.

## 5. Interaction rules

- Desktop is keyboard-first: a command palette, a capture shortcut and list shortcuts
  [F08].
- Phone is touch-first: large targets, bottom sheets and no hover-only actions [F08]. The
  sidebar drawer traps focus while it is open, closes on Escape and returns focus to the
  control that opened it.
- Task actions update optimistically and roll back with a toast on failure [F08].
- Lists show empty, loading and error states. A retry is always available after an error.
- Deleting shows an undo in the toast. The delete answers `204` with no body, and the
  restore's token is optional, so the undo restores by id and reads nothing back [D108].
  **Past the toast, the Deleted view is how anything is restored**, indefinitely and
  without a token, since picking a row identifies it [F13, F22]. A session deleted on its own is
  the exception: it is in no list, so it is reversible only while its toast is up. Reversing
  a Clear Processed is the one restore that sends a token, the batch token the clear
  returned, and it restores the trash rows carrying it one by one.
- **Deleting permanently always confirms, and the confirmation names what goes.** The API takes
  a live row as readily as a tombstoned one and keeps no undo, so nothing but the client stands
  between the action and the data [D110]. A task names its steps and sessions, since those go
  with it, and a running session is ended by the removal rather than left behind.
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
  again once the step is written, and completed steps are counted rather than listed [F20].
- No streak counters, guilt copy or overdue styling [D31, F08]. The day-progress readout is
  monitoring, not a score: it reports where the day stands rather than pushing the user to
  finish, and it never celebrates and never resets anything [F14, F19].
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
