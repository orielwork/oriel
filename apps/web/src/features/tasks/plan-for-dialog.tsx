import { Dialog as DialogPrimitive } from "radix-ui";
import { useRef } from "react";
import { DayPanel } from "@/components/ui/day-panel";
import {
  DialogCloseButton,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from "@/components/ui/dialog";
import { todayDay } from "@/lib/time";
import { usePlannedMonth } from "./use-planned-days";

// Planning a task for a day it is not already on is reached from a row's menu, which unmounts
// with the menu, so this is a dialog rather than a popover: there is no trigger left to anchor
// one to. Focus goes back to whatever the menu handed it to, the same way a confirmation does.
export function PlanForDialog({
  open,
  title = "Plan for a day",
  subject,
  value,
  today,
  notBefore,
  onOpenChange,
  onPick,
}: {
  open: boolean;
  title?: string;
  subject: string;
  value: string | null;
  today: string | undefined;
  // Closing the day moves what is left to a day after it, where planning a task accepts today
  // itself, so the floor belongs to the caller and only its default is today.
  notBefore?: string | undefined;
  onOpenChange: (open: boolean) => void;
  onPick: (day: string) => void;
}) {
  const planned = usePlannedMonth(value ?? today ?? todayDay(), open);
  const openedFrom = useRef<HTMLElement | null>(null);
  const wasOpen = useRef(false);
  if (open && !wasOpen.current) {
    openedFrom.current =
      document.activeElement instanceof HTMLElement ? document.activeElement : null;
  }
  wasOpen.current = open;

  return (
    <DialogPrimitive.Root open={open} onOpenChange={onOpenChange}>
      <DialogContent
        className="w-auto max-w-[calc(100vw-2rem)] gap-4"
        onCloseAutoFocus={(event) => {
          const opener = openedFrom.current;
          // Planning can move the row the opener lived on out of the view, and focusing a
          // detached node puts focus nowhere.
          if (opener?.isConnected === true) {
            event.preventDefault();
            opener.focus();
          }
        }}
      >
        {/* No box around the grid: the dialog is already the container, and a second border
            inside it made the calendar read as a form field rather than as the thing you came
            here to use. */}
        <div className="flex items-start gap-2">
          <div className="flex min-w-0 flex-col gap-0.5">
            <DialogTitle>{title}</DialogTitle>
            <DialogDescription className="line-clamp-2 break-words">{subject}</DialogDescription>
          </div>
          <DialogCloseButton />
        </div>
        {/* A day that has already gone cannot be planned for, so the grid refuses it rather
            than letting the server answer for a choice the client could see was impossible. */}
        <DayPanel
          value={value}
          today={today}
          notBefore={notBefore ?? today}
          marked={planned.marked}
          onMonthChange={planned.onMonthChange}
          onPick={onPick}
        />
      </DialogContent>
    </DialogPrimitive.Root>
  );
}
