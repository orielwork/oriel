# Later

Work that is agreed in shape but deliberately not in v0.1. One line each: what to
do, and where the reasoning already lives. Delete a row when it ships; don't
repeat the reasoning here, link the decision instead.

## Repo

| Item | What it means |
| --- | --- |
| Banner | `assets/banner.png`, then uncomment the `<img>` at the top of `README.md`. |
| Contributor agreement | The lightweight CLA [D05], in place before the first outside pull request is merged. `CONTRIBUTING.md`, `CODE_OF_CONDUCT.md` and `DEVELOPERS.md` are already written. |
| Dependabot | Add the `docker` ecosystem once there is a Dockerfile. |
| Shared rate-limit store | `rate-limiter-flexible` keeps its counters in the process [D54]. The first deployment that runs more than one instance needs a shared store. |

## Docs site

A Mintlify site covering both audiences: user docs (self-hosting, the HTTP API,
the daily loop) and developer docs (layout, adding a route, the state machines).

- It renders from this repo, so the site's pages and this `docs/` tree have to
  share a root without the spec, decisions and research becoming public pages.
  Settle that split before writing any page.
- The API reference comes from `packages/api/openapi.json`, which `pnpm openapi`
  already keeps current [D56]. Point Mintlify at that file rather than writing
  endpoint pages by hand.
- `docs/spec/v0.1.md` and `docs/decisions.md` stay the source of truth. Site
  pages explain and link; they never restate a decision, or they drift.

## Containers

No container image in v0.1 [D48]. When one lands, it lands as a set:

| File | What it is |
| --- | --- |
| `Dockerfile` | `oven/bun` base, `pnpm build`, runs `bun dist/index.js`. |
| `.dockerignore` | `node_modules`, `.git`, `dist`, `.turbo`, `.env*`, docs. |
| `docker-compose.yml` | What a self-hoster runs: the published image, a volume for the SQLite file, `ORIEL_TOKEN` from the environment. |
| `docker-compose.local.yml` | The same stack built from source, for working on it. |
| `.github/workflows/docker-check.yml` | Builds the image on pull requests into `develop` and `main`, and does not publish. |
| `.github/workflows/publish.yml` | On a release tag, pushes to `ghcr.io/orielwork/oriel` with the version and `latest`. Needs `packages: write`. |

## Clients

Web, mobile and shell clients are out of v0.1 scope [D02] and get their own
repos or `apps/` entries once the API is stable.

## Repository settings

Done: `main` and `develop` are pushed, `develop` is the default branch, and `main`
is protected (pull request required, `check` and `Branch flow` must pass, strict,
admins included, no force pushes or deletions).

Outstanding, and it blocks `release.yml`:

| What | Why it is stuck |
| --- | --- |
| Workflow write permissions | The `orielwork` organisation forces `GITHUB_TOKEN` to read-only, and a repository cannot override it. Until an org owner sets **Organisation settings → Actions → General → Workflow permissions** to read and write, with "Allow GitHub Actions to create and approve pull requests" ticked, the release workflow cannot push the version bump or open the promotion pull request. |

`develop` is deliberately unprotected: the release workflow pushes the version bump
commit to it. Protecting it means either a ruleset that bypasses GitHub Actions, or
changing `release.yml` to open a pull request into `develop` instead of pushing.
