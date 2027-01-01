import { useEffect } from "react";
import { useSearchParams } from "react-router";
import { DetailPage, DetailPane, DetailPanePlaceholder } from "@/components/layout/detail-pane";
import { ScreenHeader } from "@/components/layout/screen-header";
import { useScreenNavigate } from "@/components/layout/screen-location";
import { PANE, SplitHandle, useSplitPane } from "@/components/layout/split-view";
import { useWorkspaceChrome } from "@/components/layout/workspace-layout";
import { Banner } from "@/components/ui/banner";
import { CaptureBody, CaptureDetailActions } from "@/features/captures/capture-detail";
import { SelectionBar, SelectionRowMenu } from "@/features/selection/selection-bar";
import { useSelection } from "@/features/selection/use-selection";
import { TaskBody } from "@/features/tasks/task-detail";
import { type TrashView, toTrashView, trashHref } from "@/features/trash/trash-href";
import { TrashMenu } from "@/features/trash/trash-menu";
import { TrashTaskActions } from "@/features/trash/trash-task-detail";
import { TrashView as TrashLists } from "@/features/trash/trash-view";
import { useTrashBulk } from "@/features/trash/use-trash-bulk";
import { useWorkspace } from "@/features/workspace/use-workspace";
import { cn } from "@/lib/utils";

// The workspace decides how long the trash holds a record, so the retention is read rather than
// described: a workspace that purges nothing must not be told it does.
function Retention() {
  const days = useWorkspace().data?.purge_after_days;

  if (days === undefined) {
    return null;
  }

  return (
    <Banner id="trash-retention" label="Retention notice">
      {days === null
        ? "Nothing here is removed on a timer. Emptying the trash is the only thing that is final."
        : `Anything here is removed for good ${days} days after it was deleted.`}
    </Banner>
  );
}

const prompts: Record<TrashView, string> = {
  captures: "Select a capture to see its details.",
  tasks: "Select a task to see its details.",
};

// A deleted record is read here rather than on the screen it came from: the Inbox and Tasks
// answer for what is live, and a row whose only two actions are Restore and Delete permanently
// has nothing to do on either of them.
function DetailActions({ view, id, onGone }: { view: TrashView; id: string; onGone: () => void }) {
  return view === "captures" ? (
    <CaptureDetailActions id={id} view="deleted" onGone={onGone} />
  ) : (
    <TrashTaskActions id={id} onGone={onGone} />
  );
}

function DetailBody({ view, id, onGone }: { view: TrashView; id: string; onGone: () => void }) {
  return (
    <div className="p-4">
      {view === "captures" ? (
        <CaptureBody id={id} view="deleted" onGone={onGone} />
      ) : (
        <TaskBody id={id} view="deleted" onGone={onGone} />
      )}
    </div>
  );
}

export function TrashRoute() {
  const chrome = useWorkspaceChrome();
  const [searchParams] = useSearchParams();
  const navigate = useScreenNavigate();
  const split = useSplitPane();
  const view = toTrashView(searchParams.get("view"));
  const selected = searchParams.get("item");
  // An id means one thing in one view, so a selection made among captures must not survive into
  // the tasks: the scope is what resets it.
  const selection = useSelection(view);
  const bulk = useTrashBulk(view, selection);

  const close = () => navigate(trashHref(view), { replace: true });
  const itemGone = (id: string) => {
    // A row that has left the list takes its hold on the selection with it, or the bar goes on
    // counting something that is no longer there.
    selection.release(id);
    if (id === selected) {
      close();
    }
  };

  useEffect(() => {
    if (!selection.selecting && selected === null) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      // The mode is the nearer thing to leave: the detail was open before it started.
      if (selection.selecting) {
        selection.end();
        return;
      }
      navigate(trashHref(view), { replace: true });
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [selection, selected, navigate, view]);

  const listPane = (
    <>
      <ScreenHeader
        {...chrome}
        titleAction={<TrashMenu />}
        // While rows are held, the bulk row stands where the view tabs do, which is where the
        // Inbox puts its own: a selection is a mode, and switching tabs under it would change
        // what it applies to.
        tabRow={
          selection.selecting ? (
            <SelectionBar selection={selection} ids={bulk.ids} actions={bulk.actions} />
          ) : undefined
        }
      />
      <Retention />
      <main className="flex min-h-0 flex-1 flex-col overflow-y-auto">
        <TrashLists
          view={view}
          selected={selected}
          selection={selection}
          bulkMenu={<SelectionRowMenu selection={selection} actions={bulk.actions} />}
          onItemGone={itemGone}
        />
      </main>
      {bulk.dialog}
    </>
  );

  if (selected !== null && !split.canSplit) {
    return (
      <DetailPage
        toggle={chrome.toggle}
        trail={[{ to: trashHref(view), label: "Deleted" }]}
        actions={<DetailActions view={view} id={selected} onGone={close} />}
      >
        <DetailBody view={view} id={selected} onGone={close} />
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
              <DetailActions view={view} id={selected} onGone={close} />
            )
          }
        >
          {selected === null ? (
            <DetailPanePlaceholder>{prompts[view]}</DetailPanePlaceholder>
          ) : (
            <DetailBody view={view} id={selected} onGone={close} />
          )}
        </DetailPane>
      </section>
    </div>
  );
}
