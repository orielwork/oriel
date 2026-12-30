import { Info, X } from "lucide-react";
import { useState } from "react";
import { VIEW_ENTER } from "@/components/layout/view-transition";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

// Dismissal is remembered, because a notice that explains how a screen works is read once and is
// noise every time after. A browser with no storage still gets the banner, it just forgets.
function remembered(key: string): boolean {
  try {
    return window.localStorage.getItem(key) === "dismissed";
  } catch {
    return false;
  }
}

function remember(key: string): void {
  try {
    window.localStorage.setItem(key, "dismissed");
  } catch {
    // Nothing to do: the banner closes for this view either way.
  }
}

// A strip under the header rather than a card in the content: it explains the screen, so it sits
// with the screen's own chrome and the list below starts where a list starts.
export function Banner({
  id,
  label,
  children,
}: {
  id: string;
  label: string;
  children: React.ReactNode;
}) {
  const key = `oriel.banner.${id}`;
  const [shown, setShown] = useState(() => !remembered(key));

  if (!shown) {
    return null;
  }

  return (
    <div
      role="note"
      aria-label={label}
      className={cn(
        "mb-2 flex shrink-0 items-start gap-2.5 border-b bg-muted/30 py-2.5 pr-2 pl-3",
        VIEW_ENTER,
      )}
    >
      <Info className="mt-0.5 size-4 shrink-0 text-muted-foreground/70" aria-hidden />
      <p className="min-w-0 flex-1 text-xs leading-relaxed text-pretty text-muted-foreground">
        {children}
      </p>
      <Button
        variant="ghost"
        size="icon-xs"
        aria-label={`Dismiss ${label.toLowerCase()}`}
        className="-my-0.5 size-6 shrink-0"
        onClick={() => {
          remember(key);
          setShown(false);
        }}
      >
        <X className="size-3.5 text-muted-foreground" />
      </Button>
    </div>
  );
}
