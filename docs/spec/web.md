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
| Views | Archive, Backlog, Done, Focus, Triage |

The Views group is collapsible and sits below the primary rows. Every row in it is also
reached from the screen that owns it: Archive is a view of Inbox, Backlog and Done are views
of Tasks, Focus is reached from the session bar, and Triage is an action on Tasks. Views live
in the URL as `?view=`.

A row's group decides how it is marked, not what it points at. A primary row takes the full
mark, a filled background, for its whole screen and everything under it: whichever view is
open, and while Focus or Triage is open, Tasks stays marked. A row in Views takes the
quieter mark, the text colour alone, when it is the surface you are on. So switching views
never moves the full mark. The Inbox row may carry a count of unprocessed items; no other
row carries a count.

Every row has a two-key sequence, `G` then its letter, shown in the row's tooltip: Inbox
`G then I`, Tasks `G then T`, Stats `G then P`, Archive `G then A`, Backlog `G then B`, Done
`G then D`, Focus `G then F`, Triage `G then R`, Settings `G then S` [F08, F11].

Settings replaces the sidebar's rows with its own sections while it is open, with a way
back to the app above them. Switching between the app's rows and the settings sections
animates.

The sidebar's header carries the collapse toggle, search and the capture action, which is
available from every screen. On a phone the sidebar is behind the drawer, so the screen
header carries the capture action as well. The foot carries the session bar and the
workspace menu. While a session is active the bar shows its elapsed time and state and
opens the Focus screen [F05, F11].

Each screen opens with a header of two rows: the screen's name with its count and its
actions, including the primary action (`New item` on Inbox, `New task` on Tasks) and a
quick-actions menu, then a row carrying the screen's views and, later, its filters [F11].

The capture action opens a composer over `POST /v1/items` from any screen, and the inbox
queries refresh when it saves [F11].

## 4. Screens

| Screen | Reached from | Does |
| --- | --- | --- |
| Login | No credential | Enter, test and clear the API token |
| Inbox | Sidebar | Capture, oldest-first inbox, process to task, reference, discard or done now |
| Inbox, Archive view | Sidebar, Inbox | References and old unprocessed items |
| Tasks | Sidebar | The day's list, create and edit tasks, plan, reorder, complete, drop, start a session |
| Tasks, Backlog view | Sidebar, Tasks | Every open task not planned for today, including days ahead, with a plan-to-today action |
| Tasks, Done view | Sidebar, Tasks | Tasks already finished or dropped |
| Focus | Sidebar, session bar | Active session, elapsed time, interrupt with a note, break, resume, end, complete the task |
| Triage | Sidebar, action on Tasks | Day summary, carry unfinished tasks to future dates, return the rest, close, sweep, review. The client calls this screen Triage; the API keeps `POST /v1/close` |
| Stats | Sidebar | Daily stats for a selected range |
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
- Deleting shows an undo in the toast. The delete answers `204` with no body, so the client
  reads the record back with `?deleted=true` to get its `deletion_token`, and restores with
  that. No screen lists deleted records: a view can be asked for deleted items and tasks,
  but a session deleted on its own is not listed anywhere [F11].
- The Focus screen hides everything that is not the session [F08].
- No streak counters, guilt copy or overdue styling [D31, F08].
- Text that comes from the user is rendered as text, never as HTML.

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
