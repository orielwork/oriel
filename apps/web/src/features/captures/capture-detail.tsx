import { CircleSlash, Ellipsis, Flame, ListPlus, Trash2, Undo2, WandSparkles } from "lucide-react";
import { useEffect, useState } from "react";
import { useScreenIsCurrent } from "@/components/layout/screen-location";
import { ViewTransition } from "@/components/layout/view-transition";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Markdown } from "@/components/ui/markdown";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";

import { AddToTaskDialog } from "./add-to-task-dialog";
import { CaptureActionsSkeleton, CaptureDetailSkeleton } from "./capture-skeleton";
import { LinkPreview } from "./link-preview";
import { ProcessDialog } from "./process-dialog";
import { useCapture } from "./use-capture";
import {
  useDeleteCapture,
  useDeleteCapturePermanently,
  useProcessCapture,
  useReopenCapture,
  useRestoreCapture,
} from "./use-capture-actions";
import { type Capture, type CaptureView, canReopen } from "./use-captures";

export function CaptureDetailActions({
  id,
  view,
  onGone,
}: {
  id: string;
  view: CaptureView;
  onGone: () => void;
}) {
  const inTrash = view === "deleted";
  const query = useCapture(id, inTrash);
  const process = useProcessCapture(view);
  const reopen = useReopenCapture();
  const remove = useDeleteCapture(view);
  const removeForever = useDeleteCapturePermanently(view);
  const restore = useRestoreCapture(view);
  const [processing, setProcessing] = useState<Capture | null>(null);
  const [addingToTask, setAddingToTask] = useState<Capture | null>(null);
  const [confirming, setConfirming] = useState<Capture | null>(null);

  // Two buttons and the menu is what an unprocessed capture carries, which is every row in the
  // inbox and the only case worth holding room for.
  if (query.isPending) return <CaptureActionsSkeleton buttons={3} />;
  if (!query.data) return null;
  const capture = query.data;
  const unprocessed = capture.processed_at === null;

  return (
    <>
      <div className="flex items-center gap-1">
        {unprocessed && !inTrash ? (
          <Tooltip>
            <TooltipTrigger asChild>
              <Button
                variant="ghost"
                size="icon-sm"
                aria-label="Create task"
                onClick={() => setProcessing(capture)}
              >
                <WandSparkles className="text-muted-foreground" />
              </Button>
            </TooltipTrigger>
            <TooltipContent>Create task</TooltipContent>
          </Tooltip>
        ) : null}
        {unprocessed && !inTrash ? (
          <Tooltip>
            <TooltipTrigger asChild>
              <Button
                variant="ghost"
                size="icon-sm"
                aria-label="Add to task"
                onClick={() => setAddingToTask(capture)}
              >
                <ListPlus className="text-muted-foreground" />
              </Button>
            </TooltipTrigger>
            <TooltipContent>Add to task</TooltipContent>
          </Tooltip>
        ) : null}
        {canReopen(capture) && !inTrash ? (
          <Tooltip>
            <TooltipTrigger asChild>
              <Button
                variant="ghost"
                size="icon-sm"
                aria-label="Reopen"
                aria-busy={reopen.isPending}
                disabled={reopen.isPending}
                onClick={() => {
                  reopen.mutate(capture.id);
                  onGone();
                }}
              >
                <Undo2 className="text-muted-foreground" />
              </Button>
            </TooltipTrigger>
            <TooltipContent>Reopen</TooltipContent>
          </Tooltip>
        ) : null}
        {inTrash ? (
          <Tooltip>
            <TooltipTrigger asChild>
              <Button
                variant="ghost"
                size="icon-sm"
                aria-label="Restore"
                onClick={() => {
                  restore.mutate(capture.id);
                  onGone();
                }}
              >
                <Undo2 className="text-muted-foreground" />
              </Button>
            </TooltipTrigger>
            <TooltipContent>Restore</TooltipContent>
          </Tooltip>
        ) : null}

        <DropdownMenu>
          <Tooltip>
            <TooltipTrigger asChild>
              <DropdownMenuTrigger asChild>
                <Button variant="ghost" size="icon-sm" aria-label="More actions">
                  <Ellipsis className="text-muted-foreground" />
                </Button>
              </DropdownMenuTrigger>
            </TooltipTrigger>
            <TooltipContent>More actions</TooltipContent>
          </Tooltip>
          <DropdownMenuContent align="end">
            {inTrash ? (
              <DropdownMenuItem variant="destructive" onSelect={() => setConfirming(capture)}>
                <Flame />
                Delete permanently
              </DropdownMenuItem>
            ) : (
              <>
                {unprocessed ? (
                  <DropdownMenuItem
                    onSelect={() => {
                      process.mutate({ capture, processing: { tasks: [] } });
                      onGone();
                    }}
                  >
                    <CircleSlash />
                    Not relevant
                  </DropdownMenuItem>
                ) : null}
                {unprocessed ? <DropdownMenuSeparator /> : null}
                <DropdownMenuItem
                  variant="destructive"
                  onSelect={() => {
                    remove.mutate(capture.id);
                    onGone();
                  }}
                >
                  <Trash2 />
                  Delete to trash
                </DropdownMenuItem>
                <DropdownMenuItem variant="destructive" onSelect={() => setConfirming(capture)}>
                  <Flame />
                  Delete permanently
                </DropdownMenuItem>
              </>
            )}
          </DropdownMenuContent>
        </DropdownMenu>
      </div>

      <ProcessDialog
        capture={processing}
        view={view}
        onClose={() => setProcessing(null)}
        onProcess={(subject, body) => {
          process.mutate({ capture: subject, processing: body });
          onGone();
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
          onGone();
        }}
      />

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
            onGone();
          }
        }}
      >
        <p>This capture and its stored payload go now. There is no undo and no trash.</p>
      </ConfirmDialog>
    </>
  );
}

export function CaptureBody({
  id,
  view,
  onGone,
}: {
  id: string;
  view: CaptureView;
  onGone?: (() => void) | undefined;
}) {
  const inTrash = view === "deleted";
  const query = useCapture(id, inTrash);
  const current = useScreenIsCurrent();

  useEffect(() => {
    if (!query.isError || !current) return;
    const message = query.error.message.toLowerCase();
    if (message.includes("does not exist") || message.includes("not found")) {
      onGone?.();
    }
  }, [query.isError, query.error, onGone, current]);

  // The record and what the pane currently is are one identity, so opening another capture and
  // resolving from the skeleton are the same movement in the same pane.
  if (query.isPending) {
    return (
      <ViewTransition id={id} state="loading">
        <CaptureDetailSkeleton />
      </ViewTransition>
    );
  }

  if (query.isError) {
    const message = query.error.message.toLowerCase();
    if (onGone && (message.includes("does not exist") || message.includes("not found"))) {
      return null;
    }
    return (
      <ViewTransition id={id} state="error" className="items-start gap-3">
        <p className="text-sm text-muted-foreground">{query.error.message}</p>
        <Button variant="outline" size="sm" onClick={() => void query.refetch()}>
          Try again
        </Button>
      </ViewTransition>
    );
  }

  const capture = query.data;

  return (
    <ViewTransition id={id} state="ready" className="gap-4">
      {capture.title === null ? null : <h2 className="text-2xl font-bold">{capture.title}</h2>}
      <Markdown>{capture.text}</Markdown>

      {capture.links.length > 0 ? (
        <div className="flex flex-col gap-2">
          {capture.links.map((link) => (
            <LinkPreview key={link} url={link} />
          ))}
        </div>
      ) : null}
    </ViewTransition>
  );
}
