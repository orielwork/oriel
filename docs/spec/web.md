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

The client has a token screen. A valid token is stored in `localStorage` and sent as
`Authorization: Bearer <token>`. Logout clears it. There are no accounts or cookie
sessions in v0.1 [D17, F04].

## 3. Layout and navigation

Desktop uses a sidebar. Phone uses four bottom tabs:

| Tab | Holds |
| --- | --- |
| Inbox | Capture and inbox, with Archive nearby |
| Today | Today list and Backlog |
| Focus | The active session |
| More | Close, Stats, Deleted and Settings |

A global capture action is available outside the Inbox screen. When a session is active,
a session bar stays visible on every screen [F05].

## 4. Screens

| Screen | Does |
| --- | --- |
| Login | Enter, test and clear the API token |
| Inbox | Capture, oldest-first inbox, process to task, reference, discard or done now |
| Archive | References and old unprocessed items |
| Today | Today list, create and edit tasks, plan, reorder, complete, drop, start a session |
| Backlog | Open tasks outside today, with a plan-to-today action |
| Focus | Active session, elapsed time, interrupt with a note, break, resume, end, complete the task |
| Close | Day summary, carry unfinished tasks to future dates, return the rest, close, sweep, review |
| Stats | Daily stats for a selected range |
| Deleted | Deleted tasks, and deleted items returned by the item lists, with restore by tombstone token. Sessions deleted with a task restore with it; independent session tombstones are not listed until the API has a tombstone feed |
| Settings | Workspace name and day settings, retention settings, `last_purged_at`, theme, token |

Item and task details open as a page on phone and as a drawer on desktop.

## 5. Interaction rules

- Desktop is keyboard-first: a command palette, a capture shortcut and list shortcuts
  [F08].
- Phone is touch-first: large targets, bottom sheets and no hover-only actions [F08].
- Task actions update optimistically and roll back with a toast on failure [F08].
- Lists show empty, loading and error states. A retry is always available after an error.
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
