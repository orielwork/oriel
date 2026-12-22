import { QueryClientProvider } from "@tanstack/react-query";
import { RouterProvider } from "react-router";
import { Toaster } from "sonner";
import { ErrorBoundary, ErrorView } from "@/components/error-boundary";
import { WorkspaceLayout } from "@/components/layout/workspace-layout";
import { MotionProvider } from "@/components/motion-provider";
import { ThemeProvider, useTheme } from "@/components/theme-provider";
import { AuthProvider, useAuth } from "@/features/auth/auth-provider";
import { createQueryClient } from "@/lib/query-client";
import { router } from "@/router";

const queryClient = createQueryClient();

function AppToaster() {
  const { theme } = useTheme();

  return <Toaster theme={theme} position="bottom-right" />;
}

function AutoErrorFallback({ error, reset }: { error: Error; reset: () => void }) {
  const { token } = useAuth();

  if (!token) {
    return (
      <div className="flex min-h-svh flex-col bg-background">
        <ErrorView error={error} onRetry={reset} />
      </div>
    );
  }

  return (
    <WorkspaceLayout>
      <ErrorView error={error} onRetry={reset} />
    </WorkspaceLayout>
  );
}

export function App() {
  return (
    <ErrorBoundary variant="screen">
      <ThemeProvider>
        <MotionProvider>
          <QueryClientProvider client={queryClient}>
            <AuthProvider>
              <ErrorBoundary
                fallback={(error, reset) => <AutoErrorFallback error={error} reset={reset} />}
              >
                <RouterProvider router={router} />
                <AppToaster />
              </ErrorBoundary>
            </AuthProvider>
          </QueryClientProvider>
        </MotionProvider>
      </ThemeProvider>
    </ErrorBoundary>
  );
}
