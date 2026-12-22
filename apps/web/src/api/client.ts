import createClient from "openapi-fetch";
import { forgetToken, readToken } from "@/lib/token";
import type { paths } from "./schema";

export const UNAUTHORIZED_EVENT = "oriel:unauthorized";

export const api = createClient<paths>({
  baseUrl: window.location.origin,
  fetch: (request: Request) => globalThis.fetch(request),
});

api.use({
  onRequest({ request }) {
    const token = readToken();
    if (token && !request.headers.has("Authorization")) {
      request.headers.set("Authorization", `Bearer ${token}`);
    }
    return request;
  },
  onResponse({ request, response }) {
    if (response.status !== 401) {
      return response;
    }

    // A 401 from a request sent with an older key must not sign out the key that replaced it.
    const stored = readToken();
    if (stored === null || request.headers.get("Authorization") === `Bearer ${stored}`) {
      forgetToken();
      window.dispatchEvent(new Event(UNAUTHORIZED_EVENT));
    }
    return response;
  },
});
