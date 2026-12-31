# Running Oriel on Cloudflare

This puts your own Oriel on Cloudflare's free plan: a Worker for the API, the web client beside it, and a D1 database. To run it on your own machine instead, see [self-hosting](self-hosting.md).

You need a Cloudflare account, and a clone of this repository with the tools from the [quick start](../README.md#quick-start).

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
- `secret put` asks for the token. Generate one with the command below and keep it somewhere safe, because Cloudflare will not show it again. **The address is public, so the token is all that protects it.** Until it is set, the API refuses everyone.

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

```sh
pnpm --filter @oriel/worker exec wrangler d1 export DB --remote --no-schema --output "$PWD/oriel-$(date +%F).sql"
git rev-parse HEAD
```

The file holds everything you have captured, unencrypted, so keep it private and off Cloudflare. Oriel does not answer while the export runs. Note the commit beside it: restoring needs the same version of Oriel. Keep `--no-schema`, because D1 cannot load a full export back.

To restore, check out that commit, then load the file into a new database, so the old one stays as it is:

1. Create it: `pnpm --filter @oriel/worker exec wrangler d1 create oriel-restored`
2. In `apps/worker/wrangler.jsonc`, change `database_name` to `oriel-restored`.
3. Create the tables, load the file and deploy:

```sh
pnpm --filter @oriel/worker exec wrangler d1 migrations apply DB --remote
pnpm --filter @oriel/worker exec wrangler d1 execute DB --remote --command "delete from d1_migrations"
pnpm --filter @oriel/worker exec wrangler d1 execute DB --remote --file "$PWD/oriel-<date>.sql"
pnpm deploy:cloudflare
```

The second command clears D1's own list of applied migrations, which the file brings with it. Afterwards, `git switch -` takes you back to the branch you were on, ready for the next upgrade. Keep the changed `database_name`: every command here follows it.

To undo a recent mistake, D1 can also go back to any minute in the last seven days on the free plan:

```sh
pnpm --filter @oriel/worker exec wrangler d1 time-travel restore DB --timestamp=<time>
```

That lives inside D1, so it is not a backup.

## Limits of the free plan

One person's use fits comfortably, with two numbers worth knowing. The Worker gets 10 ms of processor time for each request, and D1 allows 100,000 rows written a day. If something fails only on long date ranges or a very large trash, the first is the likely cause. `pnpm --filter @oriel/worker exec wrangler tail` shows the errors as they happen.

## Try it locally

`pnpm build && scripts/smoke-worker.sh` runs the Worker and an empty database on your machine and checks the main loop.
