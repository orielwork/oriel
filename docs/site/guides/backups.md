---
title: "Backups"
description: "Make encrypted backups of Oriel with age, store them off the server, check that they work, and restore them, for Docker and Cloudflare D1."
"og:title": "Back up and restore Oriel: SQLite and Cloudflare D1 | Oriel"
keywords: ["encrypted backups", "age encryption", "SQLite backup", "Cloudflare D1 backup", "restore a backup", "rclone"]
---

How to back up Oriel, keep the copies safe, check them and restore them, for [the container](/guides/self-hosting) and for [Cloudflare](/guides/cloudflare). The steps are the same for both. Only making and restoring the copy differ.

A backup holds everything in Oriel: captures, tasks, steps, sessions and activity, including what is in the trash. It does not hold your token or your settings files.

Three rules make a backup worth having:

- **Encrypt it before it leaves the machine.** It holds everything you have written down.
- **Keep a copy somewhere else.** A backup on the server is lost with the server.
- **Check that it restores.** Until you have, you do not know that it does.

## Set up

You need [age](https://age-encryption.org) to encrypt, on the machine that makes the backups. Make a folder for them, outside any Git repository, and create the keys:

```sh
mkdir -p ~/oriel-backups
chmod 700 ~/oriel-backups
age-keygen
```

It prints two keys:

- **The private key** starts with `AGE-SECRET-KEY-`. It opens the backups, so put it in your password manager and nowhere near them. **If you lose it, nobody can open them.**
- **The public key** starts with `age1`. It can only lock backups, so it is safe to leave on the server. Save it:

```sh
echo "age1..." > ~/oriel-backups/key.pub
```

If the public key starts with `age1pq1`, it is a post-quantum key and needs age 1.3 or newer everywhere you use it. Linux distributions often carry an older one: `age --version` tells you.

## Make a backup

Save the script for your deployment as `~/oriel-backups/backup.sh`, and change the folder on its `cd` line to yours. It either saves a complete backup or stops with an error and saves nothing. It also deletes backups older than 30 days, so change that number if you want to keep them for longer.

### Container

The folder is the one with `docker-compose.yml`. This is safe while Oriel is running:

```bash
#!/usr/bin/env bash
set -euo pipefail
umask 077

cd ~/oriel
out=~/oriel-backups
version=$(docker inspect "$(docker compose ps -q oriel)" --format '{{index .Config.Labels "org.opencontainers.image.version"}}')
name=oriel-$(date +%F-%H%M%S)${version:+-v$version}.db
work=$(mktemp -d "$out/run.XXXXXX")
trap 'rm -rf "$work"' EXIT

docker compose exec -T oriel bun -e '
  import { Database } from "bun:sqlite";
  const db = new Database("/data/oriel.db", { readwrite: true });
  db.run("PRAGMA busy_timeout = 10000");
  db.query("SELECT id FROM workspaces").get();
  await Bun.write(Bun.stdout, db.serialize());
' < /dev/null | gzip | age -R "$out/key.pub" -o "$work/partial"
mv "$work/partial" "$out/$name.gz.age"

find "$out" -name 'oriel-*.age' -mtime +30 -delete
```

The name ends with the version of Oriel that made it, unless you build the image yourself.

This is for the default database file. If you set `ORIEL_DATABASE_URL` to another file, use its path in place of `/data/oriel.db`, here and when you restore. If you set it to a hosted database, use the host's own backups.

### Cloudflare

The folder is your clone, at the version you deployed:

```bash
#!/usr/bin/env bash
set -euo pipefail
umask 077

cd ~/oriel
out=~/oriel-backups
if [ -f "$out/cloudflare.env" ]; then source "$out/cloudflare.env"; fi
name=oriel-$(date +%F-%H%M%S)-$(git rev-parse --short HEAD).sql
work=$(mktemp -d "$out/run.XXXXXX")
trap 'rm -rf "$work"' EXIT

pnpm --filter @oriel/worker exec wrangler d1 export DB --remote --no-schema --output "$work/$name"
grep -q '^INSERT INTO "workspaces"' "$work/$name" || { echo "The export is empty" >&2; exit 1; }
gzip < "$work/$name" | age -R "$out/key.pub" -o "$work/partial"
mv "$work/partial" "$out/$name.gz.age"

find "$out" -name 'oriel-*.age' -mtime +30 -delete
```

Oriel does not answer while the export runs, which should be brief for one person's data. The end of the name is the version of Oriel to restore with. Keep `--no-schema`, because D1 cannot load a full export back.

D1 can also go back to any minute in the last 7 days on the free plan, or 30 on a paid one. That is for undoing a mistake. It lives inside D1, so it is not a backup:

```sh
pnpm --filter @oriel/worker exec wrangler d1 time-travel restore DB --timestamp=<time>
```

### Run it

```sh
chmod 700 ~/oriel-backups/backup.sh
~/oriel-backups/backup.sh
ls -l ~/oriel-backups
```

There is a new file ending in `.age`. Now [check it](#check-a-backup).

## Store it

Copy the `.age` files to another machine or a storage provider, for example with `rclone` or `scp`. For a Cloudflare instance, choose somewhere outside Cloudflare, so that losing the account does not lose both.

Make it part of every backup by adding the copy to `backup.sh`, just above the `find` line, so that nothing is deleted here before it has been copied. With `rclone`, and a remote you have named `remote`:

```sh
rclone copy ~/oriel-backups remote:oriel-backups --include '*.age'
```

The script stops with an error if the copy fails.

Something you delete in Oriel stays in every backup made before that, until the backup itself is deleted. The script only clears the folder on its own machine, so set a limit on the other copy too.

## Do it every day

Run `crontab -e` and add a line. This one runs at 03:15 every night and keeps a log:

```
15 3 * * * $HOME/oriel-backups/backup.sh > $HOME/oriel-backups/backup.log 2>&1
```

Cron looks for programs in fewer places than your shell does. If the log says `command not found`, add a `PATH=` line above it with the output of `echo $PATH`.

**On Cloudflare, the job needs an API token**, because it cannot sign in through a browser. In the Cloudflare dashboard, under **Manage account**, **Account API tokens**, create one for the entire account with one permission: **D1**, **Edit**. Reading is not enough to export. The token can change every D1 database in the account, so guard it, and note when it expires, because the backups stop that day. Save it where the script looks for it:

```sh
(umask 077 && echo 'export CLOUDFLARE_API_TOKEN=<token>' > ~/oriel-backups/cloudflare.env)
```

**Find out when it stops.** A job that fails, or a machine that is off, says nothing. A service such as [Healthchecks](https://healthchecks.io), which you can also host yourself, warns you when a daily signal does not arrive. It gives you an address to call. Put that at the very end of the script, after the copy, so that it is only called when both worked:

```sh
curl -fsS https://hc-ping.com/<your-id>
```

## Open a backup

Checking and restoring both start here. Paste the private key when it waits, press Enter, then Ctrl+D. The key shows on the screen, so clear the terminal afterwards.

```sh
cd ~/oriel-backups && rm -f restore.db restore.sql &&
set -o pipefail &&
age -d -i - <name>.db.gz.age | gunzip > restore.partial && mv restore.partial restore.db
```

That is for the container. For Cloudflare, the last line is:

```sh
age -d -i - <name>.sql.gz.age | gunzip > restore.partial && mv restore.partial restore.sql
```

A damaged backup, or the wrong key, prints an error and leaves no `restore` file.

The file is not encrypted. **Delete it when you are done**, along with `restore.partial` if there is one.

## Check a backup

Do this after setting up, and every few months. It does not touch the Oriel you use.

### Container

In the folder with `docker-compose.yml`:

```sh
docker compose run --rm -T oriel sh -c 'cat > /tmp/check.db && bun -e "
  const db = new (require(\"bun:sqlite\").Database)(\"/tmp/check.db\");
  console.log(db.query(\"PRAGMA integrity_check\").get().integrity_check);
  for (const table of [\"captures\", \"tasks\", \"steps\", \"sessions\"])
    console.log(table, db.query(\"SELECT count(*) AS n FROM \" + table).get().n);
"' < ~/oriel-backups/restore.db
```

It prints `ok` and how much of each it holds.

### Cloudflare

This loads the backup into a database on your own machine and starts Oriel on it. It uses a second folder at the version in the backup's name, so that your clone stays at the version you deployed. From your clone:

```sh
git worktree add --detach ../oriel-check <version> && cd ../oriel-check &&
pnpm install &&
pnpm build &&
pnpm --filter @oriel/worker exec wrangler d1 migrations apply DB --local --persist-to ~/oriel-backups/check &&
pnpm --filter @oriel/worker exec wrangler d1 execute DB --local --persist-to ~/oriel-backups/check --command "delete from d1_migrations" &&
pnpm --filter @oriel/worker exec wrangler d1 execute DB --local --persist-to ~/oriel-backups/check --file ~/oriel-backups/restore.sql &&
pnpm --filter @oriel/worker exec wrangler dev --persist-to ~/oriel-backups/check --var ORIEL_TOKEN:check
```

Open the address it prints and sign in with the token `check`. Stop it with Ctrl+C, then delete `~/oriel-backups/check` and run `git worktree remove ../oriel-check` from your clone. If a command fails, or the first line says the folder already exists, delete both the same way and start again.

## Restore

### Container

This replaces the database in use, so back that one up first if it might matter:

```sh
docker compose stop &&
docker compose run --rm -T oriel sh -c 'cat > /data/restore.partial && test -s /data/restore.partial && rm -f /data/oriel.db-* && mv /data/restore.partial /data/oriel.db' < ~/oriel-backups/restore.db &&
docker compose up -d
```

Each command runs only if the one before it worked, so if the copy fails Oriel stays stopped. Fix the cause and run them again.

Use the version of Oriel the backup came from, or a newer one, which updates the database when it starts. An older one cannot read it.

### Cloudflare

The backup goes into a new database, so the old one stays as it is. In your clone:

1. Run `git switch --detach <version>`, with the version at the end of the backup's name, then `pnpm install`.
2. Create the database: `pnpm --filter @oriel/worker exec wrangler d1 create oriel-restored`. If it offers to change the configuration, say no.
3. In `apps/worker/wrangler.jsonc`, change `database_name` to `oriel-restored`.
4. Create the tables, load the backup and deploy:

```sh
pnpm --filter @oriel/worker exec wrangler d1 migrations apply DB --remote &&
pnpm --filter @oriel/worker exec wrangler d1 execute DB --remote --yes --command "delete from d1_migrations" &&
pnpm --filter @oriel/worker exec wrangler d1 execute DB --remote --yes --file ~/oriel-backups/restore.sql &&
pnpm deploy:cloudflare
```

Each command runs only if the one before it worked. If one fails, do not deploy, or Oriel would start on an empty database. Delete the unfinished database with `pnpm --filter @oriel/worker exec wrangler d1 delete oriel-restored`, and start again from step 2.

The second command clears D1's list of applied migrations, because the backup brings its own.

To go back to the version you had, run `git switch - && pnpm install && pnpm deploy:cloudflare`. If git refuses to switch because of `wrangler.jsonc`, note your changes with `git diff apps/worker/wrangler.jsonc`, run `git restore apps/worker/wrangler.jsonc`, switch, and make them all again before you deploy. Until then, stay on the restored version, because each backup is named after the version your clone is on. Keep the changed `database_name`: every command here follows it. Once you are sure, delete the old database in the Cloudflare dashboard.

### Either way

Sign in and look around, then delete the unencrypted copy: `rm ~/oriel-backups/restore.*`
