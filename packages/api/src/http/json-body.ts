import { mediaType } from "@api/http/content-type";
import type { AppEnv } from "@api/http/env";
import type { Context } from "hono";
import { HTTPException } from "hono/http-exception";

const JSON_TYPE = "application/json";

// Hono picks the JSON validator from the content-type even where the body is optional, and then
// refuses the empty input as malformed. So a request that sends no body has its content-type
// dropped, which makes "no body" mean the same thing whether or not the header was set, while a
// body that is actually there is still validated and still rejected when it is malformed.
export function requireJsonBody(
  c: Context<AppEnv>,
  message: string,
  { optional = false }: { optional?: boolean } = {},
): void {
  const hasBody = c.req.raw.body !== null;
  const type = mediaType(c.req.header("content-type"));

  if (optional && !hasBody) {
    if (type !== undefined && type !== JSON_TYPE) {
      throw new HTTPException(400, { message });
    }
    if (c.req.header("content-type") !== undefined) {
      const headers = new Headers(c.req.raw.headers);
      headers.delete("content-type");
      c.req.raw = new Request(c.req.raw, { headers });
    }
    return;
  }

  if (type !== JSON_TYPE) {
    throw new HTTPException(400, { message });
  }
  if (c.req.header("content-type") !== JSON_TYPE) {
    const headers = new Headers(c.req.raw.headers);
    headers.set("content-type", JSON_TYPE);
    c.req.raw = new Request(c.req.raw, { headers });
  }
}
