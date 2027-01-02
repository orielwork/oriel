#!/bin/sh
# Starts an image the way a self-hoster would and checks what they rely on.
# Usage: scripts/smoke-image.sh <image>   (ENGINE=podman to use podman)
set -eu

image=$1
engine=${ENGINE:-docker}
port=${PORT:-18787}
name=oriel-smoke-$$
token=smoke-token
base=http://127.0.0.1:$port

finish() {
  code=$?
  [ "$code" -eq 0 ] || "$engine" logs "$name" 2>&1 | tail -40
  "$engine" rm -f "$name" >/dev/null 2>&1 || true
  "$engine" volume rm "$name" >/dev/null 2>&1 || true
  rm -rf "${copy:-}"
  exit "$code"
}
trap finish EXIT

fail() {
  echo "FAIL: $1" >&2
  exit 1
}

wait_until_up() {
  tries=0
  until curl -fsS "$base/v1/health" >/dev/null 2>&1; do
    tries=$((tries + 1))
    [ "$tries" -lt 60 ] || fail "the server did not answer"
    sleep 0.5
  done
}

status() {
  curl -s -o /dev/null -w '%{http_code}' "$@"
}

if "$engine" run --rm "$image" >/dev/null 2>&1; then
  fail "it started without a token"
fi

"$engine" run -d --name "$name" -e ORIEL_TOKEN="$token" -v "$name:/data" \
  --cap-drop ALL --security-opt no-new-privileges -p "127.0.0.1:$port:8787" "$image" >/dev/null
wait_until_up

[ "$("$engine" exec "$name" id -u)" != 0 ] || fail "it runs as root"
"$engine" exec "$name" bun -e \
  'process.exit((await fetch("http://127.0.0.1:8787/v1/health")).ok ? 0 : 1)' || fail "health check"

curl -fsS "$base/tasks" | grep -q '<div id="root"' || fail "the web client is not served"
[ "$(status "$base/v1/workspace")" = 401 ] || fail "the API answered without a token"

id=01900000-0000-7000-8000-000000000001
[ "$(status -X POST "$base/v1/captures" -H "Authorization: Bearer $token" \
  -H 'Content-Type: application/json' -d "{\"id\":\"$id\",\"text\":\"kept\"}")" = 201 ] ||
  fail "could not create a capture"

keys=$("$engine" run --rm "$image" bun dist/backup.js keys)
private=$(echo "$keys" | grep -o 'AGE-SECRET-KEY-[0-9A-Z]*')
public=$(echo "$keys" | grep -o 'age1[0-9a-z]*')
"$engine" exec -e ORIEL_BACKUP_KEY="$public" "$name" bun dist/backup.js ||
  fail "could not back up the database"
backup=$("$engine" exec "$name" ls /data/backups)
echo "$private" | "$engine" exec -i "$name" bun dist/backup.js check "$backup" ||
  fail "the backup does not check out"
# Out and back in, the way a backup reaches a new machine.
copy=$(mktemp -d)
"$engine" cp "$name:/data/backups/$backup" "$copy/" >/dev/null
"$engine" cp "$copy/$backup" "$name:/data/" >/dev/null

"$engine" stop "$name" >/dev/null
[ "$("$engine" inspect -f '{{.State.ExitCode}}' "$name")" = 0 ] || fail "it did not stop cleanly"

"$engine" start "$name" >/dev/null
wait_until_up
[ "$(status "$base/v1/captures/$id" -H "Authorization: Bearer $token")" = 200 ] ||
  fail "the capture did not survive a restart"

# Gone from the live database, so only a restore that worked can bring it back.
[ "$(status -X DELETE "$base/v1/captures/$id" -H "Authorization: Bearer $token")" = 204 ] ||
  fail "could not delete the capture"
[ "$(status "$base/v1/captures/$id" -H "Authorization: Bearer $token")" = 404 ] ||
  fail "the deleted capture is still served"

"$engine" stop "$name" >/dev/null
echo "$private" | "$engine" run --rm -i -e ORIEL_TOKEN="$token" -v "$name:/data" "$image" \
  bun dist/backup.js restore "/data/$backup" || fail "could not restore the backup"
"$engine" start "$name" >/dev/null
wait_until_up
[ "$(status "$base/v1/captures/$id" -H "Authorization: Bearer $token")" = 200 ] ||
  fail "the capture is not in the restored backup"

echo "ok: $image"
