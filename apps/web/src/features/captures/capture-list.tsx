import { Check, Clock, Inbox, Trash2, TriangleAlert } from "lucide-react";
import { type ReactNode, useState } from "react";
import { ViewTransition } from "@/components/layout/view-transition";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@/components/ui/empty";
import type { Selection } from "@/features/selection/use-selection";
import { AddToTaskDialog } from "./add-to-task-dialog";
import { inboxHref } from "./capture-href";
import { CaptureRow } from "./capture-row";
import { CaptureRowsSkeleton } from "./capture-skeleton";
import { ProcessDialog } from "./process-dialog";
import {
  useDeleteCapture,
  useDeleteCapturePermanently,
  useProcessCapture,
  useReopenCapture,
  useRestoreCapture,
} from "./use-capture-actions";
import { type Capture, type CaptureView, pagedCaptures, useCaptures } from "./use-captures";

const viewLabels: Record<CaptureView, string> = {
  inbox: "Inbox",
  older: "Older",
  processed: "Processed",
  deleted: "Deleted",
};

const emptyCopy: Record<CaptureView, { icon: typeof Inbox; title: string; description: string }> = {
  inbox: {
    icon: Inbox,
    title: "Nothing to process",
    description: "Captures land here. Whatever you write down next waits in this list.",
  },
  older: {
    icon: Clock,
    title: "Nothing older",
    description: "Captures you have not dealt with for a while are listed here.",
  },
  processed: {
    icon: Check,
    title: "Nothing processed yet",
    description: "Captures you have turned into tasks or dismissed are listed here.",
  },
  deleted: {
    icon: Trash2,
    title: "The trash is empty",
    description: "Deleted captures stay here until you remove them for good.",
  },
};

function ListError({ message, onRetry }: { message: string; onRetry: () => void }) {
  return (
    <div className="flex min-h-0 flex-1 flex-col p-2">
      <Empty>
        <EmptyHeader>
          <EmptyMedia variant="icon">
            <TriangleAlert />
          </EmptyMedia>
          <EmptyTitle>Could not load the list</EmptyTitle>
          <EmptyDescription>{message}</EmptyDescription>
        </EmptyHeader>
        <EmptyContent>
          <Button variant="outline" size="sm" onClick={onRetry}>
            Try again
          </Button>
        </EmptyContent>
      </Empty>
    </div>
  );
}

export function CaptureList({
  view,
  selected,
  selection,
  bulkMenu,
  hrefFor,
  onCaptureGone,
}: {
  view: CaptureView;
  selected: string | null;
  // A list given no selection offers no box and no way into the mode.
  selection?: Selection | undefined;
  // What the mode can do belongs to the screen, so a row is handed the same actions the bar
  // draws rather than assembling a second set of its own.
  bulkMenu?: ReactNode;
  // The trash shows the same rows on its own screen, and a row that navigated to the Inbox to
  // be read would be leaving the only screen its actions make sense on.
  hrefFor?: (capture: Capture) => string;
  onCaptureGone?: ((id: string) => void) | undefined;
}) {
  const query = useCaptures(view);
  const process = useProcessCapture(view);
  const reopen = useReopenCapture();
  const remove = useDeleteCapture(view);
  const removeForever = useDeleteCapturePermanently(view);
  const restore = useRestoreCapture(view);
  const [processing, setProcessing] = useState<Capture | null>(null);
  const [addingToTask, setAddingToTask] = useState<Capture | null>(null);
  const [confirming, setConfirming] = useState<Capture | null>(null);

  // The view and what the list currently is are one identity, so changing tab and resolving from
  // a skeleton are the same movement: the placeholders leave the way a list does, and the rows
  // arrive the way a screen does.
  if (query.isPending) {
    return (
      <ViewTransition id={view} state="loading" className="p-2 pt-0">
        <CaptureRowsSkeleton label={`Loading ${viewLabels[view].toLowerCase()}`} rows={7} />
      </ViewTransition>
    );
  }

  if (query.isError) {
    return (
      <ViewTransition id={view} state="error" className="min-h-0 flex-1">
        <ListError message={query.error.message} onRetry={() => void query.refetch()} />
      </ViewTransition>
    );
  }

  const captures = pagedCaptures(query.data);

  if (captures.length === 0) {
    const { icon: Icon, title, description } = emptyCopy[view];

    return (
      <ViewTransition id={view} state="empty" className="min-h-0 flex-1 p-2">
        <Empty>
          <EmptyHeader>
            <EmptyMedia variant="icon">
              <Icon />
            </EmptyMedia>
            <EmptyTitle>{title}</EmptyTitle>
            <EmptyDescription>{description}</EmptyDescription>
          </EmptyHeader>
        </Empty>
      </ViewTransition>
    );
  }

  return (
    // The skeleton stands on the same geometry, so the list resolving in place is a rise rather
    // than rows arriving somewhere the placeholders were not.
    <ViewTransition id={view} state="ready" className="gap-2 p-2 pt-0">
      <ul aria-label={viewLabels[view]} className="flex flex-col gap-0.5">
        {captures.map((capture) => (
          <CaptureRow
            key={capture.id}
            capture={capture}
            view={view}
            href={hrefFor === undefined ? inboxHref(view, capture.id) : hrefFor(capture)}
            selectable={selection !== undefined}
            selecting={selection?.selecting === true}
            bulkMenu={bulkMenu}
            selected={capture.id === selected}
            held={selection?.ids.has(capture.id) === true}
            reopening={reopen.isPending && reopen.variables === capture.id}
            onSelectStart={(subject) => selection?.begin(subject.id)}
            onHeldChange={(id, held) => selection?.toggle(id, held)}
            onProcess={setProcessing}
            onAddToTask={setAddingToTask}
            onDismiss={(subject) => {
              process.mutate({ capture: subject, processing: { tasks: [] } });
              if (subject.id === selected) onCaptureGone?.(subject.id);
            }}
            onReopen={(subject) => {
              reopen.mutate(subject.id);
              if (subject.id === selected) onCaptureGone?.(subject.id);
            }}
            onDelete={(subject) => {
              remove.mutate(subject.id);
              if (subject.id === selected) onCaptureGone?.(subject.id);
            }}
            onDeleteForever={setConfirming}
            onRestore={(subject) => {
              restore.mutate(subject.id);
              if (subject.id === selected) onCaptureGone?.(subject.id);
            }}
          />
        ))}
      </ul>

      <ConfirmDialog
        open={confirming !== null}
        title="Delete permanently?"
        confirmLabel="Delete permanently"
        onOpenChange={(open) => {
          if (!open) {
            setConfirming(null);
          }
        }}
        onConfirm={() => {
          if (confirming !== null) {
            removeForever.mutate(confirming.id);
            if (confirming.id === selected) onCaptureGone?.(confirming.id);
            setConfirming(null);
          }
        }}
      >
        <p>This capture and its stored payload go now. There is no undo and no trash.</p>
      </ConfirmDialog>

      {/* The next page arrives as more of the same rows, so what waits for it looks like rows
          too, where a spinner under the button would say only that something is happening. */}
      {query.isFetchingNextPage ? (
        <CaptureRowsSkeleton label="Loading more captures" rows={3} />
      ) : query.hasNextPage ? (
        <div className="flex justify-center py-2">
          <Button variant="outline" size="sm" onClick={() => void query.fetchNextPage()}>
            Load more
          </Button>
        </div>
      ) : null}

      <ProcessDialog
        capture={processing}
        view={view}
        onClose={() => setProcessing(null)}
        onProcess={(subject, body) => {
          process.mutate({ capture: subject, processing: body });
          if (subject.id === selected) onCaptureGone?.(subject.id);
        }}
      />
      <AddToTaskDialog
        capture={addingToTask}
        onClose={() => setAddingToTask(null)}
        onAdd={(subject, task, description) => {
          process.mutate({
            capture: subject,
            processing: { task_id: task.id, description },
            task,
          });
          if (subject.id === selected) onCaptureGone?.(subject.id);
        }}
      />
    </ViewTransition>
  );
}
