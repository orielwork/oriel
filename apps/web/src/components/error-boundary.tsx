import { TriangleAlert } from "lucide-react";
import { Component, type ErrorInfo, type ReactNode } from "react";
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
    <div role="alert" className="flex flex-1 flex-col">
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

    const screen = (this.props.variant ?? "screen") === "screen";
    return (
      <div className={cn("flex flex-col", screen ? "min-h-svh" : "flex-1")}>
        <ErrorView error={this.state.error} onRetry={reset} />
      </div>
    );
  }
}
