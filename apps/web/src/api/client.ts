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
    if (token) {
      request.headers.set("Authorization", `Bearer ${token}`);
    }
    return request;
  },
  onResponse({ response }) {
    if (response.status === 401) {
      forgetToken();
      window.dispatchEvent(new Event(UNAUTHORIZED_EVENT));
    }
    return response;
  },
});
