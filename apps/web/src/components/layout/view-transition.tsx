import { type ReactNode, useEffect, useRef, useState } from "react";
import { cn } from "@/lib/utils";

// How long `.view-leave` and `.screen-leave` run for. A swap waits it out, so the two halves read
// as one movement rather than overlapping.
export const LEAVE_MS = 140;

/** Whether the stylesheet has flattened every animation, which leaves nothing to wait out. */
export function motionIsReduced(): boolean {
  const chosen = document.documentElement.dataset.motion;
  return (
    chosen === "reduced" ||
    (chosen !== "full" && window.matchMedia("(prefers-reduced-motion: reduce)").matches)
  );
}

/**
 * The one way content arrives on screen. What is mounted once and never swapped uses this
 * directly; everything that changes inside a screen goes through `ViewTransition`.
 */
export const VIEW_ENTER = "view-enter";

/**
 * A view or a pane inside a screen. It rises in, and a change of `id` fades out what was there
 * first: a different view is a different thing to read, so the one being left says so.
 *
 * `state` is what the same view currently is, a skeleton or an error or its content, and changing
 * it rises in with nothing to wait for. A placeholder has nothing to say goodbye with, and holding
 * content back for the length of a fade-out is latency added to a load that already took time.
 *
 * What is leaving keeps its own DOM rather than being snapshotted or rebuilt: the children of the
 * last render go on being rendered, under the same key, so a list fading out is the list that was
 * there and not a second copy of it refetching.
 */
export function ViewTransition({
  id,
  state = "",
  className,
  children,
}: {
  id: string;
  state?: string;
  className?: string;
  children: ReactNode;
}) {
  const [shown, setShown] = useState({ id, state });
  const rendered = useRef(children);
  const leaving = shown.id !== id;

  if (!leaving) {
    rendered.current = children;
    // At most one extra render, and never a loop: the next one sees them equal. It has to happen
    // during this one, because the class and the key have to be on the element the moment it is
    // created or the animation they name never runs.
    if (shown.state !== state) {
      setShown({ id, state });
    }
  }

  useEffect(() => {
    if (!leaving) {
      return;
    }
    const timer = setTimeout(() => setShown({ id, state }), LEAVE_MS);
    return () => clearTimeout(timer);
  }, [leaving, id, state]);

  return (
    <div
      key={`${shown.id}:${shown.state}`}
      className={cn("flex min-w-0 flex-col", leaving ? "view-leave" : VIEW_ENTER, className)}
    >
      {rendered.current}
    </div>
  );
}
