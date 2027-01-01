# FAQ

## What is Oriel?

Oriel is an open-source, self-hostable system for turning intentions into action. You capture without interruption, process when you are ready, plan one day at a time, and work in focused sessions.

## Is it ready to use?

Nearly. The v0.1 server and web client are built, and the first release is being prepared. You can already run it from source, or on [Cloudflare](https://orielwork.mintlify.site/guides/cloudflare). The [project board](https://github.com/orgs/orielwork/projects/1) shows the current work.

## How do I run it locally?

See [Quick start](../README.md#quick-start) in the README. To run it for yourself rather than work on it, see [self-hosting](https://orielwork.mintlify.site/guides/self-hosting), and [backups](https://orielwork.mintlify.site/guides/backups) once it holds anything you care about.

## Where is the API documented?

The generated contract is in [`packages/api/openapi.json`](../packages/api/openapi.json). When the server is running, it is also served at `/v1/openapi.json`.

## How do I report a security issue?

Do not open a public issue. Follow the private reporting steps in [SECURITY.md](../SECURITY.md).

## Where do the product and technical decisions live?

Backend and product decisions are in [decisions.md](decisions.md). Frontend decisions are in [frontend-decisions.md](frontend-decisions.md).
