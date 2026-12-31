# Docs

Pages for people using Oriel are in [`site/`](site), which is what the docs site publishes. Everything else here is for working on Oriel.

- [v0.1 spec](spec/v0.1.md): product behaviour, data model, state transitions, and API.
- [Web spec](spec/web.md): web client screens and interaction rules.
- [Decisions](decisions.md): backend and product decisions.
- [Frontend decisions](frontend-decisions.md): frontend decisions.
- [API contract](../packages/api/openapi.json): generated OpenAPI document.
- [Self-hosting](site/guides/self-hosting.md): running Oriel from the container image, with HTTPS and upgrades.
- [Cloudflare](site/guides/cloudflare.md): running your own instance on Workers and D1.
- [Backups](site/guides/backups.md): making, storing, checking and restoring them, on both.
- Notes for changing the code: [invariants](notes/invariants.md), [web client](notes/web.md), [server and deployment](notes/server.md).
- [Research](research.md): evidence behind the product behaviour.
- [Security](../SECURITY.md): how to report a vulnerability.
