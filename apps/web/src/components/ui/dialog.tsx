import { cva, type VariantProps } from "class-variance-authority";
import { X } from "lucide-react";
import { Dialog as DialogPrimitive } from "radix-ui";
import type * as React from "react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

function Dialog({ ...props }: React.ComponentProps<typeof DialogPrimitive.Root>) {
  return <DialogPrimitive.Root data-slot="dialog" {...props} />;
}

function DialogClose({ ...props }: React.ComponentProps<typeof DialogPrimitive.Close>) {
  return <DialogPrimitive.Close data-slot="dialog-close" {...props} />;
}

function DialogTitle({ className, ...props }: React.ComponentProps<typeof DialogPrimitive.Title>) {
  return (
    <DialogPrimitive.Title
      data-slot="dialog-title"
      className={cn("font-heading text-base font-medium", className)}
      {...props}
    />
  );
}

function DialogDescription({
  className,
  ...props
}: React.ComponentProps<typeof DialogPrimitive.Description>) {
  return (
    <DialogPrimitive.Description
      data-slot="dialog-description"
      className={cn("text-sm text-muted-foreground", className)}
      {...props}
    />
  );
}

const dialogContentVariants = cva(
  "fixed z-50 flex flex-col gap-4 border bg-popover p-4 text-popover-foreground shadow-2xl duration-150 data-open:animate-in data-closed:animate-out data-open:fade-in-0 data-closed:fade-out-0",
  {
    variants: {
      variant: {
        center:
          "top-1/2 left-1/2 w-[calc(100vw-2rem)] max-w-lg -translate-x-1/2 -translate-y-1/2 rounded-xl data-open:zoom-in-95 data-closed:zoom-out-95",
        sheet:
          "inset-y-2 right-2 w-[min(calc(100vw-1rem),28rem)] overflow-y-auto rounded-xl data-open:slide-in-from-right-4 data-closed:slide-out-to-right-4",
        // Up from the bottom edge, where a thumb is, and never taller than most of the screen so
        // what it came from is still visible behind it.
        drawer:
          "inset-x-0 bottom-0 max-h-[80dvh] w-full overflow-y-auto rounded-t-2xl border-x-0 border-b-0 data-open:slide-in-from-bottom-4 data-closed:slide-out-to-bottom-4",
      },
    },
    defaultVariants: {
      variant: "center",
    },
  },
);

function DialogContent({
  className,
  variant,
  children,
  ...props
}: React.ComponentProps<typeof DialogPrimitive.Content> &
  VariantProps<typeof dialogContentVariants>) {
  return (
    <DialogPrimitive.Portal>
      <DialogPrimitive.Overlay
        data-slot="dialog-overlay"
        className="fixed inset-0 z-50 bg-black/40 duration-150 data-open:animate-in data-open:fade-in-0 data-closed:animate-out data-closed:fade-out-0"
      />
      <DialogPrimitive.Content
        data-slot="dialog-content"
        className={cn(dialogContentVariants({ variant, className }))}
        {...props}
      >
        {children}
      </DialogPrimitive.Content>
    </DialogPrimitive.Portal>
  );
}

// Leaving is the corner control every card closes from, so a dialog that can be dismissed by
// clicking away says so rather than relying on the click nobody can see.
function DialogCloseButton() {
  return (
    <DialogPrimitive.Close asChild>
      <Button
        type="button"
        variant="ghost"
        size="icon-sm"
        aria-label="Close"
        className="-mt-1 -mr-1 ml-auto shrink-0"
      >
        <X className="text-muted-foreground" />
      </Button>
    </DialogPrimitive.Close>
  );
}

export { Dialog, DialogClose, DialogCloseButton, DialogContent, DialogDescription, DialogTitle };
