# Self-hosting Oriel

Oriel is one container: the API and the web client on one port, with a SQLite file on a volume. It serves one person, who signs in with one token.

You need Docker with the Compose plugin. The image runs on amd64 and arm64.

## Start it

1. Get the two files into an empty directory:

   ```sh
   curl -fO https://raw.githubusercontent.com/orielwork/oriel/main/docker-compose.yml
   curl -f -o .env https://raw.githubusercontent.com/orielwork/oriel/main/.env.example
   chmod 600 .env
   ```

2. Generate a token with `openssl rand -hex 32` and set it as `ORIEL_TOKEN` in `.env`. Anyone who has it can read and change everything, so use a generated one.

3. Start it, and open <http://127.0.0.1:8787>:

   ```sh
   docker compose up -d
   ```

The image is published from the first release that includes it. Before then, or to run your own changes, build it from a clone of the repository. Make `.env` from `.env.example`, and add this line to it so that every command in this guide uses your build:

```sh
COMPOSE_FILE=docker-compose.yml:docker-compose.local.yml
```

Then start it with `docker compose up -d --build`.

## Reach it from other devices

Compose publishes the port on the host's loopback address only, because the token would otherwise cross the network in the clear. Put something that speaks HTTPS in front, on the same host. Two common ways:

- **A private network with Tailscale.** `tailscale serve --bg 8787` gives your own devices an HTTPS address, and nobody else can reach it.
- **A public domain with Caddy.** Caddy gets the certificate itself:

  ```
  oriel.example.com {
      reverse_proxy 127.0.0.1:8787
  }
  ```

Either way, set `ORIEL_TRUSTED_PROXY_HOPS=1` in `.env` and run `docker compose up -d` again. Without it every request appears to come from the proxy, so the rate limit and the IP rules cannot tell clients apart. Leave it at `0` when there is no proxy, or a client could claim any address it likes.

## Settings

Every variable is in [`.env.example`](../.env.example), and section 8 of the [spec](spec/v0.1.md) explains each one. Compose sets `ORIEL_HOST`, `ORIEL_PORT`, `ORIEL_DATA_DIR` and `ORIEL_LOG_FORMAT` itself, so those four have no effect in `.env`. To use a different port on the host, change the first `8787` under `ports` in `docker-compose.yml`.

Oriel starts in UTC, and the time zone decides when your day turns over. The web client shows it but cannot change it yet, so set it once through the API:

```sh
ORIEL_TOKEN=$(grep '^ORIEL_TOKEN=' .env | cut -d= -f2-)
curl -X PATCH http://127.0.0.1:8787/v1/workspace \
  -H "Authorization: Bearer $ORIEL_TOKEN" -H "Content-Type: application/json" \
  -d '{"time_zone": "Europe/London"}'
```

## Back up

These commands, and the ones for restoring, are for the default database file. If you set `ORIEL_DATABASE_URL` to another file, use its path in place of `/data/oriel.db`. If you set it to a hosted database, use the host's own backups.

This takes a consistent copy while the server is running, then moves it out of the volume:

```sh
name=oriel-$(date +%F-%H%M%S).db
docker compose exec oriel bun -e "new (require('bun:sqlite').Database)('/data/oriel.db').run(\"VACUUM INTO '/data/$name'\")"
docker compose cp oriel:/data/$name .
chmod 600 $name
docker compose exec oriel rm /data/$name
```

Keep the copy on another machine. It holds everything you have captured, unencrypted.

## Restore

This replaces the current database with the backup, so take a backup of the current one first if it might matter. Put the name of your backup file at the end of the second line:

```sh
docker compose stop
docker compose run --rm -T oriel sh -c 'cat > /data/restore.partial && rm -f /data/oriel.db-* && mv /data/restore.partial /data/oriel.db' < oriel-2027-01-31-090000.db
docker compose up -d
```

## Upgrade

Take a backup first. The server updates its database when it starts and cannot take it back to an older version, so the way back is the backup and the version it came from.

```sh
docker compose pull
docker compose up -d
```

If you build from source, run `git pull` and `docker compose up -d --build` instead. To choose the version yourself instead of following `latest`, set `ORIEL_VERSION` in `.env`.

## When something is wrong

- `docker compose logs oriel` shows the server's log. A setting it cannot accept is named there, and the server does not start.
- `docker compose ps` shows whether the health check passes.
- `docker compose down` stops Oriel and keeps the data. **Adding `-v` deletes the data.**
