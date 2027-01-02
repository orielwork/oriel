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

You need two keys: one that locks backups and one that opens them. Nothing has to be installed for this beyond what runs Oriel.

**Container**, in the folder with `docker-compose.yml`:

```sh
docker compose exec oriel bun dist/backup.js keys
```

**Cloudflare**, in your clone:

```sh
pnpm backup:cloudflare keys
```

It prints both:

- **The private key** starts with `AGE-SECRET-KEY-`. It opens the backups, so put it in your password manager and nowhere else. **If you lose it, nobody can open them.**
- **The public key** starts with `age1`. It can only lock backups, so it is safe to leave on the server. Add the line it gives you to `.env`, in the same folder.

With the container, run `docker compose up -d` so that it reads the new line.

Backups older than 30 days are deleted each time a new one is made. To keep them for longer, set `ORIEL_BACKUP_KEEP_DAYS` in `.env`.

## Make a backup

Each command saves a complete backup, or stops with an error and saves nothing.

### Container

This is safe while Oriel is running:

```sh
docker compose exec oriel bun dist/backup.js
docker compose cp oriel:/data/backups/. ./backups
```

The first command makes the backup beside the database. The second copies every backup to a folder called `backups` on your machine. The name ends with the version of Oriel that made it.

This is for a database in a file, which is the default. If you set `ORIEL_DATABASE_URL` to a hosted database, use the host's own backups.

### Cloudflare

Run this in your clone, at the version you deployed:

```sh
pnpm backup:cloudflare
```

It saves to `oriel-backups` in your home folder. Set `ORIEL_BACKUP_DIR` in `.env` to use another one. The end of the name is the version of Oriel to restore with. Oriel does not answer while the export runs, which should be brief for one person's data.

D1 can also go back to any minute in the last 7 days on the free plan, or 30 on a paid one. That is for undoing a mistake. It lives inside D1, so it is not a backup:

```sh
pnpm --filter @oriel/worker exec wrangler d1 time-travel restore DB --timestamp=<time>
```

## Store it

Copy the `.age` files to another machine or a storage provider, by hand or with a program such as [rclone](https://rclone.org), which runs on every system. For a Cloudflare instance, choose somewhere outside Cloudflare, so that losing the account does not lose both.

Something you delete in Oriel stays in every backup made before that, until the backup itself is deleted. Oriel only clears its own folder, so set a limit on the other copies too.

## Do it every day

Have your system run the same commands on a schedule: cron or a systemd timer on Linux, launchd or cron on macOS, Task Scheduler on Windows. With cron, `crontab -e` and a line like this one runs at 03:15 every night, copies the backups out of the container and keeps a log:

```
15 3 * * * cd $HOME/oriel && docker compose exec -T oriel bun dist/backup.js > backup.log 2>&1 && docker compose cp oriel:/data/backups/. ./backups >> backup.log 2>&1
```

Change the folder to yours. For Cloudflare, `cd` to your clone and run `pnpm backup:cloudflare > backup.log 2>&1` instead. Copying the backups to another machine needs a schedule too, so add that command to the end in the same way. Cron looks for programs in fewer places than your shell does. If the log says `command not found`, add a `PATH=` line above it with the output of `echo $PATH`.

**On Cloudflare, the job needs an API token**, because it cannot sign in through a browser. In the Cloudflare dashboard, under **Manage account**, **Account API tokens**, create one for the entire account with one permission: **D1**, **Edit**. Reading is not enough to export. Add it to `.env` as `CLOUDFLARE_API_TOKEN`. It can change every D1 database in the account, so guard it, and note when it expires, because the backups stop that day.

**Find out when it stops.** A job that fails, or a machine that is off, says nothing. A service such as [Healthchecks](https://healthchecks.io), which you can also host yourself, warns you when a daily signal does not arrive. It gives you an address to call. Put it at the very end of the line, so that it is only called when everything before it worked:

```
&& curl -fsS -m 10 https://hc-ping.com/<your check>
```

## Check a backup

Do this after setting up, and every few months. It does not touch the Oriel you use. Each command asks for the private key, which does not show as you paste it.

### Container

```sh
docker compose exec oriel bun dist/backup.js check <name>
```

It opens the backup, tests the database inside and prints how much of each thing it holds. A damaged backup, or the wrong key, prints an error.

### Cloudflare

Open it, which saves it as `restore.sql` beside the backups:

```sh
pnpm backup:cloudflare open <name>
```

**That file is not encrypted. Delete it when you are done.**

Then load it into a database on your own machine and start Oriel on it. Use a second folder at the version in the backup's name, so that your clone stays at the version you deployed. From your clone, one at a time:

```sh
git worktree add --detach ../oriel-check <version>
cd ../oriel-check
pnpm install
pnpm build
pnpm --filter @oriel/worker exec wrangler d1 migrations apply DB --local
pnpm --filter @oriel/worker exec wrangler d1 execute DB --local --command "delete from d1_migrations"
pnpm --filter @oriel/worker exec wrangler d1 execute DB --local --file <path to restore.sql>
pnpm --filter @oriel/worker exec wrangler dev --var ORIEL_TOKEN:check
```

Open the address it prints and sign in with the token `check`. Stop it with Ctrl+C, then run `git worktree remove --force ../oriel-check` from your clone, which removes the local database with it.

## Restore

### Container

Stop Oriel, restore, and start it again:

```sh
docker compose stop &&
docker compose run --rm oriel bun dist/backup.js restore <name> &&
docker compose up -d
```

The `&&` keeps Oriel stopped if the restore fails. If your shell does not accept it, run the commands one at a time and stop at the first error.

The backup is opened and tested before anything is replaced. The database it replaces is kept beside it, with `.before-restore-` and a number in its name.

On a new machine, copy the backup in first, and give its whole path when you restore:

```sh
docker compose up -d &&
docker compose cp ./backups/<name> oriel:/data/ &&
docker compose stop &&
docker compose run --rm oriel bun dist/backup.js restore /data/<name> &&
docker compose up -d
```

A backup made with the older script is private to your user, and the container cannot read it. Run `chmod 644 ./backups/<name>` before you copy it in. It is still encrypted.

Use the version of Oriel the backup came from, or a newer one, which updates the database when it starts. An older one cannot read it.

### Cloudflare

The backup goes into a new database, so the old one stays as it is. In your clone:

1. Open the backup with `pnpm backup:cloudflare open <name>`.
2. Run `git switch --detach <version>`, with the version at the end of the backup's name, then `pnpm install`.
3. Create the database: `pnpm --filter @oriel/worker exec wrangler d1 create oriel-restored`. If it offers to change the configuration, say no.
4. In `apps/worker/wrangler.jsonc`, change `database_name` to `oriel-restored`.
5. Create the tables, load the backup and deploy, one at a time:

```sh
pnpm --filter @oriel/worker exec wrangler d1 migrations apply DB --remote
pnpm --filter @oriel/worker exec wrangler d1 execute DB --remote --yes --command "delete from d1_migrations"
pnpm --filter @oriel/worker exec wrangler d1 execute DB --remote --yes --file <path to restore.sql>
pnpm deploy:cloudflare
```

**If one fails, do not go on to the next**, or Oriel would start on an empty database. Delete the unfinished database with `pnpm --filter @oriel/worker exec wrangler d1 delete oriel-restored`, and start again from step 3.

The second command clears D1's list of applied migrations, because the backup brings its own.

To go back to the version you had, run `git switch -`, `pnpm install` and `pnpm deploy:cloudflare`. If git refuses to switch because of `wrangler.jsonc`, note your changes with `git diff apps/worker/wrangler.jsonc`, run `git restore apps/worker/wrangler.jsonc`, switch, and make them all again before you deploy. Until then, stay on the restored version, because each backup is named after the version your clone is on. Keep the changed `database_name`: every command here follows it. Once you are sure, delete the old database in the Cloudflare dashboard.

### Either way

Sign in and look around, then delete what is left unencrypted: `restore.sql` for Cloudflare, or the `.before-restore-` files once you no longer want them.
