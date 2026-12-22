import { HttpResponse, http } from "msw";
import { setupServer } from "msw/node";

function authorized(request: Request): boolean {
  return request.headers.get("Authorization") === "Bearer test-token";
}

const unauthorized = HttpResponse.json(
  { title: "Unauthorized", status: 401, detail: "The token is not valid" },
  { status: 401 },
);

export const handlers = [
  http.get("*/v1/workspace", ({ request }) => {
    if (!authorized(request)) {
      return unauthorized;
    }
    return HttpResponse.json({
      id: "workspace-1",
      name: "My Workspace",
      time_zone: "UTC",
      day_start_hour: 0,
      archive_after_days: 30,
      purge_after_days: 30,
      payload_retention_days: 30,
      last_purged_at: null,
      created_at: 0,
      updated_at: 0,
    });
  }),

  http.get("*/v1/items", ({ request }) => {
    if (!authorized(request)) {
      return unauthorized;
    }
    return HttpResponse.json({ items: [], next_cursor: null });
  }),

  http.post("*/v1/items", async ({ request }) => {
    if (!authorized(request)) {
      return unauthorized;
    }
    const body = (await request.json()) as { text?: string };
    return HttpResponse.json(
      {
        id: "item-1",
        text: body.text ?? "",
        source: "http",
        payload: null,
        payload_expires_at: null,
        outcome: null,
        processed_at: null,
        deleted_at: null,
        deletion_token: null,
        created_at: 0,
        updated_at: 0,
        links: {},
      },
      { status: 201 },
    );
  }),

  http.get("*/v1/sessions/active", ({ request }) => {
    if (!authorized(request)) {
      return unauthorized;
    }
    return HttpResponse.json(
      { title: "Not found", status: 404, detail: "No active session" },
      { status: 404 },
    );
  }),
];

export const server = setupServer(...handlers);
