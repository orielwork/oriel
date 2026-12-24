import { appendUrl, captureLinks, isHttpUrl } from "@api/links";
import { describe, expect, it } from "vitest";

describe("captureLinks", () => {
  it("finds http and https URLs in order", () => {
    expect(
      captureLinks("See https://example.com/a and http://example.org/b then https://c.test."),
    ).toEqual(["https://example.com/a", "http://example.org/b", "https://c.test"]);
  });

  it("keeps the URL as written and drops duplicates", () => {
    expect(
      captureLinks("HTTPS://Example.com/x https://example.com/x HTTPS://Example.com/x"),
    ).toEqual(["HTTPS://Example.com/x", "https://example.com/x"]);
  });

  it("strips trailing punctuation and keeps balanced brackets", () => {
    expect(captureLinks("(https://example.com/a_(b)). https://example.com/c,")).toEqual([
      "https://example.com/a_(b)",
      "https://example.com/c",
    ]);
  });

  it("ignores bare domains, emails, ftp, mailto and protocol-relative links", () => {
    expect(
      captureLinks(
        "example.com www.example.com a@example.com mailto:a@example.com ftp://example.com //example.com",
      ),
    ).toEqual([]);
  });
});

describe("isHttpUrl", () => {
  it("accepts absolute http and https URLs", () => {
    expect(isHttpUrl("http://example.com")).toBe(true);
    expect(isHttpUrl("HTTPS://example.com/a?b=c#d")).toBe(true);
  });

  it("refuses other schemes and relative values", () => {
    expect(isHttpUrl("ftp://example.com")).toBe(false);
    expect(isHttpUrl("example.com")).toBe(false);
    expect(isHttpUrl("/path")).toBe(false);
    expect(isHttpUrl("http://")).toBe(false);
    expect(isHttpUrl("http:example.com")).toBe(false);
    expect(isHttpUrl("http:///path")).toBe(false);
    expect(isHttpUrl(" https://example.com")).toBe(false);
    expect(isHttpUrl("https://example.com ")).toBe(false);
    expect(isHttpUrl("https://example.com/a b")).toBe(false);
    expect(isHttpUrl("")).toBe(false);
  });
});

describe("appendUrl", () => {
  it("adds the URL on a new line", () => {
    expect(appendUrl("Read this", "https://example.com")).toBe("Read this\nhttps://example.com");
  });

  it("does not add a second newline when the text already ends with one", () => {
    expect(appendUrl("Read this\n", "https://example.com")).toBe("Read this\nhttps://example.com");
  });

  it("uses the URL alone when the text is empty", () => {
    expect(appendUrl("", "https://example.com")).toBe("https://example.com");
  });

  it("leaves text unchanged when the exact URL is already one of its links", () => {
    expect(appendUrl("See https://example.com.", "https://example.com")).toBe(
      "See https://example.com.",
    );
  });
});
