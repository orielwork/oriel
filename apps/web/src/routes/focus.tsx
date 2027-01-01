import { Link, useSearchParams } from "react-router";
import { type Crumb, DetailPage, DetailPane } from "@/components/layout/detail-pane";
import { ScreenHeader } from "@/components/layout/screen-header";
import { PANE, SplitHandle, useSplitPane } from "@/components/layout/split-view";
import { VIEW_ENTER, ViewTransition } from "@/components/layout/view-transition";
import { useWorkspaceChrome } from "@/components/layout/workspace-layout";
import { Button } from "@/components/ui/button";
import {
  Empty,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@/components/ui/empty";
import { focusHref } from "@/features/sessions/focus-href";
import { FocusSession } from "@/features/sessions/focus-session";
import { POLL_MS, useActiveSession } from "@/features/sessions/use-active-session";
import { StepList } from "@/features/tasks/step-list";
import { cn } from "@/lib/utils";
import { focusScreen, screenView, tasksScreen, viewPath } from "./screens";

// The steps are a pane beside the session where both fit, and a page of their own where they do
// not. One parameter says which the narrow layout is showing, the way `?item=` does elsewhere.

function Steps({ taskId }: { taskId: string }) {
  return (
    <div className={cn("p-4", VIEW_ENTER)}>
      {/* The same list the task's own panel is written in, so a step is ticked, renamed,
          reordered and deleted the same way wherever it is met. Polled, because this screen
          stays open on one task while the work happens. */}
      <StepList taskId={taskId} pollMs={POLL_MS} />
    </div>
  );
}

export function FocusRoute() {
  const chrome = useWorkspaceChrome();
  const split = useSplitPane();
  const [params] = useSearchParams();
  const query = useActiveSession();
  const session = query.data;
  const Icon = focusScreen.icon;

  // Focus hangs off Tasks, and Tasks is read a view at a time, so the way back is the view the
  // session was started from rather than whichever one a bare `/tasks` opens on. An unknown or
  // absent origin falls back to that first view, which is what arriving from the sidebar means.
  const from = screenView(tasksScreen, params.get("from"));
  const origin: Crumb = {
    to: from === undefined ? tasksScreen.path : viewPath(tasksScreen, from),
    label: from?.label ?? tasksScreen.label,
  };
  const stepsHref = focusHref(from?.value, true);

  const body = (() => {
    // A failed poll leaves the session on screen rather than replacing it, since the work is
    // still happening and the next poll is thirty seconds away.
    if (session === undefined) {
      return query.isError ? (
        <Empty>
          <EmptyHeader>
            <EmptyMedia variant="icon">
              <Icon />
            </EmptyMedia>
            <EmptyTitle>Could not read the session</EmptyTitle>
            <EmptyDescription>{query.error.message}</EmptyDescription>
          </EmptyHeader>
          <Button variant="outline" size="sm" onClick={() => void query.refetch()}>
            Try again
          </Button>
        </Empty>
      ) : (
        <div aria-busy className="m-auto flex w-full max-w-md flex-col items-center gap-4 p-4">
          <span className="sr-only">Loading the session</span>
          <span aria-hidden className="size-52 animate-pulse rounded-full bg-muted" />
          <span aria-hidden className="h-5 w-40 animate-pulse rounded-sm bg-muted" />
        </div>
      );
    }

    if (session === null) {
      return (
        <Empty>
          <EmptyHeader>
            <EmptyMedia variant="icon">
              <Icon />
            </EmptyMedia>
            <EmptyTitle>No session is running</EmptyTitle>
            <EmptyDescription>A session starts from a task.</EmptyDescription>
          </EmptyHeader>
          <Button variant="outline" size="sm" asChild>
            <Link to={tasksScreen.path}>Go to Tasks</Link>
          </Button>
        </Empty>
      );
    }

    return <FocusSession session={session} stepsHref={split.canSplit ? null : stepsHref} />;
  })();

  // What the pane currently is: a session arriving, going, or failing to be read. Each is a state
  // of the one pane, so each arrives the way a screen does.
  const phase =
    session === undefined
      ? query.isError
        ? "error"
        : "loading"
      : session === null
        ? "none"
        : "running";

  const sessionPane = (
    <>
      <ScreenHeader {...chrome} crumb={{ ...tasksScreen, label: origin.label, path: origin.to }} />
      <main className="flex min-h-0 flex-1 flex-col overflow-y-auto">
        <ViewTransition id="session" state={phase} className="min-h-0 flex-1">
          {body}
        </ViewTransition>
      </main>
    </>
  );

  // Too narrow to split, so the steps are the screen and the session is a step back up.
  if (session != null && params.get("steps") === "open" && !split.canSplit) {
    return (
      <DetailPage
        toggle={chrome.toggle}
        trail={[origin, { to: focusHref(from?.value), label: focusScreen.label }]}
        crumb="Steps"
      >
        <Steps taskId={session.task_id} />
      </DetailPage>
    );
  }

  // Nothing to put in the second pane until a session names a task for it.
  if (session == null || !split.canSplit) {
    return <div className={cn(PANE, "flex-1")}>{sessionPane}</div>;
  }

  return (
    <div ref={split.containerRef} className="flex min-h-0 flex-1">
      <div className={cn(PANE, "min-w-0 flex-1")}>{sessionPane}</div>
      <SplitHandle split={split} />
      <section
        aria-label="Steps"
        style={{ width: split.detailWidth }}
        className={cn(PANE, "shrink-0")}
      >
        <DetailPane label="Steps">
          <Steps taskId={session.task_id} />
        </DetailPane>
      </section>
    </div>
  );
}
