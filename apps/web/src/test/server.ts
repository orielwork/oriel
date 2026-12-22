import { HttpResponse, http } from "msw";
import { setupServer } from "msw/node";
import type { components } from "@/api/schema";

type Item = components["schemas"]["Item"];
type ItemDetail = components["schemas"]["ItemDetail"];

function authorized(request: Request): boolean {
  return request.headers.get("Authorization") === "Bearer test-token";
}

const unauthorized = HttpResponse.json(
  { title: "Unauthorized", status: 401, detail: "The token is not valid" },
  { status: 401 },
);

const base: Item = {
  id: "item-1",
  text: "Buy milk",
  source: "http",
  payload: null,
  payload_expires_at: null,
  outcome: null,
  processed_at: null,
  deleted_at: null,
  deletion_token: null,
  created_at: 0,
  updated_at: 0,
  links: [],
};

export function itemFixture(overrides: Partial<Item> = {}): Item {
  return { ...base, ...overrides };
}

export function itemDetail(overrides: Partial<ItemDetail> = {}): ItemDetail {
  return { ...base, tasks: [], ...overrides };
}

export function itemList(items: Partial<Item>[], next_cursor: string | null = null) {
  return { items: items.map((item) => itemFixture(item)), next_cursor };
}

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
    return HttpResponse.json(itemFixture({ text: body.text ?? "" }), { status: 201 });
  }),

  http.get("*/v1/items/:id", ({ request, params }) => {
    if (!authorized(request)) {
      return unauthorized;
    }
    const deleted = new URL(request.url).searchParams.get("deleted") === "true";
    return HttpResponse.json(
      itemDetail({
        id: String(params.id),
        ...(deleted ? { deleted_at: 1, deletion_token: "token-1" } : {}),
      }),
    );
  }),

  http.delete("*/v1/items/:id", ({ request }) => {
    if (!authorized(request)) {
      return unauthorized;
    }
    return new HttpResponse(null, { status: 204 });
  }),

  http.post("*/v1/items/:id/process", ({ request, params }) => {
    if (!authorized(request)) {
      return unauthorized;
    }
    return HttpResponse.json(itemDetail({ id: String(params.id), outcome: "task" }));
  }),

  http.post("*/v1/items/:id/reopen", ({ request, params }) => {
    if (!authorized(request)) {
      return unauthorized;
    }
    return HttpResponse.json(itemDetail({ id: String(params.id) }));
  }),

  http.post("*/v1/items/:id/restore", ({ request, params }) => {
    if (!authorized(request)) {
      return unauthorized;
    }
    return HttpResponse.json(itemFixture({ id: String(params.id) }));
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
