import { useMemo, useRef, useState } from "react";

export interface Selection {
  selecting: boolean;
  ids: Set<string>;
  begin: (id: string) => void;
  toggle: (id: string, held: boolean) => void;
  hold: (ids: Set<string>) => void;
  release: (id: string) => void;
  end: () => void;
}

// The mode is state of its own rather than "some row is held": a column of boxes that vanished
// the moment the last row was unticked would take itself out from under the pointer that was
// about to tick the next one, and leaving is something you do rather than something you fall out
// of.
export function useSelection(scope: string): Selection {
  const [selecting, setSelecting] = useState(false);
  const [ids, setIds] = useState<Set<string>>(() => new Set());

  // An id means one thing in one view, so a selection made among one view's rows must not
  // survive into the next. Reset during render rather than in an effect, so the new view never
  // paints a bar counting rows it does not hold.
  const lastScope = useRef(scope);
  if (lastScope.current !== scope) {
    lastScope.current = scope;
    if (selecting || ids.size > 0) {
      setSelecting(false);
      setIds(new Set());
    }
  }

  // The screens hang an Escape listener off this, so the object is only new when the mode or the
  // held ids are: rebuilt every render, it would resubscribe on every keystroke anywhere.
  return useMemo<Selection>(
    () => ({
      selecting,
      ids,
      begin: (id) => {
        setSelecting(true);
        setIds(new Set([id]));
      },
      toggle: (id, held) =>
        setIds((current) => {
          const next = new Set(current);
          if (held) {
            next.add(id);
          } else {
            next.delete(id);
          }
          return next;
        }),
      hold: setIds,
      release: (id) =>
        setIds((current) => {
          if (!current.has(id)) {
            return current;
          }
          const next = new Set(current);
          next.delete(id);
          return next;
        }),
      end: () => {
        setSelecting(false);
        setIds(new Set());
      },
    }),
    [selecting, ids],
  );
}
