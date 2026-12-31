import {
  closestCenter,
  DndContext,
  type DragEndEvent,
  PointerSensor,
  useSensor,
  useSensors,
} from "@dnd-kit/core";
import { restrictToParentElement, restrictToVerticalAxis } from "@dnd-kit/modifiers";
import { SortableContext, useSortable, verticalListSortingStrategy } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { type ReactNode, type PointerEvent as ReactPointerEvent, useRef } from "react";
import type { Position } from "@/lib/reorder";

// Far enough that a press which was meant as a click is not read as a drag, and near enough that
// a deliberate drag starts without a wait. The menu on the same handle uses the same number to
// decide whether the press it just saw was a click.
export const DRAG_SLOP = 5;

// No keyboard sensor: the handle is a menu trigger as well, and dnd-kit activates a keyboard drag
// on the same Enter and Space that open it. The menu's own Move up and Move down are the keyboard
// path, and a better one, so the drag is the pointer's alone.
export function SortableList({
  ids,
  onMove,
  children,
}: {
  ids: string[];
  onMove: (id: string, position: Position) => void;
  children: ReactNode;
}) {
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: DRAG_SLOP } }),
  );

  return (
    <DndContext
      sensors={sensors}
      collisionDetection={closestCenter}
      modifiers={[restrictToVerticalAxis, restrictToParentElement]}
      onDragEnd={({ active, over }: DragEndEvent) => {
        const moved = String(active.id);
        if (over === null || moved === String(over.id)) {
          return;
        }
        const anchor = String(over.id);
        const from = ids.indexOf(moved);
        const to = ids.indexOf(anchor);
        if (from === -1 || to === -1) {
          return;
        }
        // Dropped above the row it landed on when it came from below it, and after it otherwise,
        // which is the neighbour the server is given either way.
        onMove(moved, to < from ? { before: anchor } : { after: anchor });
      }}
    >
      <SortableContext items={ids} strategy={verticalListSortingStrategy}>
        {children}
      </SortableContext>
    </DndContext>
  );
}

export function useSortableRow(id: string, disabled: boolean) {
  const {
    attributes,
    listeners,
    setNodeRef,
    setActivatorNodeRef,
    transform,
    transition,
    isDragging,
  } = useSortable({ id, disabled });
  const pressedAt = useRef<{ x: number; y: number } | null>(null);

  return {
    isDragging,
    row: {
      ref: setNodeRef,
      style: { transform: CSS.Transform.toString(transform), transition },
    },
    // `touch-action: none` belongs to the handle and to nothing else: the rest of the row still
    // scrolls, which is what keeps a phone able to reach the bottom of a long list.
    handle: {
      ref: setActivatorNodeRef,
      "aria-roledescription": attributes["aria-roledescription"],
      onPointerDown: (event: ReactPointerEvent<HTMLButtonElement>) => {
        pressedAt.current = { x: event.clientX, y: event.clientY };
        listeners?.onPointerDown?.(event);
        // A menu opens on pointer down, which is the gesture a drag begins with. Preventing the
        // default leaves the press to the sensor, and the click below decides it was a click.
        event.preventDefault();
      },
      // True when the press that is ending moved far enough to have been a drag, in which case
      // the click it produced is the drag's and not a request for the menu.
      wasDrag: (event: { clientX: number; clientY: number }) => {
        const from = pressedAt.current;
        pressedAt.current = null;
        return (
          from !== null && Math.hypot(event.clientX - from.x, event.clientY - from.y) > DRAG_SLOP
        );
      },
    },
  };
}
