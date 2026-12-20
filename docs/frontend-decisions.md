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
- D83 and D84: tombstones and restore drive the Deleted screen.

## Changes

| ID | Replaces | Date | Choice | Why |
| --- | --- | --- | --- | --- |
