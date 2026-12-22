import { cn } from "@/lib/utils";

export function Logo({ className }: { className?: string }) {
  return (
    <span
      role="img"
      aria-label="Oriel"
      className={cn("logo-mask block size-[42px] bg-foreground", className)}
    />
  );
}
