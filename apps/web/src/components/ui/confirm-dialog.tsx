import type { ReactNode } from "react";
import { AlertAction, AlertActions, AlertHeader, AlertShell } from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";

interface ConfirmDialogProps {
  open: boolean;
  title: string;
  confirmLabel: string;
  children: ReactNode;
  // Not every question with no undo behind it destroys something: closing the day moves work
  // rather than losing it, and a red button there would read as a warning it has not earned.
  tone?: "destructive" | "default";
  onConfirm: () => void;
  onOpenChange: (open: boolean) => void;
}

export function ConfirmDialog({
  open,
  title,
  confirmLabel,
  children,
  tone = "destructive",
  onConfirm,
  onOpenChange,
}: ConfirmDialogProps) {
  return (
    <AlertShell open={open} onOpenChange={onOpenChange}>
      <AlertHeader title={title}>{children}</AlertHeader>
      <AlertActions>
        <AlertAction asChild>
          <Button type="button" variant={tone} size="sm" onClick={onConfirm}>
            {confirmLabel}
          </Button>
        </AlertAction>
      </AlertActions>
    </AlertShell>
  );
}
