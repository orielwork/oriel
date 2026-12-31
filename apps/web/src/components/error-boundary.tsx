import { TriangleAlert } from "lucide-react";
import { Component, type ErrorInfo, type ReactNode } from "react";
import { PANE } from "@/components/layout/split-view";
import { VIEW_ENTER } from "@/components/layout/view-transition";
import { Button } from "@/components/ui/button";
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@/components/ui/empty";
import { cn } from "@/lib/utils";

interface ErrorBoundaryProps {
  children: ReactNode;
  variant?: "screen" | "workspace";
  fallback?: (error: Error, reset: () => void) => ReactNode;
}

interface ErrorBoundaryState {
  error: Error | null;
}

export function ErrorView({ error, onRetry }: { error: Error; onRetry: () => void }) {
  return (
    <div role="alert" className={cn("flex flex-1 flex-col", VIEW_ENTER)}>
      <Empty>
        <EmptyHeader>
          <EmptyMedia variant="icon">
            <TriangleAlert />
          </EmptyMedia>
          <EmptyTitle>Something went wrong</EmptyTitle>
          <EmptyDescription>{error.message}</EmptyDescription>
        </EmptyHeader>
        <EmptyContent>
          <div className="flex flex-wrap items-center justify-center gap-2">
            <Button onClick={onRetry}>Try again</Button>
            <Button variant="outline" onClick={() => window.location.assign("/")}>
              Back to workspace
            </Button>
          </div>
        </EmptyContent>
      </Empty>
    </div>
  );
}

export class ErrorBoundary extends Component<ErrorBoundaryProps, ErrorBoundaryState> {
  override state: ErrorBoundaryState = { error: null };

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return { error };
  }

  override componentDidCatch(error: Error, info: ErrorInfo): void {
    console.error(error, info);
  }

  override render() {
    if (!this.state.error) {
      return this.props.children;
    }

    const reset = () => this.setState({ error: null });
    if (this.props.fallback) {
      return this.props.fallback(this.state.error, reset);
    }

    const view = <ErrorView error={this.state.error} onRetry={reset} />;
    if ((this.props.variant ?? "screen") !== "screen") {
      return <div className="flex flex-1 flex-col">{view}</div>;
    }

    // A failure outside the workspace has no card around it, so it draws the ground and the pane
    // the working area sits in rather than reporting itself against a bare page.
    return (
      <div className="flex min-h-svh flex-col bg-sidebar sm:p-2">
        <div className={cn(PANE, "flex-1")}>{view}</div>
      </div>
    );
  }
}
