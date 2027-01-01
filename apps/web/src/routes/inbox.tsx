import { CircleSlash, Trash2, Undo2 } from "lucide-react";
import { useEffect } from "react";
import { useSearchParams } from "react-router";
import { DetailPage, DetailPane, DetailPanePlaceholder } from "@/components/layout/detail-pane";
import { ScreenHeader } from "@/components/layout/screen-header";
import { useScreenNavigate } from "@/components/layout/screen-location";
import { PANE, SplitHandle, useSplitPane } from "@/components/layout/split-view";
import { useWorkspaceChrome } from "@/components/layout/workspace-layout";
import { CaptureBody, CaptureDetailActions } from "@/features/captures/capture-detail";
import { inboxHref } from "@/features/captures/capture-href";
import { CaptureList } from "@/features/captures/capture-list";
import { CapturesMenu } from "@/features/captures/captures-menu";
import {
  useDismissSelected,
  useReopenSelected,
  useTrashSelectedCaptures,
} from "@/features/captures/use-capture-bulk";
import {
  CAPTURE_VIEWS,
  type Capture,
  type CaptureView,
  pagedCaptures,
  useCaptures,
} from "@/features/captures/use-captures";
import {
  type SelectionActionSpec,
  SelectionBar,
  SelectionRowMenu,
} from "@/features/selection/selection-bar";
import { useSelection } from "@/features/selection/use-selection";
import { cn } from "@/lib/utils";

function toView(value: string | null): CaptureView {
  return CAPTURE_VIEWS.includes(value as CaptureView) ? (value as CaptureView) : "inbox";
}

const viewLabels: Record<CaptureView, string> = {
  inbox: "Inbox",
  older: "Older",
  processed: "Processed",
  deleted: "Deleted",
};

export function InboxRoute() {
  const chrome = useWorkspaceChrome();
  const [searchParams] = useSearchParams();
  const navigate = useScreenNavigate();
  const split = useSplitPane();
  const view = toView(searchParams.get("view"));
  const selected = searchParams.get("capture");
  const selection = useSelection(view);
  const captures = pagedCaptures(useCaptures(view).data);
  const dismiss = useDismissSelected();
  const reopen = useReopenSelected();
  const trash = useTrashSelectedCaptures();

  const close = () => navigate(inboxHref(view, undefined), { replace: true });

  // What an action runs on is the selection intersected with the rows that can take it: a held
  // row that cannot be dismissed is not a reason to refuse the dismissal of the rest.
  const chosen = (eligible: (capture: Capture) => boolean) =>
    captures.filter((capture) => selection.ids.has(capture.id) && eligible(capture));
  const live = (capture: Capture) => capture.deleted_at === null;
  const waiting = (capture: Capture) => live(capture) && capture.processed_at === null;
  const dealtWith = (capture: Capture) => live(capture) && capture.processed_at !== null;

  const run = (rows: Capture[], call: (ids: string[]) => void) => {
    if (rows.length === 0) {
      return;
    }
    const ids = rows.map((capture) => capture.id);
    selection.end();
    if (selected !== null && ids.includes(selected)) {
      close();
    }
    call(ids);
  };

  useEffect(() => {
    if (!selection.selecting && selected === null) {
      return;
    }
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== "Escape") {
        return;
      }
      // The mode is the nearer thing to leave: the detail was open before it started.
      if (selection.selecting) {
        selection.end();
        return;
      }
      navigate(inboxHref(view, undefined), { replace: true });
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [selection, selected, navigate, view]);

  const bulkActions: SelectionActionSpec[] = [
    ...(chosen(dealtWith).length > 0
      ? [
          {
            label: "Reopen selected",
            icon: Undo2,
            disabled: reopen.isPending,
            onRun: () => run(chosen(dealtWith), reopen.mutate),
          },
        ]
      : []),
    ...(chosen(waiting).length > 0
      ? [
          {
            label: "Dismiss selected",
            icon: CircleSlash,
            disabled: dismiss.isPending,
            onRun: () => run(chosen(waiting), dismiss.mutate),
          },
        ]
      : []),
    {
      label: "Delete to trash",
      icon: Trash2,
      destructive: true,
      disabled: trash.isPending || chosen(live).length === 0,
      onRun: () => run(chosen(live), trash.mutate),
    },
  ];

  const selectionBar = selection.selecting ? (
    <SelectionBar
      selection={selection}
      ids={captures.map((capture) => capture.id)}
      actions={bulkActions}
    />
  ) : undefined;

  const listPane = (
    <>
      <ScreenHeader
        {...chrome}
        // Clearing acts on what has been processed, so it stands only on the view that shows it,
        // the way the day's own menu stands only on the day being closed.
        titleAction={view === "processed" ? <CapturesMenu /> : undefined}
        tabRow={selectionBar}
      />
      <main className="flex min-h-0 flex-1 flex-col overflow-y-auto">
        <CaptureList
          view={view}
          selected={selected}
          selection={selection}
          bulkMenu={<SelectionRowMenu selection={selection} actions={bulkActions} />}
          onCaptureGone={(id) => {
            // A row that has left the list takes its hold on the selection with it, or the bar
            // goes on counting something that is no longer there.
            selection.release(id);
            close();
          }}
        />
      </main>
    </>
  );

  if (selected !== null && !split.canSplit) {
    return (
      <DetailPage
        toggle={chrome.toggle}
        trail={[{ to: inboxHref(view, undefined), label: viewLabels[view] }]}
        actions={<CaptureDetailActions id={selected} view={view} onGone={close} />}
      >
        <div className="p-4">
          <CaptureBody id={selected} view={view} onGone={close} />
        </div>
      </DetailPage>
    );
  }

  if (!split.canSplit) {
    return <div className={cn(PANE, "flex-1")}>{listPane}</div>;
  }

  return (
    <div ref={split.containerRef} className="flex min-h-0 flex-1">
      <div className={cn(PANE, "min-w-0 flex-1")}>{listPane}</div>
      <SplitHandle split={split} />
      <section
        aria-label="Details"
        style={{ width: split.detailWidth }}
        className={cn(PANE, "shrink-0")}
      >
        <DetailPane
          actions={
            selected === null ? undefined : (
              <CaptureDetailActions id={selected} view={view} onGone={close} />
            )
          }
        >
          {selected === null ? (
            <DetailPanePlaceholder>Select a capture to see its details.</DetailPanePlaceholder>
          ) : (
            <div className="p-4">
              <CaptureBody id={selected} view={view} onGone={close} />
            </div>
          )}
        </DetailPane>
      </section>
    </div>
  );
}
