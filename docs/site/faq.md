---
title: "FAQ"
description: "Short answers to common questions about Oriel."
---

## What is Oriel?

Oriel is an open-source, self-hostable system for turning intentions into action. You capture without interruption, process when you are ready, plan one day at a time, and work in focused sessions.

## Is it ready to use?

Nearly. The v0.1 server and web client are built, and the first release is being prepared. You can already run it from source, or on [Cloudflare](/guides/cloudflare). The [project board](https://github.com/orgs/orielwork/projects/1) shows the current work.

## How do I run it locally?

To use it, follow [self-hosting](/guides/self-hosting) or [Cloudflare](/guides/cloudflare), and set up [backups](/guides/backups) once it holds anything you care about. To work on the code, follow [DEVELOPERS.md](https://github.com/orielwork/oriel/blob/develop/DEVELOPERS.md).

## Where is the API documented?

[Using the API](/api) explains the basics, and every endpoint has its own page beside it. Your own server also describes itself at `/v1/openapi.json`.

## How do I report a security issue?

Do not open a public issue. Follow the private reporting steps in [SECURITY.md](https://github.com/orielwork/oriel/blob/develop/SECURITY.md).

## Where do the product and technical decisions live?

Backend and product decisions are in [decisions.md](https://github.com/orielwork/oriel/blob/develop/docs/decisions.md). Frontend decisions are in [frontend-decisions.md](https://github.com/orielwork/oriel/blob/develop/docs/frontend-decisions.md).
