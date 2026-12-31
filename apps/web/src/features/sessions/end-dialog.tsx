import { AlertAction, AlertActions, AlertHeader, AlertShell } from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";

/**
 * Ending and finishing are two judgements, so the screen carries one End and this asks the second
 * question once it is pressed. Two buttons side by side made the decision at the moment of
 * leaving, which is when a session is least able to answer it.
 */
export function EndDialog({
  open,
  pending,
  onOpenChange,
  onEnd,
}: {
  open: boolean;
  pending: boolean;
  onOpenChange: (open: boolean) => void;
  onEnd: (completeTask: boolean) => void;
}) {
  return (
    <AlertShell open={open} onOpenChange={onOpenChange}>
      <AlertHeader title="Task done?">
        <p>
          The session ends either way. Finishing the work and deciding the task is finished are not
          the same answer.
        </p>
      </AlertHeader>
      <AlertActions>
        <Button
          type="button"
          variant="outline"
          size="sm"
          disabled={pending}
          onClick={() => onEnd(false)}
        >
          Not yet
        </Button>
        <AlertAction asChild>
          <Button type="button" size="sm" disabled={pending} onClick={() => onEnd(true)}>
            Yes, it is done
          </Button>
        </AlertAction>
      </AlertActions>
    </AlertShell>
  );
}
