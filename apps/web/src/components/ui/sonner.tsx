import type { ComponentProps, CSSProperties } from "react";
import { Toaster as SonnerToaster } from "sonner";

// Sonner carries its own radii, so the panel and control values come in as its variables.
const radii = {
  "--border-radius": "var(--radius-xl)",
} as CSSProperties;

export function Toaster({ style, ...props }: ComponentProps<typeof SonnerToaster>) {
  return (
    <SonnerToaster
      position="bottom-right"
      style={{ ...radii, ...style }}
      toastOptions={{ classNames: { actionButton: "rounded-lg!", cancelButton: "rounded-lg!" } }}
      {...props}
    />
  );
}
