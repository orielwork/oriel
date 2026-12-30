import { type ClassValue, clsx } from "clsx";
import { twMerge } from "tailwind-merge";

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

// A pointer press leaves what it pressed focused, and a browser redraws the focus ring on a
// focused element when its window comes back, so clicking a row and switching away returned to a
// ringed row. Pressing takes no focus; Tab still does, and still rings.
export function keepFocusOffPointer(event: { preventDefault: () => void }) {
  event.preventDefault();
}
