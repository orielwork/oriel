import { Check, Clock, Inbox, Trash2, TriangleAlert } from "lucide-react";
import { useState } from "react";
import { useSearchParams } from "react-router";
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
import { CaptureRow } from "./capture-row";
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

function Skeleton() {
  return (
    <div aria-busy className="flex flex-col gap-1 p-2">
      <span className="sr-only">Loading captures</span>
      {[0, 1, 2, 3].map((row) => (
        <span key={row} className="flex h-11 items-center px-2">
          <span aria-hidden className="h-3 w-full animate-pulse rounded-sm bg-muted" />
        </span>
      ))}
    </div>
  );
}

function ListError({ message, onRetry }: { message: string; onRetry: () => void }) {
  return (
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
  );
}

export function CaptureList({ view, selected }: { view: CaptureView; selected: string | null }) {
  const query = useCaptures(view);
  const process = useProcessCapture(view);
  const [params] = useSearchParams();
  const q = (params.get("q") ?? "").trim().toLowerCase();
  const reopen = useReopenCapture();
  const remove = useDeleteCapture(view);
  const removeForever = useDeleteCapturePermanently(view);
  const restore = useRestoreCapture(view);
  const [processing, setProcessing] = useState<Capture | null>(null);
  const [confirming, setConfirming] = useState<Capture | null>(null);

  if (query.isPending) {
    return <Skeleton />;
  }

  if (query.isError) {
    return <ListError message={query.error.message} onRetry={() => void query.refetch()} />;
  }

  const captures = pagedCaptures(query.data);
  const visible = q
    ? captures.filter((capture) => (capture.title ?? capture.text).toLowerCase().includes(q))
    : captures;

  if (visible.length === 0) {
    if (q && captures.length > 0) {
      return (
        <div className="flex flex-col gap-2 p-2">
          <Empty>
            <EmptyHeader>
              <EmptyMedia variant="icon">
                <Inbox />
              </EmptyMedia>
              <EmptyTitle>No matches</EmptyTitle>
              <EmptyDescription>No loaded captures match this filter.</EmptyDescription>
            </EmptyHeader>
          </Empty>
          {query.hasNextPage ? (
            <div className="flex justify-center py-2">
              <Button
                variant="outline"
                size="sm"
                aria-busy={query.isFetchingNextPage}
                disabled={query.isFetchingNextPage}
                onClick={() => void query.fetchNextPage()}
              >
                Load more
              </Button>
            </div>
          ) : null}
        </div>
      );
    }
    const { icon: Icon, title, description } = emptyCopy[view];

    return (
      <Empty>
        <EmptyHeader>
          <EmptyMedia variant="icon">
            <Icon />
          </EmptyMedia>
          <EmptyTitle>{title}</EmptyTitle>
          <EmptyDescription>{description}</EmptyDescription>
        </EmptyHeader>
      </Empty>
    );
  }

  return (
    <div className="flex flex-col gap-2 p-2">
      <ul aria-label={viewLabels[view]} className="flex flex-col gap-0.5">
        {visible.map((capture) => (
          <CaptureRow
            key={capture.id}
            capture={capture}
            view={view}
            selected={capture.id === selected}
            reopening={reopen.isPending && reopen.variables === capture.id}
            onProcess={setProcessing}
            onDismiss={(subject) => process.mutate({ id: subject.id, processing: { tasks: [] } })}
            onReopen={(subject) => reopen.mutate(subject.id)}
            onDelete={(subject) => remove.mutate(subject.id)}
            onDeleteForever={setConfirming}
            onRestore={(subject) => restore.mutate(subject.id)}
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
            setConfirming(null);
          }
        }}
      >
        <p className="line-clamp-3 break-words text-foreground">
          {confirming?.title ?? confirming?.text}
        </p>
        <p>This capture and its stored payload go now. There is no undo and no trash.</p>
      </ConfirmDialog>

      {query.hasNextPage ? (
        <div className="flex justify-center py-2">
          <Button
            variant="outline"
            size="sm"
            aria-busy={query.isFetchingNextPage}
            disabled={query.isFetchingNextPage}
            onClick={() => void query.fetchNextPage()}
          >
            Load more
          </Button>
        </div>
      ) : null}

      <ProcessDialog
        capture={processing}
        onClose={() => setProcessing(null)}
        onProcess={(subject, body) => process.mutate({ id: subject.id, processing: body })}
      />
    </div>
  );
}
