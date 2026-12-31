---
title: "Using the API"
description: "How to sign in, capture from anywhere, and what every endpoint has in common."
---

Everything the web client does goes through this API. Your server describes its own version at `/v1/openapi.json`.

## Sign in

Send your token with every request. Only the health check and the OpenAPI document work without it.

```sh
curl http://127.0.0.1:8787/v1/workspace \
  -H "Authorization: Bearer $ORIEL_TOKEN"
```

## Capture from anywhere

The capture endpoint takes plain text, a form or JSON, so almost anything can call it:

```sh
curl http://127.0.0.1:8787/v1/captures \
  -H "Authorization: Bearer $ORIEL_TOKEN" \
  -H "Content-Type: text/plain" \
  -d "Ask the landlord about the tap"
```

JSON can also carry a `title`, a `url`, and `captured_at` for something you wrote down earlier while offline.

## What endpoints have in common

- **Times** are milliseconds since 1970 in UTC. **Days** are `YYYY-MM-DD` in your workspace's time zone, where a day starts at 04:00 unless you change it.
- **Errors** are `application/problem+json`. The `detail` field says what was wrong, and `request_id` finds the request in the server's log.
- **Lists** take `limit`, 50 by default and 200 at most. When there is more, `next_cursor` is not null: send it back as `cursor`.
- **Retries are safe on a create** if you choose the `id` yourself, a version 7 UUID. Sending the same one again returns the record that already exists.
- **Deleting** moves a capture or a task to the trash. The `/permanent` endpoints cannot be undone.

There is no push or live sync. Clients ask again when they need to know.
