import {
  archiveCutoff,
  type Item,
  type ItemOutcome,
  isInArchive,
  isInInbox,
  itemState,
  itemTransition,
} from "@core/item";
import { describe, expect, it } from "vitest";

const NOW = Date.parse("2026-12-19T09:00:00Z");
const DAY = 86_400_000;

const captured = (
  outcome: ItemOutcome | null,
  createdAt: number,
): Pick<Item, "outcome" | "createdAt"> => ({
  outcome,
  createdAt,
});

describe("itemState", () => {
  it("reads an item with no outcome as the inbox", () => {
    expect(itemState({ outcome: null })).toBe("inbox");
    expect(itemState({ outcome: "reference" })).toBe("reference");
  });
});

describe("itemTransition", () => {
  it("processes an inbox item into each outcome", () => {
    expect(itemTransition("inbox", "task")).toEqual({ allowed: true, state: "task" });
    expect(itemTransition("inbox", "reference")).toEqual({ allowed: true, state: "reference" });
    expect(itemTransition("inbox", "discarded")).toEqual({ allowed: true, state: "discarded" });
    expect(itemTransition("inbox", "done_now")).toEqual({ allowed: true, state: "done_now" });
  });

  it("reopens a reference, a discard or a job done at once", () => {
    expect(itemTransition("reference", "reopen")).toEqual({ allowed: true, state: "inbox" });
    expect(itemTransition("discarded", "reopen")).toEqual({ allowed: true, state: "inbox" });
    expect(itemTransition("done_now", "reopen")).toEqual({ allowed: true, state: "inbox" });
  });

  it("refuses to reopen an item that became a task", () => {
    expect(itemTransition("task", "reopen")).toEqual({ allowed: false });
  });

  it("refuses to process an item twice", () => {
    expect(itemTransition("reference", "task")).toEqual({ allowed: false });
    expect(itemTransition("inbox", "reopen")).toEqual({ allowed: false });
  });
});

describe("the inbox and the archive", () => {
  const cutoff = archiveCutoff(NOW, 14);

  it("keeps a recent unprocessed item in the inbox", () => {
    const item = captured(null, NOW - 13 * DAY);

    expect(isInInbox(item, cutoff)).toBe(true);
    expect(isInArchive(item, cutoff)).toBe(false);
  });

  it("moves an unprocessed item older than the archive age out of the inbox", () => {
    const item = captured(null, NOW - 15 * DAY);

    expect(isInInbox(item, cutoff)).toBe(false);
    expect(isInArchive(item, cutoff)).toBe(true);
  });

  it("counts an item captured exactly on the cutoff as still in the inbox", () => {
    expect(isInInbox(captured(null, cutoff), cutoff)).toBe(true);
  });

  it("lists a reference in the archive however old it is", () => {
    expect(isInArchive(captured("reference", NOW), cutoff)).toBe(true);
    expect(isInInbox(captured("reference", NOW), cutoff)).toBe(false);
  });

  it("lists a processed item in neither view", () => {
    for (const outcome of ["task", "discarded", "done_now"] as const) {
      const item = captured(outcome, NOW);

      expect(isInInbox(item, cutoff)).toBe(false);
      expect(isInArchive(item, cutoff)).toBe(false);
    }
  });
});
