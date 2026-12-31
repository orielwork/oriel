import { describe, expect, it } from "vitest";
import { reorderById } from "./reorder";

const list = [{ id: "a" }, { id: "b" }, { id: "c" }, { id: "d" }];
const ids = (items: { id: string }[]) => items.map((item) => item.id);

describe("reordering against a neighbour", () => {
  it("places a row before the one it was dropped on", () => {
    expect(ids(reorderById(list, "d", { before: "b" }))).toEqual(["a", "d", "b", "c"]);
  });

  it("places a row after the one it was dropped on", () => {
    expect(ids(reorderById(list, "a", { after: "c" }))).toEqual(["b", "c", "a", "d"]);
  });

  it("counts the anchor's position after the row has left it", () => {
    // The moving row is taken out first, so "after b" means the slot behind b in the list that
    // no longer holds the mover, not its old index.
    expect(ids(reorderById(list, "b", { after: "c" }))).toEqual(["a", "c", "b", "d"]);
    expect(ids(reorderById(list, "c", { before: "b" }))).toEqual(["a", "c", "b", "d"]);
  });

  it("sends a row to the end", () => {
    expect(ids(reorderById(list, "a", "end"))).toEqual(["b", "c", "d", "a"]);
  });

  it("leaves the list alone when either end of the move is not in it", () => {
    expect(reorderById(list, "z", { before: "b" })).toBe(list);
    expect(reorderById(list, "a", { before: "z" })).toBe(list);
  });
});
