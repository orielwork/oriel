import { readFile, stat } from "node:fs/promises";
import { extname, join, normalize, resolve, sep } from "node:path";

const contentTypes: Record<string, string> = {
  ".css": "text/css; charset=utf-8",
  ".html": "text/html; charset=utf-8",
  ".ico": "image/x-icon",
  ".js": "text/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".png": "image/png",
  ".svg": "image/svg+xml",
  ".webmanifest": "application/manifest+json",
  ".woff2": "font/woff2",
};

async function isFile(path: string): Promise<boolean> {
  try {
    return (await stat(path)).isFile();
  } catch {
    return false;
  }
}

async function respond(request: Request, filePath: string, cacheControl: string) {
  const body = await readFile(filePath);
  return new Response(request.method === "HEAD" ? null : body, {
    headers: {
      "content-type": contentTypes[extname(filePath)] ?? "application/octet-stream",
      "cache-control": cacheControl,
    },
  });
}

export async function serveWeb(request: Request, root: string): Promise<Response | null> {
  if (request.method !== "GET" && request.method !== "HEAD") {
    return null;
  }

  const { pathname } = new URL(request.url);
  if (pathname === "/v1" || pathname.startsWith("/v1/")) {
    return null;
  }

  const webRoot = resolve(root);
  const index = join(webRoot, "index.html");
  if (!(await isFile(index))) {
    return null;
  }

  let relative: string;
  try {
    relative = decodeURIComponent(pathname).replace(/^\/+/, "");
  } catch {
    return new Response("Bad request", { status: 400 });
  }

  const candidate = normalize(join(webRoot, relative));
  if (candidate !== webRoot && !candidate.startsWith(webRoot + sep)) {
    return new Response("Not found", { status: 404 });
  }

  if (relative !== "" && (await isFile(candidate))) {
    const cacheControl = relative.startsWith("assets/")
      ? "public, max-age=31536000, immutable"
      : "no-cache";
    return respond(request, candidate, cacheControl);
  }

  if (extname(relative)) {
    return new Response("Not found", { status: 404 });
  }

  return respond(request, index, "no-cache");
}
