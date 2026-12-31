import { Skeleton } from "@/components/ui/skeleton";

// Widths are fixed rather than random so a re-render does not reshuffle the placeholder, which
// reads as the list changing while it is still loading.
const ROW_WIDTHS = [68, 44, 82, 56, 74, 38, 62, 50, 78, 46];

function delay(row: number): { animationDelay: string } {
  return { animationDelay: `${row * 70}ms` };
}

// The row this stands in for is `h-10`, `gap-2`, `px-2` with a trailing timestamp, and the list
// sets them `gap-0.5` apart. A list loads out of the selection mode, so there is no box slot to
// stand in for either: anything that drifts from the real row turns the swap into a jump.
export function CaptureRowsSkeleton({ label, rows }: { label: string; rows: number }) {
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
            <span className="min-w-0 flex-1">
              <Skeleton
                className="h-3"
                style={{
                  width: `${ROW_WIDTHS[row % ROW_WIDTHS.length]}%`,
                  ...delay(row),
                }}
              />
            </span>
            <Skeleton className="h-3 w-10 shrink-0" style={delay(row)} />
          </li>
        ))}
      </ul>
    </div>
  );
}

// The detail pane leads with a heading and then paragraphs, so what waits for it is a short wide
// bar over a few body lines, the last one short.
export function CaptureDetailSkeleton() {
  return (
    <div aria-busy className="flex flex-col gap-4">
      <span className="sr-only">Loading the capture</span>
      <Skeleton className="h-6 w-2/3 rounded-md" />
      <div className="flex flex-col gap-2">
        <Skeleton className="h-3" style={delay(0)} />
        <Skeleton className="h-3 w-11/12" style={delay(1)} />
        <Skeleton className="h-3 w-4/5" style={delay(2)} />
        <Skeleton className="h-3 w-1/3" style={delay(3)} />
      </div>
    </div>
  );
}

// The actions are the pane's header row, so the space they take is held while they load: without
// it the heading and the buttons arrive at different moments and the row visibly reflows.
export function CaptureActionsSkeleton({ buttons }: { buttons: number }) {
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
