import { Archive, Inbox, TriangleAlert } from "lucide-react";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@/components/ui/empty";
import { ItemRow } from "./item-row";
import { ProcessDialog } from "./process-dialog";
import { useDeleteItem, useProcessItem, useReopenItem } from "./use-item-actions";
import { type Item, type ItemView, pagedItems, useItems } from "./use-items";

const emptyCopy: Record<ItemView, { icon: typeof Inbox; title: string; description: string }> = {
  inbox: {
    icon: Inbox,
    title: "Nothing to process",
    description: "Captures land here. Whatever you write down next waits in this list.",
  },
  archive: {
    icon: Archive,
    title: "Nothing in the archive",
    description: "References you keep, and items that aged out of the inbox, are listed here.",
  },
};

function Skeleton() {
  return (
    <div aria-busy className="flex flex-col gap-1 p-2">
      <span className="sr-only">Loading items</span>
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

export function ItemList({ view, selected }: { view: ItemView; selected: string | null }) {
  const query = useItems(view);
  const process = useProcessItem(view);
  const reopen = useReopenItem();
  const remove = useDeleteItem(view);
  const [processing, setProcessing] = useState<Item | null>(null);

  if (query.isPending) {
    return <Skeleton />;
  }

  if (query.isError) {
    return <ListError message={query.error.message} onRetry={() => void query.refetch()} />;
  }

  const items = pagedItems(query.data);
  if (items.length === 0) {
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
      <ul aria-label={view === "inbox" ? "Inbox" : "Archive"} className="flex flex-col gap-0.5">
        {items.map((item) => (
          <ItemRow
            key={item.id}
            item={item}
            view={view}
            selected={item.id === selected}
            reopening={reopen.isPending && reopen.variables === item.id}
            onProcess={setProcessing}
            onDecide={(subject, outcome) =>
              process.mutate({ id: subject.id, processing: { outcome } })
            }
            onReopen={(subject) => reopen.mutate(subject.id)}
            onDelete={(subject) => remove.mutate(subject.id)}
          />
        ))}
      </ul>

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
        item={processing}
        onClose={() => setProcessing(null)}
        onProcess={(subject, body) => process.mutate({ id: subject.id, processing: body })}
      />
    </div>
  );
}
