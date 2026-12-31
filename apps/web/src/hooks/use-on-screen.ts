import { type RefObject, useEffect, useRef, useState } from "react";

/**
 * Whether the element has been scrolled into view, for a reading that draws itself on arrival.
 *
 * Once seen it stays seen: a chart that redrew every time it scrolled past would be noise rather
 * than an arrival, and a bar that shrank on the way out would be read as the number changing.
 */
export function useOnScreen<T extends HTMLElement>(): [RefObject<T | null>, boolean] {
  const ref = useRef<T>(null);
  const [seen, setSeen] = useState(false);

  useEffect(() => {
    const element = ref.current;
    if (element === null || seen) {
      return;
    }
    // jsdom has neither the observer nor any layout for it to measure, and a test asking what a
    // chart says has to be answered by the chart rather than by the empty frame it starts as.
    if (typeof IntersectionObserver !== "function") {
      setSeen(true);
      return;
    }
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          setSeen(true);
        }
      },
      // A card that is only just under the fold has not arrived yet: waiting for a tenth of it to
      // clear keeps the draw from happening off-screen.
      { rootMargin: "0px 0px -10% 0px" },
    );
    observer.observe(element);
    return () => observer.disconnect();
  }, [seen]);

  return [ref, seen];
}
