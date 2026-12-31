import { QueryClientProvider } from "@tanstack/react-query";
import { render } from "@testing-library/react";
import { type ReactNode, useState } from "react";
import { createMemoryRouter, RouterProvider } from "react-router";
import { vi } from "vitest";
import { MotionProvider } from "@/components/motion-provider";
import { ThemeProvider } from "@/components/theme-provider";
import { Toaster } from "@/components/ui/sonner";
import { AuthProvider } from "@/features/auth/auth-provider";
import { createQueryClient } from "@/lib/query-client";
import { routes } from "@/router";

export function renderApp(initialEntries: string[] = ["/"]) {
  const queryClient = createQueryClient();
  const router = createMemoryRouter(routes, { initialEntries });

  const result = render(
    <ThemeProvider>
      <MotionProvider>
        <QueryClientProvider client={queryClient}>
          <AuthProvider>
            <RouterProvider router={router} />
            <Toaster />
          </AuthProvider>
        </QueryClientProvider>
      </MotionProvider>
    </ThemeProvider>,
  );

  return { router, queryClient, ...result };
}

// For a hook whose effect is a toast, with no screen that reaches it yet.
export function Providers({ children }: { children: ReactNode }) {
  const [queryClient] = useState(createQueryClient);

  return (
    <QueryClientProvider client={queryClient}>
      {children}
      <Toaster />
    </QueryClientProvider>
  );
}

/**
 * A window wide enough for a screen's two panes to split. jsdom reports 1024px, which is under
 * the floor `useSplitPane` holds two 380px panes to, so a test that wants the split has to say
 * so. Cleared by `vi.unstubAllGlobals()` like the viewport match beside it.
 */
export function widenViewport(width = 1600): void {
  vi.stubGlobal("innerWidth", width);
}

export function matchViewport(matches: boolean): void {
  vi.stubGlobal(
    "matchMedia",
    vi.fn().mockImplementation((query: string) => ({
      matches,
      media: query,
      onchange: null,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
      addListener: vi.fn(),
      removeListener: vi.fn(),
      dispatchEvent: vi.fn(),
    })),
  );
}
