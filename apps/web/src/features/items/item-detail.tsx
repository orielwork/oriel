import { ArrowLeft, Trash2, Undo2, X } from "lucide-react";
import { type ReactNode, useRef, useState } from "react";
import { Link, useNavigate } from "react-router";
import { Button } from "@/components/ui/button";
import { Dialog, DialogClose, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { useWorkspace } from "@/features/workspace/use-workspace";
import { formatMoment, timeAgo } from "@/lib/time";
import { inboxHref } from "./item-href";
import { outcomeLabels } from "./item-row";
import { ProcessDialog } from "./process-dialog";
import { useItem } from "./use-item";
import { useDeleteItem, useProcessItem, useReopenItem } from "./use-item-actions";
import { canReopen, type Item, type ItemView } from "./use-items";

function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex items-baseline justify-between gap-4 border-b py-2 last:border-b-0">
      <dt className="text-xs text-muted-foreground">{label}</dt>
      <dd className="min-w-0 text-right text-[13px]">{children}</dd>
    </div>
  );
}

function ItemBody({ id, view, onGone }: { id: string; view: ItemView; onGone: () => void }) {
  const query = useItem(id);
  const timeZone = useWorkspace().data?.time_zone;
  const process = useProcessItem(view);
  const reopen = useReopenItem();
  const remove = useDeleteItem(view);
  const [processing, setProcessing] = useState<Item | null>(null);

  if (query.isPending) {
    return (
      <div aria-busy className="flex flex-col gap-2">
        <span className="sr-only">Loading the item</span>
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

  const item = query.data;

  return (
    <div className="flex flex-col gap-4">
      <p className="text-sm break-words whitespace-pre-wrap">{item.text}</p>

      <div className="flex flex-wrap gap-2">
        {item.outcome === null ? (
          <Button variant="outline" size="sm" onClick={() => setProcessing(item)}>
            Process
          </Button>
        ) : null}
        {canReopen(item) ? (
          <Button
            variant="outline"
            size="sm"
            aria-busy={reopen.isPending}
            disabled={reopen.isPending}
            onClick={() => {
              reopen.mutate(item.id);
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
            remove.mutate(item.id);
            onGone();
          }}
        >
          <Trash2 />
          Delete
        </Button>
      </div>

      <dl className="flex flex-col">
        <Field label="Captured">
          <span title={formatMoment(item.created_at, timeZone)}>{timeAgo(item.created_at)}</span>
        </Field>
        <Field label="Source">{item.source}</Field>
        {item.outcome === null || item.processed_at === null ? null : (
          <Field label="Processed">
            {outcomeLabels[item.outcome]}, {timeAgo(item.processed_at)}
          </Field>
        )}
      </dl>

      {item.links.length > 0 ? (
        <div className="flex flex-col gap-1">
          <h3 className="text-xs text-muted-foreground">Links</h3>
          <ul className="flex flex-col gap-1">
            {item.links.map((link) => (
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

      {item.tasks.length > 0 ? (
        <div className="flex flex-col gap-1">
          <h3 className="text-xs text-muted-foreground">Tasks</h3>
          <ul className="flex flex-col gap-1">
            {item.tasks.map((task) => (
              <li key={task.id} className="rounded-lg border px-2 py-1.5">
                <p className="text-[13px]">{task.title}</p>
                {task.next_action === "" ? null : (
                  <p className="text-xs text-muted-foreground">{task.next_action}</p>
                )}
              </li>
            ))}
          </ul>
        </div>
      ) : null}

      <ProcessDialog
        item={processing}
        onClose={() => setProcessing(null)}
        onProcess={(subject, body) => {
          process.mutate({ id: subject.id, processing: body });
          onGone();
        }}
      />
    </div>
  );
}

export function ItemSheet({ id, view }: { id: string | null; view: ItemView }) {
  const navigate = useNavigate();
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
  const close = () => navigate(inboxHref(view), { replace: true });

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
            <DialogTitle>Item</DialogTitle>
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
          <ItemBody id={subject} view={view} onGone={close} />
        </DialogContent>
      )}
    </Dialog>
  );
}

export function ItemPage({ id, view }: { id: string; view: ItemView }) {
  const navigate = useNavigate();

  return (
    <div className="flex flex-col gap-4 p-2">
      <div className="flex items-center">
        <Button variant="ghost" size="sm" asChild>
          <Link to={inboxHref(view)}>
            <ArrowLeft />
            {view === "archive" ? "Archive" : "Inbox"}
          </Link>
        </Button>
      </div>
      <ItemBody id={id} view={view} onGone={() => navigate(inboxHref(view), { replace: true })} />
    </div>
  );
}
