import { X } from "lucide-react";
import { AlertDialog as AlertDialogPrimitive } from "radix-ui";
import { type ReactNode, useRef } from "react";
import { Button } from "@/components/ui/button";

// An alert dialog rather than a plain one: it takes the focus, the escape key and the screen
// reader's attention, which is what a question with no undo behind it needs.
export function AlertShell({
  open,
  onOpenChange,
  children,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  children: ReactNode;
}) {
  // There is no trigger to hand focus back to, since the row's menu item unmounts with its menu,
  // so remember whatever had focus when the question opened. By then the menu has already
  // returned focus to the control that opened it, which is the thing to come back to.
  const openedFrom = useRef<HTMLElement | null>(null);
  const wasOpen = useRef(false);
  if (open && !wasOpen.current) {
    openedFrom.current =
      document.activeElement instanceof HTMLElement ? document.activeElement : null;
  }
  wasOpen.current = open;

  return (
    <AlertDialogPrimitive.Root open={open} onOpenChange={onOpenChange}>
      <AlertDialogPrimitive.Portal>
        {/* Radix sets its own outside-press handlers on an alert dialog's content after the props
            given to it, so a handler passed there never runs. The ground is what closes this. */}
        <AlertDialogPrimitive.Overlay
          className="fixed inset-0 z-50 bg-black/40 duration-150 data-open:animate-in data-open:fade-in-0 data-closed:animate-out data-closed:fade-out-0"
          onClick={() => onOpenChange(false)}
        />
        <AlertDialogPrimitive.Content
          className="fixed top-1/2 left-1/2 z-50 flex w-[calc(100vw-2rem)] max-w-lg -translate-x-1/2 -translate-y-1/2 flex-col gap-4 rounded-xl border bg-popover p-4 text-popover-foreground shadow-2xl duration-150 data-open:animate-in data-open:fade-in-0 data-open:zoom-in-95 data-closed:animate-out data-closed:fade-out-0 data-closed:zoom-out-95"
          onCloseAutoFocus={(event) => {
            const opener = openedFrom.current;
            // Confirming can remove the row the opener lived on, and focusing a detached node
            // puts focus nowhere, so leave Radix to its own fallback in that case.
            if (opener?.isConnected === true) {
              event.preventDefault();
              opener.focus();
            }
          }}
        >
          {children}
        </AlertDialogPrimitive.Content>
      </AlertDialogPrimitive.Portal>
    </AlertDialogPrimitive.Root>
  );
}

// Leaving is the corner control every card closes from, not a button beside the answer: a pair of
// buttons reads as a pair of answers, and only one of them is the question being asked.
export function AlertHeader({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <div className="flex items-start gap-2">
      <div className="flex min-w-0 flex-col gap-1">
        <AlertDialogPrimitive.Title className="font-heading text-base font-medium">
          {title}
        </AlertDialogPrimitive.Title>
        {children === undefined ? null : (
          <AlertDialogPrimitive.Description asChild>
            <div className="flex flex-col gap-2 text-sm text-muted-foreground">{children}</div>
          </AlertDialogPrimitive.Description>
        )}
      </div>
      <AlertDialogPrimitive.Cancel asChild>
        <Button
          type="button"
          variant="ghost"
          size="icon-sm"
          aria-label="Close"
          className="-mt-1 -mr-1 ml-auto shrink-0"
        >
          <X className="text-muted-foreground" />
        </Button>
      </AlertDialogPrimitive.Cancel>
    </div>
  );
}

export function AlertActions({ children }: { children: ReactNode }) {
  return <div className="flex flex-wrap items-center justify-end gap-2">{children}</div>;
}

export const AlertAction = AlertDialogPrimitive.Action;
