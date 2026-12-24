import { linkifyit } from "linkify-it";

const linkify = linkifyit({ fuzzyLink: false, fuzzyEmail: false, fuzzyIP: false });
linkify.add("ftp:", null).add("mailto:", null).add("//", null);

export function isHttpUrl(value: string): boolean {
  if (!/^https?:\/\/[^/\s]/i.test(value) || /\s/.test(value)) {
    return false;
  }
  try {
    const url = new URL(value);
    return (url.protocol === "http:" || url.protocol === "https:") && url.hostname.length > 0;
  } catch {
    return false;
  }
}

export function captureLinks(text: string): string[] {
  const seen = new Set<string>();
  const links: string[] = [];
  for (const match of linkify.match(text) ?? []) {
    if ((match.schema === "http:" || match.schema === "https:") && !seen.has(match.raw)) {
      seen.add(match.raw);
      links.push(match.raw);
    }
  }
  return links;
}

export function appendUrl(text: string, url: string): string {
  if (captureLinks(text).includes(url)) {
    return text;
  }
  if (text.length === 0) {
    return url;
  }
  return `${text}${text.endsWith("\n") ? "" : "\n"}${url}`;
}
