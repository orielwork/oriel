---
title: "Cloudflare"
description: "Deploy your own Oriel to Cloudflare Workers with a D1 database, set your token and time zone, and keep it up to date."
"og:title": "Deploy Oriel to Cloudflare Workers and D1 | Oriel"
keywords: ["Cloudflare Workers", "Cloudflare D1", "deploy to Cloudflare", "serverless task manager", "wrangler"]
---

This puts your own Oriel on Cloudflare, on any Workers plan: a Worker for the API, the web client beside it, and a D1 database. To run it on your own machine instead, see [self-hosting](/guides/self-hosting).

You need a Cloudflare account, and a clone of this repository with the [tools for developing it](https://github.com/orielwork/oriel/blob/develop/DEVELOPERS.md#prerequisites).

## Set it up

Run these from the root of the clone:

```sh
pnpm install
pnpm --filter @oriel/worker exec wrangler login
pnpm --filter @oriel/worker exec wrangler d1 create oriel
pnpm deploy:cloudflare
pnpm --filter @oriel/worker exec wrangler secret put ORIEL_TOKEN
```

- If `d1 create` offers to add the database to the configuration, say no. It is found by its name, `oriel`.
- `pnpm deploy:cloudflare` builds the web client, applies the database migrations and deploys. It prints the address, which looks like `https://oriel.<your-subdomain>.workers.dev`.
- `secret put` asks for the token. Generate one with the command below and keep it somewhere safe, because Cloudflare will not show it again. **The address is public, so the token is all that protects it.** Until it is set, the API refuses everyone. A new token can take a minute or so to start working.

```sh
node -e 'console.log(require("node:crypto").randomBytes(32).toString("hex"))'
```

Open the address and sign in with the token. Oriel starts in UTC, and the time zone decides when your day turns over, so set yours:

```sh
curl -X PATCH https://oriel.<your-subdomain>.workers.dev/v1/workspace \
  -H "Authorization: Bearer <your token>" -H "Content-Type: application/json" \
  -d '{"time_zone": "Europe/London"}'
```

## Upgrade

Take a backup first, then:

```sh
git pull
pnpm install
pnpm deploy:cloudflare
```

`pnpm --filter @oriel/worker exec wrangler rollback` goes back to the previous version of the Worker. It does not undo a migration.

## Back up and restore

D1 keeps a history of its own, inside Cloudflare: 7 days on the free plan, 30 on a paid one. For copies of your own, [Backups](/guides/backups) has a script that makes an encrypted one, and the steps to schedule, check and restore it.

## Limits

One person's use fits comfortably on any plan. The free plan has two limits worth knowing: the Worker gets 10 ms of processor time for each request, and D1 allows 100,000 rows written a day. Paid plans allow more of both; after upgrading, run `pnpm deploy:cloudflare` again, because a deployed Worker keeps the limit it was deployed with. If something fails only on long date ranges or a very large trash, the first is the likely cause. `pnpm --filter @oriel/worker exec wrangler tail` shows the errors as they happen.

## Try it locally

`pnpm build && scripts/smoke-worker.sh` runs the Worker and an empty database on your machine and checks the main loop.
