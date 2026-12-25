import { ArrowLeft, Flame, Trash2, Undo2, X } from "lucide-react";
import { type ReactNode, useRef, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { Dialog, DialogClose, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { useWorkspace } from "@/features/workspace/use-workspace";
import { formatMoment, timeAgo } from "@/lib/time";
import { inboxHref } from "./capture-href";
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

const viewLabels: Record<CaptureView, string> = {
  inbox: "Inbox",
  older: "Older",
  processed: "Processed",
  deleted: "Deleted",
};

function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex items-baseline justify-between gap-4 border-b py-2 last:border-b-0">
      <dt className="text-xs text-muted-foreground">{label}</dt>
      <dd className="min-w-0 text-right text-[13px]">{children}</dd>
    </div>
  );
}

function CaptureBody({ id, view, onGone }: { id: string; view: CaptureView; onGone: () => void }) {
  const inTrash = view === "deleted";
  const query = useCapture(id, inTrash);
  const timeZone = useWorkspace().data?.time_zone;
  const process = useProcessCapture(view);
  const reopen = useReopenCapture();
  const remove = useDeleteCapture(view);
  const removeForever = useDeleteCapturePermanently(view);
  const restore = useRestoreCapture(view);
  const [processing, setProcessing] = useState<Capture | null>(null);
  const [confirming, setConfirming] = useState<Capture | null>(null);

  if (query.isPending) {
    return (
      <div aria-busy className="flex flex-col gap-2">
        <span className="sr-only">Loading the capture</span>
        <span aria-hidden className="h-3 w-3/4 animate-pulse rounded-sm bg-muted" />
        <span aria-hidden className="h-3 w-1/2 animate-pulse rounded-sm bg-muted" />
      </div>
    );
  }

  if (query.isError) {
    return (
      <div className="flex flex-col items-start gap-3">
        <p className="text-sm text-muted-foreground">{query.error.message}</p>
        <Button variant="outline" size="sm" onClick={() => void query.refetch()}>
          Try again
        </Button>
      </div>
    );
  }

  const capture = query.data;

  return (
    <div className="flex flex-col gap-4">
      {capture.title === null ? null : <h2 className="text-sm font-medium">{capture.title}</h2>}
      <p className="text-sm break-words whitespace-pre-wrap">{capture.text}</p>

      {/* Opened from the trash the record is a tombstone, so it answers for the same two actions
          the row does and not for the ones that only make sense on a live capture. */}
      <div className="flex flex-wrap gap-2">
        {inTrash ? (
          <Button
            variant="outline"
            size="sm"
            onClick={() => {
              restore.mutate(capture.id);
              onGone();
            }}
          >
            <Undo2 />
            Restore
          </Button>
        ) : (
          <>
            {capture.processed_at === null ? (
              <Button variant="outline" size="sm" onClick={() => setProcessing(capture)}>
                Process
              </Button>
            ) : null}
            {canReopen(capture) ? (
              <Button
                variant="outline"
                size="sm"
                aria-busy={reopen.isPending}
                disabled={reopen.isPending}
                onClick={() => {
                  reopen.mutate(capture.id);
                  onGone();
                }}
              >
                <Undo2 />
                Reopen
              </Button>
            ) : null}
            <Button
              variant="ghost"
              size="sm"
              onClick={() => {
                remove.mutate(capture.id);
                onGone();
              }}
            >
              <Trash2 />
              Delete
            </Button>
          </>
        )}
        <Button variant="ghost" size="sm" onClick={() => setConfirming(capture)}>
          <Flame />
          Delete permanently
        </Button>
      </div>

      <dl className="flex flex-col">
        <Field label="Captured">
          <span title={formatMoment(capture.created_at, timeZone)}>
            {timeAgo(capture.created_at)}
          </span>
        </Field>
        <Field label="Source">{capture.source}</Field>
        {capture.processed_at === null ? null : (
          <Field label="Processed">{timeAgo(capture.processed_at)}</Field>
        )}
      </dl>

      {capture.links.length > 0 ? (
        <div className="flex flex-col gap-1">
          <h3 className="text-xs text-muted-foreground">Links</h3>
          <ul className="flex flex-col gap-1">
            {capture.links.map((link) => (
              <li key={link}>
                <a
                  href={link}
                  target="_blank"
                  rel="noreferrer"
                  className="text-[13px] break-all underline underline-offset-4 hover:text-primary"
                >
                  {link}
                </a>
              </li>
            ))}
          </ul>
        </div>
      ) : null}

      <ProcessDialog
        capture={processing}
        onClose={() => setProcessing(null)}
        onProcess={(subject, body) => {
          process.mutate({ id: subject.id, processing: body });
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
        <p className="line-clamp-3 break-words text-foreground">
          {confirming?.title ?? confirming?.text}
        </p>
        <p>This capture and its stored payload go now. There is no undo and no trash.</p>
      </ConfirmDialog>
    </div>
  );
}

export function CaptureSheet({ id, view }: { id: string | null; view: CaptureView }) {
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const q = params.get("q")?.trim() || undefined;
  const shown = useRef<string | null>(null);
  const openedFrom = useRef<HTMLElement | null>(null);
  const panel = useRef<HTMLDivElement>(null);
  const wasOpen = useRef(false);
  // Radix hands focus back to a DialogTrigger, and a row link opens this sheet instead.
  if (id !== null && !wasOpen.current) {
    openedFrom.current =
      document.activeElement instanceof HTMLElement ? document.activeElement : null;
  }
  wasOpen.current = id !== null;
  if (id !== null) {
    shown.current = id;
  }
  const subject = shown.current;
  const close = () => navigate(inboxHref(view, undefined, q), { replace: true });

  return (
    <Dialog
      open={id !== null}
      onOpenChange={(open) => {
        if (!open) {
          close();
        }
      }}
    >
      {subject === null ? null : (
        <DialogContent
          key={subject}
          ref={panel}
          tabIndex={-1}
          variant="sheet"
          aria-describedby={undefined}
          // A tooltip on the first control would open with it and swallow the first Escape.
          onOpenAutoFocus={(event) => {
            event.preventDefault();
            panel.current?.focus();
          }}
          onCloseAutoFocus={(event) => {
            event.preventDefault();
            openedFrom.current?.focus();
          }}
        >
          <div className="flex items-center justify-between gap-2">
            <DialogTitle>Capture</DialogTitle>
            <Tooltip>
              <TooltipTrigger asChild>
                <DialogClose asChild>
                  <Button variant="ghost" size="icon-sm" aria-label="Close">
                    <X className="text-muted-foreground" />
                  </Button>
                </DialogClose>
              </TooltipTrigger>
              <TooltipContent>Close</TooltipContent>
            </Tooltip>
          </div>
          <CaptureBody id={subject} view={view} onGone={close} />
        </DialogContent>
      )}
    </Dialog>
  );
}

export function CapturePage({ id, view }: { id: string; view: CaptureView }) {
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const q = params.get("q")?.trim() || undefined;

  return (
    <div className="flex flex-col gap-4 p-2">
      <div className="flex items-center">
        <Button variant="ghost" size="sm" asChild>
          <Link to={inboxHref(view, undefined, q)}>
            <ArrowLeft />
            {viewLabels[view]}
          </Link>
        </Button>
      </div>
      <CaptureBody
        id={id}
        view={view}
        onGone={() => navigate(inboxHref(view, undefined, q), { replace: true })}
      />
    </div>
  );
}
