import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

const SIZE = 208;
const STROKE = 8;
const RADIUS = (SIZE - STROKE) / 2;
const CIRCUMFERENCE = 2 * Math.PI * RADIUS;
const INNER_STROKE = 3;
const INNER_RADIUS = RADIUS - STROKE - 2;
const INNER_CIRCUMFERENCE = 2 * Math.PI * INNER_RADIUS;

/**
 * The ring is the session's one piece of feedback during the work, so it is a suggestion and
 * never a deadline: it drains, changes colour and keeps going. Nothing about it ends anything.
 */
export function FocusRing({
  fraction,
  tone,
  interrupted = 0,
  children,
}: {
  fraction: number;
  tone: string;
  /** Interrupted time as a share of the planned length, so both arcs are read on one scale. */
  interrupted?: number;
  children: ReactNode;
}) {
  return (
    <div className={cn("relative flex size-52 shrink-0 items-center justify-center", tone)}>
      <svg aria-hidden viewBox={`0 0 ${SIZE} ${SIZE}`} className="absolute inset-0 size-full">
        {/* Both circles take the phase's colour from the wrapper, the track at a fraction of it,
            so the ring reads as one coloured thing rather than a bright arc on a grey hoop and
            the phase is seen before any of the words are read. */}
        <g className="origin-center -rotate-90">
          <circle
            cx={SIZE / 2}
            cy={SIZE / 2}
            r={RADIUS}
            fill="none"
            stroke="currentColor"
            strokeWidth={STROKE}
            className="opacity-15"
          />
          <circle
            cx={SIZE / 2}
            cy={SIZE / 2}
            r={RADIUS}
            fill="none"
            stroke="currentColor"
            strokeWidth={STROKE}
            strokeLinecap="round"
            strokeDasharray={CIRCUMFERENCE}
            strokeDashoffset={CIRCUMFERENCE * (1 - fraction)}
            className="transition-[stroke-dashoffset] duration-1000 ease-linear"
          />
          {interrupted > 0 ? (
            <circle
              data-slot="interrupted-arc"
              cx={SIZE / 2}
              cy={SIZE / 2}
              r={INNER_RADIUS}
              fill="none"
              stroke="currentColor"
              strokeWidth={INNER_STROKE}
              strokeLinecap="round"
              strokeDasharray={INNER_CIRCUMFERENCE}
              strokeDashoffset={INNER_CIRCUMFERENCE * (1 - Math.min(1, interrupted))}
              className="text-status-interrupted"
            />
          ) : null}
        </g>
      </svg>
      <div className="relative flex flex-col items-center gap-0.5">{children}</div>
    </div>
  );
}
