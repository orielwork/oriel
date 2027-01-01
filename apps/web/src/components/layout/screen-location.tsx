import { type ReactNode, useEffect, useMemo, useState } from "react";
import {
  type Location,
  UNSAFE_LocationContext as LocationContext,
  useNavigationType,
} from "react-router";
import { activeScreen } from "@/routes/screens";
import { LEAVE_MS, motionIsReduced } from "./view-transition";

/**
 * Renders `children` as though the router were at `location`. A screen reads its view and its
 * selection from the URL, so one that is still on show after the URL has moved on would otherwise
 * read the next screen's parameters as its own.
 */
export function AtLocation({ location, children }: { location: Location; children: ReactNode }) {
  const navigationType = useNavigationType();
  const value = useMemo(() => ({ location, navigationType }), [location, navigationType]);

  return <LocationContext.Provider value={value}>{children}</LocationContext.Provider>;
}

/** The location the work area draws, which trails `target` for as long as a screen takes to leave. */
export function useShownLocation(target: Location): { shown: Location; leaving: boolean } {
  const [held, setHeld] = useState(target);
  const leaving =
    held.pathname !== target.pathname &&
    activeScreen(held.pathname) !== undefined &&
    !motionIsReduced();

  if (!leaving && held !== target) {
    setHeld(target);
  }

  useEffect(() => {
    if (!leaving) {
      return;
    }
    const timer = setTimeout(() => setHeld(target), LEAVE_MS);
    return () => clearTimeout(timer);
  }, [leaving, target]);

  return { shown: leaving ? held : target, leaving };
}
