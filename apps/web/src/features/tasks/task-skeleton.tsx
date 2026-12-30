import { Skeleton } from "@/components/ui/skeleton";

// Fixed rather than random, so a re-render does not reshuffle the placeholder, which reads as
// the list changing while it is still loading.
const ROW_WIDTHS = [62, 48, 78, 54, 70, 42, 66, 50];

function delay(row: number): { animationDelay: string } {
  return { animationDelay: `${row * 70}ms` };
}

// The row this stands in for is `h-10`, `gap-2`, `px-2`, with a `size-6` status slot and a
// trailing meta, and the list sets them `gap-0.5` apart. Anything that drifts from the real row
// turns the swap into a jump, and this list reloads on every complete, plan and undo.
export function TaskRowsSkeleton({
  label,
  rows,
  leading = true,
}: {
  label: string;
  rows: number;
  // A draft's title stands flush at the row's edge, so the placeholder has to drop the slot too
  // or the list jumps left as it resolves.
  leading?: boolean;
}) {
  return (
    <div aria-busy>
      <span className="sr-only">{label}</span>
      <ul aria-hidden className="flex flex-col gap-0.5">
        {Array.from({ length: rows }, (_, row) => (
          <li
            // biome-ignore lint/suspicious/noArrayIndexKey: the placeholders have no identity
            key={row}
            className="flex h-10 items-center gap-2 px-2"
          >
            {leading ? (
              <Skeleton className="size-4 shrink-0 rounded-full" style={delay(row)} />
            ) : null}
            <span className="min-w-0 flex-1">
              <Skeleton
                className="h-3"
                style={{ width: `${ROW_WIDTHS[row % ROW_WIDTHS.length]}%`, ...delay(row) }}
              />
            </span>
            <Skeleton className="h-3 w-10 shrink-0" style={delay(row)} />
          </li>
        ))}
      </ul>
    </div>
  );
}

// The pane leads with the title, then the body, then the steps, so what waits for it stands on
// the same three blocks.
export function TaskDetailSkeleton() {
  return (
    <div aria-busy className="flex flex-col gap-4">
      <span className="sr-only">Loading the task</span>
      <div className="flex flex-col gap-3">
        <Skeleton className="h-6 w-2/3 rounded-md" />
        <div className="flex gap-2">
          <Skeleton className="h-7 w-24 rounded-lg" style={delay(1)} />
          <Skeleton className="h-7 w-24 rounded-lg" style={delay(2)} />
        </div>
      </div>
      <div className="flex flex-col gap-2">
        <Skeleton className="h-3" style={delay(0)} />
        <Skeleton className="h-3 w-11/12" style={delay(1)} />
        <Skeleton className="h-3 w-1/3" style={delay(2)} />
      </div>
      <div className="flex flex-col gap-2">
        <Skeleton className="h-3 w-16" style={delay(0)} />
        <Skeleton className="h-3 w-3/5" style={delay(1)} />
        <Skeleton className="h-3 w-2/5" style={delay(2)} />
      </div>
    </div>
  );
}

// The actions are the pane's header row, so the space they take is held while they load: without
// it the heading and the buttons arrive at different moments and the row visibly reflows.
export function TaskActionsSkeleton({ buttons }: { buttons: number }) {
  return (
    <div aria-hidden className="flex items-center gap-1">
      {Array.from({ length: buttons }, (_, button) => (
        <span
          // biome-ignore lint/suspicious/noArrayIndexKey: the placeholders have no identity
          key={button}
          className="flex size-8 items-center justify-center"
        >
          <Skeleton className="size-4 rounded-md" style={delay(button)} />
        </span>
      ))}
    </div>
  );
}
