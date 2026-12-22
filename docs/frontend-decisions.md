# Frontend decisions

Web client decisions for Oriel. Backend and product decisions live in
[`decisions.md`](decisions.md). The two logs share no ID space: `D##` stays in
`decisions.md` and `F##` starts here.

A decision that affects both surfaces is written once, in the log that owns it, and
cross-referenced from the other. That keeps it visible in both without two copies that can
drift.

To change a decision, add a row under [Changes](#changes) with a new ID, the ID it
replaces, and why.

## v0.1 web client

| ID | Decision | Choice | Why |
| --- | --- | --- | --- |
| F01 | Client surface | One responsive web client in `apps/web` covers desktop and phone in v0.1. Native mobile and shell clients stay in Later. See D86. | One codebase reaches every screen size the daily loop needs. |
| F02 | API contract | REST and OpenAPI, no tRPC. Generate TypeScript types from `packages/api/openapi.json`, call them with `openapi-fetch`, and wrap the calls in TanStack Query. See D13 and D14. | The API is shared with shortcuts, curl and future non-TypeScript clients; a second internal protocol would split the contract. |
| F03 | UI stack | React, Vite, TypeScript, Tailwind CSS and shadcn/ui on Radix primitives. Supporting utilities include TanStack Query, React Router, React Hook Form, Zod, `cmdk`, `sonner`, `lucide-react`, `date-fns`, `clsx`, `tailwind-merge` and `class-variance-authority`. | Accessible primitives and owned components, without a hand-written component library. |
| F04 | Serving and auth | `apps/server` serves `apps/web/dist` at `/` with an SPA fallback; `/v1` stays the API. The web client asks for the bearer token, stores it in `localStorage`, sends it as `Authorization: Bearer`, and clears it on logout. No cookie session in v0.1. See D17. | One origin, one process and no CORS or second auth path. |
| F05 | Screens and navigation | Screens: Login, Inbox and Archive, Today, Backlog, Focus, Close and Stats, Deleted, Settings. Desktop uses a sidebar; mobile uses Inbox, Today, Focus and More tabs. A global capture action and a session bar are always available. | The screens cover the full loop and the two devices people actually use. |
| F06 | Testing | Vitest, Testing Library and MSW for components and data hooks. A small Playwright smoke flow is added once the main screens settle. Web tasks run through Turborepo with the rest of `pnpm check`, and CI builds the web app with the server. | Behaviour is tested with the tools the repo already uses, and the web build joins one CI path. |
| F07 | PWA and offline | v0.1 is a responsive web app without an offline queue. An installable PWA, service worker, offline capture and replay are Later. | Offline needs queued mutations, replay and conflict rules, not just a service worker. |
| F08 | Design direction | Keyboard-first on desktop and touch-first on mobile: command palette, dense lists with inline actions, quiet neutral colour with one accent, optimistic task updates, clear empty and error states, a minimal Focus screen and no streak pressure. Linear and Notion are interaction references, not visual copies. | Low friction and low visual noise matter more for this audience than decoration. |

## Shared decisions

These are owned by the backend log but shape the web client:

- D13 and D14: the OpenAPI contract is the client boundary.
- D16: cursor pagination drives list hooks.
- D17: the single bearer token is the only auth.
- D72 and D84: workspace settings and `last_purged_at` appear in Settings and sync.
- D83 and D84: a delete returns a tombstone token, which the client offers as an undo. There is no Deleted screen, because no endpoint lists tombstones.

## Changes

| ID | Replaces | Date | Choice | Why |
| --- | --- | --- | --- | --- |
| F09 | F04 | 2026-12-20 | The web client keeps the bearer key in memory for the active session and never writes it to `localStorage`, `sessionStorage`, IndexedDB or another persistent browser store. A reload returns to the login screen. | The key is only needed while the tab is in use, and keeping it out of browser storage limits how long it can be read after the fact. |
| F10 | F09 | 2026-12-21 | The web client keeps the bearer key in `localStorage` under `oriel.session` with an expiry 30 days after login. An expired or malformed entry is discarded, and logout or a 401 removes it. | A reload or a direct link should keep the user signed in, and an expiry bounds how long a stored key can be reused. |
| F11 | F05 | 2026-12-21 | Every screen size navigates with one sidebar: docked beside the work area on desktop, a drawer over it on phones. Four bottom tabs are left to the native clients. The sidebar has two groups. The primary group is the three screens you work in: Inbox, Tasks and Stats, with an unprocessed count allowed on Inbox and on no other row. The screen that holds the day's tasks is called Tasks, not Today, because it also holds the backlog and what is done; Today is its default view. The secondary group, labelled Views, is collapsible and sits below the primary rows. It holds every other surface, each one also reachable from the screen that owns it: Archive (a view of Inbox), Backlog and Done (views of Tasks), Focus (also reached from the session bar) and Triage (also an action on Tasks). Views are carried in the URL as `?view=` and passed through to the matching API parameter. A row's group decides how it is marked, not what it points at: a primary row takes the full mark for its screen and everything under it, including its views and the screens that belong to it such as Focus and Triage, and a row in Views takes the quieter text mark when it is the surface you are on. Later, the user arranges which views appear and which group they live in, and the two marks follow the groups. Every row carries a `G` plus letter sequence, shown in its tooltip. Each screen opens with a two-row header: name, count and actions, then its views and later its filters. Focus is reached from the session bar, which stays visible while a session runs, and a global capture action stays available everywhere. Settings replaces the sidebar's rows with its own sections while it is open, with a way back to the app at the top. There is no Deleted screen and no Deleted section: deleting offers an undo in the moment, carrying the tombstone token, because the API serves no feed that could list deleted records later. | One navigation model for every screen size is less to build, less to learn, and keeps a phone and a laptop on the same mental map; the web client is judged on being usable on a phone, not on feeling native there. Nine flat rows was clutter, but hiding every secondary surface inside its screen left the author hunting for them: two groups separate the places you work from the slices of them, so nothing is hidden and the primary list stays three rows long, and the secondary group collapses when it is in the way. A mark that moved whenever a view changed made the sidebar feel unstable, so the screen keeps the mark and the view only echoes it. Stats keeps a primary row because the evidence ties the benefit to how often progress is monitored, and a count on Inbox is a state cue rather than a score. |
| F12 | F08 | 2026-12-21 | The visual language is fixed as built, and the shared components follow it rather than the preset's defaults. Radii: `rounded-lg` for controls and rows, `rounded-xl` for panels, menus and dialogs, and nothing rounder; the preset's pill buttons and inputs are gone. Scale: an 8px grid, 32px rows, 13px row and header text, 16px icons, 28px icon buttons. Colour stays neutral, with one exception: session states each carry a token (`--status-focus` green, `--status-break` blue, `--status-interrupted` amber, `--status-ended` grey), shown as a dot beside a text label so colour never carries meaning alone. Motion: 200ms on `cubic-bezier(0.32, 0.72, 0, 1)` for the sidebar and drawer, 150ms fades for screens and menus, and nothing longer; navigation itself is never delayed. Every icon-only control has a tooltip naming it, and a shortcut hint when it has one. Motion respects `prefers-reduced-motion`, and Appearance adds a Motion setting of System, Full or Reduced that can override the device. | F08 set the direction but not the values, so each screen was free to invent its own, and the preset's rounder, larger defaults fought the dense list style the daily loop needs. Writing the values down makes the shell the reference and keeps later screens consistent with it. The status colours are the one place where a glance has to carry state, and reduced motion matters more than usual for this audience, so it is both honoured and overridable. |
