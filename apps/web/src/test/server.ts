import { HttpResponse, http } from "msw";
import { setupServer } from "msw/node";
import type { components } from "@/api/schema";

type Capture = components["schemas"]["Capture"];

function authorized(request: Request): boolean {
  return request.headers.get("Authorization") === "Bearer test-token";
}

const unauthorized = HttpResponse.json(
  { title: "Unauthorized", status: 401, detail: "The token is not valid" },
  { status: 401 },
);

const base: Capture = {
  id: "capture-1",
  title: null,
  text: "Buy milk",
  source: "http",
  payload: null,
  payload_expires_at: null,
  processed_at: null,
  deleted_at: null,
  deletion_token: null,
  created_at: 0,
  updated_at: 0,
  links: [],
};

export function captureFixture(overrides: Partial<Capture> = {}): Capture {
  return { ...base, ...overrides };
}

export function captureList(captures: Partial<Capture>[], next_cursor: string | null = null) {
  return { captures: captures.map((capture) => captureFixture(capture)), next_cursor };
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
      older_after_days: 30,
      purge_after_days: null,
      payload_retention_days: 30,
      last_purged_at: null,
      created_at: 0,
      updated_at: 0,
    });
  }),

  http.get("*/v1/captures", ({ request }) => {
    if (!authorized(request)) {
      return unauthorized;
    }
    return HttpResponse.json({ captures: [], next_cursor: null });
  }),

  http.post("*/v1/captures", async ({ request }) => {
    if (!authorized(request)) {
      return unauthorized;
    }
    const body = (await request.json()) as { text?: string };
    return HttpResponse.json(captureFixture({ text: body.text ?? "" }), { status: 201 });
  }),

  http.get("*/v1/captures/:id", ({ request, params }) => {
    if (!authorized(request)) {
      return unauthorized;
    }
    const deleted = new URL(request.url).searchParams.get("deleted") === "true";
    return HttpResponse.json(
      captureFixture({
        id: String(params.id),
        ...(deleted ? { deleted_at: 1, deletion_token: "token-1" } : {}),
      }),
    );
  }),

  http.delete("*/v1/captures/:id", ({ request }) => {
    if (!authorized(request)) {
      return unauthorized;
    }
    return new HttpResponse(null, { status: 204 });
  }),

  http.post("*/v1/captures/:id/process", ({ request, params }) => {
    if (!authorized(request)) {
      return unauthorized;
    }
    return HttpResponse.json({
      capture: captureFixture({ id: String(params.id), processed_at: 1 }),
      tasks: [],
    });
  }),

  http.post("*/v1/captures/:id/reopen", ({ request, params }) => {
    if (!authorized(request)) {
      return unauthorized;
    }
    return HttpResponse.json(captureFixture({ id: String(params.id) }));
  }),

  http.post("*/v1/captures/:id/restore", ({ request, params }) => {
    if (!authorized(request)) {
      return unauthorized;
    }
    return HttpResponse.json(captureFixture({ id: String(params.id) }));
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
