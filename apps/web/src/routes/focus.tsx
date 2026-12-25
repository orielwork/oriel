import { Link } from "react-router";
import { Button } from "@/components/ui/button";
import {
  Empty,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@/components/ui/empty";
import { FocusSession } from "@/features/sessions/focus-session";
import { useActiveSession } from "@/features/sessions/use-active-session";
import { focusScreen, tasksScreen } from "./screens";

export function FocusRoute() {
  const query = useActiveSession();
  const Icon = focusScreen.icon;
  const session = query.data;

  // A failed poll leaves the session on screen rather than replacing it, since the work is still
  // happening and the next poll is thirty seconds away.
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
      <div aria-busy className="mx-auto flex w-full max-w-xl flex-col gap-4 px-4 py-8">
        <span className="sr-only">Loading the session</span>
        <span aria-hidden className="h-10 w-32 animate-pulse rounded-sm bg-muted" />
        <span aria-hidden className="h-4 w-1/2 animate-pulse rounded-sm bg-muted" />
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

  return <FocusSession session={session} />;
}
