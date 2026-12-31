import { useClosePreview } from "./use-close-preview";

export function DayProgress() {
  const { data } = useClosePreview();
  const visible = data !== undefined && data.tasks_planned > 0;
  const total = data?.tasks_planned ?? 0;
  const done = Math.min(data?.tasks_done ?? 0, total);

  if (!visible) {
    return null;
  }

  return (
    <div className="flex w-full justify-end px-3 py-1 sm:ml-auto sm:max-w-[348px] sm:px-1">
      <div
        className="flex w-full items-center gap-0.5 sm:max-w-[300px]"
        aria-label={`${done} of ${total} done`}
        role="img"
      >
        {Array.from({ length: total }, (_, index) => (
          <span
            // biome-ignore lint/suspicious/noArrayIndexKey: segments are positional and never reorder
            key={index}
            className={
              index < done
                ? "h-1.5 min-w-0 flex-1 rounded-full bg-foreground/25"
                : "h-1.5 min-w-0 flex-1 rounded-full bg-foreground/8"
            }
          />
        ))}
      </div>
    </div>
  );
}
