import {
  type Capture,
  captureState,
  captureTransition,
  isInInbox,
  isInOlder,
  olderCutoff,
} from "@core/capture";
import { describe, expect, it } from "vitest";

const NOW = Date.parse("2026-12-19T09:00:00Z");
const DAY = 86_400_000;

const captured = (
  processedAt: number | null,
  createdAt: number,
): Pick<Capture, "processedAt" | "createdAt"> => ({ processedAt, createdAt });

describe("captureState", () => {
  it("reads a capture with no processing time as unprocessed", () => {
    expect(captureState({ processedAt: null })).toBe("unprocessed");
    expect(captureState({ processedAt: NOW })).toBe("processed");
  });
});

describe("captureTransition", () => {
  it("processes an unprocessed capture", () => {
    expect(captureTransition("unprocessed", "process")).toEqual({
      allowed: true,
      state: "processed",
    });
  });

  it("reopens a processed capture", () => {
    expect(captureTransition("processed", "reopen")).toEqual({
      allowed: true,
      state: "unprocessed",
    });
  });

  it("refuses to process a capture twice", () => {
    expect(captureTransition("processed", "process")).toEqual({ allowed: false });
  });

  it("refuses to reopen a capture that was never processed", () => {
    expect(captureTransition("unprocessed", "reopen")).toEqual({ allowed: false });
  });
});

describe("the inbox and the older list", () => {
  const cutoff = olderCutoff(NOW, 14);

  it("keeps a recent unprocessed capture in the inbox", () => {
    const capture = captured(null, NOW - 13 * DAY);

    expect(isInInbox(capture, cutoff)).toBe(true);
    expect(isInOlder(capture, cutoff)).toBe(false);
  });

  it("moves an unprocessed capture past the cutoff into the older list", () => {
    const capture = captured(null, NOW - 15 * DAY);

    expect(isInInbox(capture, cutoff)).toBe(false);
    expect(isInOlder(capture, cutoff)).toBe(true);
  });

  it("counts a capture taken exactly on the cutoff as still in the inbox", () => {
    expect(isInInbox(captured(null, cutoff), cutoff)).toBe(true);
  });

  it("lists a processed capture in neither view, however old it is", () => {
    for (const createdAt of [NOW, NOW - 15 * DAY]) {
      const capture = captured(NOW, createdAt);

      expect(isInInbox(capture, cutoff)).toBe(false);
      expect(isInOlder(capture, cutoff)).toBe(false);
    }
  });
});
