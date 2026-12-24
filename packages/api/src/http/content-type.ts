export function mediaType(header: string | undefined): string | undefined {
  return header?.split(";")[0]?.trim().toLowerCase();
}

export function isJsonContentType(header: string | undefined): boolean {
  return /^application\/([a-z.-]+\+)?json$/.test(mediaType(header) ?? "");
}

// A route whose body is optional has to accept a request that sends none, which arrives with no
// content-type at all. Anything that does carry a body still has to declare it as JSON.
export function jsonBodyProblem(
  header: string | undefined,
  hasBody: boolean,
): "missing-type" | "wrong-type" | null {
  const type = mediaType(header);
  if (type === undefined) {
    return hasBody ? "missing-type" : null;
  }
  return type === "application/json" ? null : "wrong-type";
}
