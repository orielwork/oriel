import {
  createContext,
  type ReactNode,
  use,
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import {
  type Location,
  UNSAFE_LocationContext as LocationContext,
  type NavigateOptions,
  type To,
  useLocation,
  useNavigate,
  useNavigationType,
} from "react-router";
import { activeScreen } from "@/routes/screens";
import { LEAVE_MS, motionIsReduced } from "./view-transition";

const ScreenIsCurrent = createContext(true);

/**
 * False on a screen still drawn after the router has moved on: one that is leaving, or one behind
 * Settings. It must not navigate by itself, because that would undo where the reader went.
 */
export function useScreenIsCurrent(): boolean {
  return use(ScreenIsCurrent);
}

/** `useNavigate` for a screen: an answer that arrives after the reader has moved on goes nowhere. */
export function useScreenNavigate(): (to: To, options?: NavigateOptions) => void {
  const navigate = useNavigate();
  const isCurrent = useScreenIsCurrent();
  const current = useRef(isCurrent);

  // Before any plain effect: a pane under this one may navigate from its own as the screen returns.
  useLayoutEffect(() => {
    current.current = isCurrent;
  }, [isCurrent]);

  return useCallback(
    (to, options) => {
      if (current.current) {
        void navigate(to, options);
      }
    },
    [navigate],
  );
}

/**
 * Renders `children` as though the router were at `location`. A screen reads its view and its
 * selection from the URL, so one that is still on show after the URL has moved on would otherwise
 * read the next screen's parameters as its own.
 */
export function AtLocation({ location, children }: { location: Location; children: ReactNode }) {
  const current = useLocation() === location;
  const navigationType = useNavigationType();
  const value = useMemo(() => ({ location, navigationType }), [location, navigationType]);

  return (
    <LocationContext.Provider value={value}>
      <ScreenIsCurrent value={current}>{children}</ScreenIsCurrent>
    </LocationContext.Provider>
  );
}

export function useShownLocation(target: Location): { shown: Location; leaving: boolean } {
  const [held, setHeld] = useState(target);
  const latest = useRef(target);
  const leaving =
    held.pathname !== target.pathname &&
    activeScreen(held.pathname) !== undefined &&
    !motionIsReduced();

  if (!leaving && held !== target) {
    setHeld(target);
  }

  useEffect(() => {
    latest.current = target;
  }, [target]);

  // Timed from the first move away. A second one changes where the screen is going and not when it
  // is gone, and starting again would leave the area blank for the difference.
  useEffect(() => {
    if (!leaving) {
      return;
    }
    const timer = setTimeout(() => setHeld(latest.current), LEAVE_MS);
    return () => clearTimeout(timer);
  }, [leaving]);

  // The screens listen for Escape on the window to close their open record, which is a navigation:
  // one that is leaving would take the reader back to itself.
  useEffect(() => {
    if (!leaving) {
      return;
    }
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.stopPropagation();
      }
    };
    window.addEventListener("keydown", onKeyDown, { capture: true });
    return () => window.removeEventListener("keydown", onKeyDown, { capture: true });
  }, [leaving]);

  return { shown: leaving ? held : target, leaving };
}
