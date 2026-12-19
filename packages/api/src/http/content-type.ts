export function mediaType(header: string | undefined): string | undefined {
  return header?.split(";")[0]?.trim().toLowerCase();
}

export function isJsonContentType(header: string | undefined): boolean {
  return /^application\/([a-z.-]+\+)?json$/.test(mediaType(header) ?? "");
}
