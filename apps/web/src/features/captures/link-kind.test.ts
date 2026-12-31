import { describe, expect, it } from "vitest";
import { classifyLink } from "./link-kind";

describe("classifyLink", () => {
  it("reads the kind off the file extension and keeps the file name", () => {
    const target = classifyLink("https://files.example.com/holiday/beach%20day.JPG");

    expect(target.kind).toBe("image");
    expect(target.label).toBe("JPG image");
    expect(target.fileName).toBe("beach day.JPG");
    expect(target.domain).toBe("files.example.com");
    expect(target.direct).toBe(true);
  });

  it("names every family it can tell apart", () => {
    const kinds = [
      ["https://e.com/a.webm", "video", "WEBM video"],
      ["https://e.com/a.flac", "audio", "FLAC audio"],
      ["https://e.com/a.pdf", "pdf", "PDF document"],
      ["https://e.com/a.docx", "document", "DOCX document"],
      ["https://e.com/a.csv", "spreadsheet", "CSV spreadsheet"],
      ["https://e.com/a.pptx", "presentation", "PPTX presentation"],
      ["https://e.com/a.zip", "archive", "ZIP archive"],
      ["https://e.com/a.ts", "code", "TS source file"],
      ["https://e.com/a.md", "text", "MD text file"],
    ] as const;

    for (const [url, kind, label] of kinds) {
      expect(classifyLink(url)).toMatchObject({ kind, label, direct: true });
    }
  });

  it("falls back to a web page, without a file name to show", () => {
    const target = classifyLink("https://www.example.com/posts/the-one-about-time");

    expect(target).toMatchObject({
      kind: "page",
      label: "Web page",
      domain: "example.com",
      pretty: "example.com/posts/the-one-about-time",
      fileName: null,
      direct: false,
    });
  });

  // A page that happens to end in a file name is still a page, and nothing can read its metadata
  // from the file itself.
  it("lets a known host answer before the extension does", () => {
    expect(classifyLink("https://github.com/oriel/oriel/blob/main/src/index.ts")).toMatchObject({
      kind: "page",
      label: "GitHub",
      direct: false,
    });
    expect(classifyLink("https://youtu.be/dQw4w9WgXcQ")).toMatchObject({
      kind: "video",
      label: "YouTube video",
      direct: false,
    });
  });

  it("treats an unreadable address as a page named by whatever it is", () => {
    expect(classifyLink("not a url")).toMatchObject({
      kind: "page",
      domain: "not a url",
      direct: false,
    });
  });
});
