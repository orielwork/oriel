export type Position = "end" | { before: string } | { after: string };

// The server places a record against a neighbour rather than at an index, so the same placement is
// replayed here: a list that snaps back to its old order until the write answers reads as a drag
// that failed, which is the one thing a reorder must not do.
export function reorderById<T extends { id: string }>(
  items: T[],
  id: string,
  position: Position,
): T[] {
  const moving = items.find((item) => item.id === id);
  if (moving === undefined) {
    return items;
  }

  const rest = items.filter((item) => item.id !== id);
  if (position === "end") {
    return [...rest, moving];
  }

  const anchor = "before" in position ? position.before : position.after;
  const at = rest.findIndex((item) => item.id === anchor);
  if (at === -1) {
    return items;
  }

  const index = "before" in position ? at : at + 1;
  return [...rest.slice(0, index), moving, ...rest.slice(index)];
}
