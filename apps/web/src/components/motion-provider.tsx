import { createContext, type ReactNode, useContext, useEffect, useMemo, useState } from "react";
import { readStored, writeStored } from "@/lib/storage";

export type Motion = "system" | "full" | "reduced";

const MOTION_STORAGE_KEY = "oriel.motion";

interface MotionState {
  motion: Motion;
  setMotion: (motion: Motion) => void;
}

const MotionContext = createContext<MotionState | null>(null);

function isMotion(value: string | null): value is Motion {
  return value === "system" || value === "full" || value === "reduced";
}

export function MotionProvider({ children }: { children: ReactNode }) {
  const [motion, setMotionState] = useState<Motion>(() => {
    const stored = readStored(MOTION_STORAGE_KEY);
    return isMotion(stored) ? stored : "system";
  });

  useEffect(() => {
    const root = document.documentElement;
    if (motion === "system") {
      root.removeAttribute("data-motion");
      return;
    }
    root.setAttribute("data-motion", motion);
  }, [motion]);

  const value = useMemo(
    () => ({
      motion,
      setMotion: (next: Motion) => {
        writeStored(MOTION_STORAGE_KEY, next);
        setMotionState(next);
      },
    }),
    [motion],
  );

  return <MotionContext.Provider value={value}>{children}</MotionContext.Provider>;
}

export function useMotion(): MotionState {
  const context = useContext(MotionContext);
  if (!context) {
    throw new Error("useMotion must be used inside MotionProvider");
  }
  return context;
}
