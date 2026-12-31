#!/bin/sh
# Runs the Worker locally in Cloudflare's runtime, on an empty D1 database, and checks what an
# instance relies on. Needs `pnpm build` first, for the web client.
set -eu

cd "$(dirname "$0")/../apps/worker"

port=${PORT:-18789}
base=http://127.0.0.1:$port
token=smoke-token
state=$(mktemp -d)
log=$state/log
pid=
export WRANGLER_SEND_METRICS=false

finish() {
  code=$?
  [ "$code" -eq 0 ] || tail -40 "$log" 2>/dev/null || true
  [ -z "$pid" ] || kill "$pid" 2>/dev/null || true
  [ -z "$pid" ] || wait "$pid" 2>/dev/null || true
  rm -rf "$state"
  exit "$code"
}
trap finish EXIT

fail() {
  echo "FAIL: $1" >&2
  exit 1
}

status() {
  curl -s -o /dev/null -w '%{http_code}' "$@"
}

api() {
  method=$1
  path=$2
  shift 2
  curl -s -X "$method" "$base/v1$path" -H "Authorization: Bearer $token" \
    -H 'Content-Type: application/json' "$@"
}

CI=1 pnpm exec wrangler d1 migrations apply DB --local --persist-to "$state" >"$log" 2>&1 ||
  fail "the migrations did not apply"

node_modules/.bin/wrangler dev --port "$port" --persist-to "$state" --test-scheduled \
  --var "ORIEL_TOKEN:$token" --show-interactive-dev-session=false >>"$log" 2>&1 &
pid=$!
tries=0
until curl -fsS "$base/v1/health" >/dev/null 2>&1; do
  tries=$((tries + 1))
  [ "$tries" -lt 60 ] || fail "the Worker did not answer"
  sleep 0.5
done

curl -fsS "$base/tasks" | grep -q '<div id="root"' || fail "the web client is not served"
curl -sI "$base/" | grep -qi '^x-content-type-options: nosniff' || fail "the web client has no security headers"
[ "$(status "$base/v1/workspace")" = 401 ] || fail "the API answered without a token"
[ "$(status "$base/v1/workspace" -H 'Authorization: Bearer wrong')" = 401 ] ||
  fail "the API took a wrong token"

capture=01900000-0000-7000-8000-000000000001
task=01900000-0000-7000-8000-000000000002
session=01900000-0000-7000-8000-000000000003
api GET /workspace | grep -q '"name":"My Workspace"' || fail "there is no workspace"
api POST /captures -d "{\"id\":\"$capture\",\"text\":\"kept\"}" | grep -q kept ||
  fail "could not capture"
api POST /tasks -d "{\"id\":\"$task\",\"title\":\"a task\",\"first_step\":\"begin\"}" |
  grep -q '"status":"open"' || fail "could not create a task"
api POST /sessions -d "{\"id\":\"$session\",\"task_id\":\"$task\"}" | grep -q '"state":"focus"' ||
  fail "could not start a session"
api POST "/sessions/$session/events" -d '{"type":"end","complete_task":true}' |
  grep -q '"state":"ended"' || fail "could not end the session"
api GET "/tasks/$task" | grep -q '"status":"done"' || fail "the task was not completed"
[ "$(status "$base/cdn-cgi/handler/scheduled")" = 200 ] || fail "the scheduled clean-up failed"

echo "ok: worker"
