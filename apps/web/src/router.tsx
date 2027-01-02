import type { ReactNode } from "react";
import {
  createBrowserRouter,
  Navigate,
  Outlet,
  type RouteObject,
  useNavigation,
} from "react-router";
import { WorkspaceLayout } from "@/components/layout/workspace-layout";
import { LoadingScreen } from "@/components/loading-screen";
import { useAuth } from "@/features/auth/auth-provider";
import { useDelayed } from "@/hooks/use-delayed";
import { readPreferences } from "@/lib/preferences";
import { ActivityRoute } from "./routes/activity";
import { FocusRoute } from "./routes/focus";
import { InboxRoute } from "./routes/inbox";
import { LoginRoute } from "./routes/login";
import { NotFoundRoute } from "./routes/not-found";
import { PlaceholderRoute } from "./routes/placeholder";
import {
  focusScreen,
  homePath,
  inboxScreen,
  screens,
  settingsScreen,
  statsScreen,
  tasksScreen,
  trashScreen,
} from "./routes/screens";
import { SettingsRoute } from "./routes/settings";
import { TasksRoute } from "./routes/tasks";
import { TrashRoute } from "./routes/trash";

const LOADER_DELAY_MS = 150;

const builtScreens: Record<string, ReactNode> = {
  [inboxScreen.path]: <InboxRoute />,
  [tasksScreen.path]: <TasksRoute />,
  [trashScreen.path]: <TrashRoute />,
  [focusScreen.path]: <FocusRoute />,
  [statsScreen.path]: <ActivityRoute />,
  [settingsScreen.path]: <SettingsRoute />,
};

const screenElements: Record<string, ReactNode> = Object.fromEntries(
  screens.map((screen) => [
    screen.path,
    builtScreens[screen.path] ?? <PlaceholderRoute screen={screen} />,
  ]),
);

function RootLayout() {
  const navigation = useNavigation();
  const navigating = useDelayed(navigation.state !== "idle", LOADER_DELAY_MS);

  return (
    <>
      <Outlet />
      {navigating ? <LoadingScreen /> : null}
    </>
  );
}

function HomeRedirect() {
  return <Navigate to={homePath(readPreferences().home)} replace />;
}

function ProtectedLayout() {
  const { token } = useAuth();

  if (!token) {
    return <Navigate to="/login" replace />;
  }
  return <WorkspaceLayout screens={screenElements} />;
}

function NotFoundGate() {
  const { token } = useAuth();

  if (!token) {
    return (
      <div className="flex min-h-svh flex-col bg-background">
        <NotFoundRoute />
      </div>
    );
  }

  return (
    <WorkspaceLayout>
      <NotFoundRoute />
    </WorkspaceLayout>
  );
}

export const routes: RouteObject[] = [
  {
    element: <RootLayout />,
    children: [
      { path: "/login", element: <LoginRoute /> },
      {
        path: "/",
        element: <ProtectedLayout />,
        children: [
          { index: true, element: <HomeRedirect /> },
          { path: "today", element: <Navigate to={tasksScreen.path} replace /> },
          ...screens.map((screen) => ({
            path: screen.path.slice(1),
          })),
        ],
      },
      { path: "*", element: <NotFoundGate /> },
    ],
  },
];

export const router = createBrowserRouter(routes);
