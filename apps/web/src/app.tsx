import { QueryClientProvider } from "@tanstack/react-query";
import { RouterProvider } from "react-router";
import { ErrorBoundary } from "@/components/error-boundary";
import { MotionProvider } from "@/components/motion-provider";
import { ThemeProvider, useTheme } from "@/components/theme-provider";
import { Toaster } from "@/components/ui/sonner";
import { AuthProvider } from "@/features/auth/auth-provider";
import { createQueryClient } from "@/lib/query-client";
import { router } from "@/router";

const queryClient = createQueryClient();

function AppToaster() {
  const { theme } = useTheme();

  return <Toaster theme={theme} />;
}

export function App() {
  return (
    <ErrorBoundary variant="screen">
      <ThemeProvider>
        <MotionProvider>
          <QueryClientProvider client={queryClient}>
            <AuthProvider>
              <ErrorBoundary variant="screen">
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
