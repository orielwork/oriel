import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { HttpResponse, http } from "msw";
import { afterEach, describe, expect, it, vi } from "vitest";
import { readSidebarPreference, SIDEBAR_STORAGE_KEY } from "@/lib/sidebar-preference";
import { rememberToken } from "@/lib/token";
import { duplicateSequenceKeys } from "@/routes/screens";
import { matchViewport, renderApp } from "@/test/render";
import { server, sessionFixture, taskFixture } from "@/test/server";

afterEach(() => vi.unstubAllGlobals());

describe("workspace layout", () => {
  it("opens the sidebar expanded on a desktop viewport", async () => {
    matchViewport(true);
    rememberToken("test-token");
    renderApp(["/tasks"]);

    expect(await screen.findByRole("button", { name: "Close sidebar" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Open sidebar" })).not.toBeInTheDocument();
  });

  it("remembers that the sidebar was collapsed", async () => {
    matchViewport(true);
    const user = userEvent.setup();
    rememberToken("test-token");
    const first = renderApp(["/tasks"]);

    await user.click(await screen.findByRole("button", { name: "Close sidebar" }));

    await waitFor(() => expect(readSidebarPreference().collapsed).toBe(true));
    expect(localStorage.getItem(SIDEBAR_STORAGE_KEY)).toContain("collapsed");

    first.unmount();
    renderApp(["/tasks"]);

    expect(await screen.findByRole("button", { name: "Open sidebar" })).toBeInTheDocument();
  });

  it("moves between screens from the sidebar", async () => {
    matchViewport(true);
    const user = userEvent.setup();
    rememberToken("test-token");
    const { router } = renderApp(["/tasks"]);

    await user.click(await screen.findByRole("link", { name: "Stats" }));

    await waitFor(() => expect(router.state.location.pathname).toBe("/stats"));
    expect(screen.getByRole("heading", { name: "Stats" })).toBeInTheDocument();
  });

  it("keeps the screen row marked while one of its views is open", async () => {
    matchViewport(true);
    const user = userEvent.setup();
    rememberToken("test-token");
    const { router } = renderApp(["/tasks"]);

    const nav = await screen.findByRole("navigation", { name: "Screens" });
    const tasks = within(nav).getByRole("link", { name: "Tasks" });
    expect(tasks).toHaveAttribute("aria-current", "page");

    await user.click(within(nav).getByRole("link", { name: "Backlog" }));

    await waitFor(() => expect(router.state.location.search).toBe("?view=backlog"));
    expect(screen.getByText(/waiting for a day/)).toBeInTheDocument();
    expect(tasks).toHaveAttribute("aria-current", "page");
  });

  it("remembers that the views group was collapsed", async () => {
    matchViewport(true);
    const user = userEvent.setup();
    rememberToken("test-token");
    renderApp(["/tasks"]);

    const views = await screen.findByRole("button", { name: "Views" });
    expect(views).toHaveAttribute("aria-expanded", "true");

    await user.click(views);

    await waitFor(() => expect(readSidebarPreference().viewsOpen).toBe(false));
  });

  it("lists the settings sections in the sidebar", async () => {
    matchViewport(true);
    const user = userEvent.setup();
    rememberToken("test-token");
    const { router } = renderApp(["/settings"]);

    const nav = await screen.findByRole("navigation", { name: "Screens" });
    expect(within(nav).queryByRole("link", { name: "Inbox" })).not.toBeInTheDocument();

    await user.click(within(nav).getByRole("link", { name: "Appearance" }));
    await waitFor(() => expect(router.state.location.search).toBe("?view=appearance"));
    expect(screen.getByRole("heading", { name: "Appearance", level: 2 })).toBeInTheDocument();

    await user.click(within(nav).getByRole("link", { name: "Back to Oriel" }));
    await waitFor(() => expect(router.state.location.pathname).toBe("/tasks"));
  });

  it("keeps a screen's owner reachable from the header", async () => {
    matchViewport(true);
    const user = userEvent.setup();
    rememberToken("test-token");
    const { router } = renderApp(["/tasks"]);

    const nav = await screen.findByRole("navigation", { name: "Screens" });
    await user.click(within(nav).getByRole("link", { name: "Close" }));

    await waitFor(() => expect(router.state.location.pathname).toBe("/close"));
    expect(within(nav).getByRole("link", { name: "Close" })).toHaveAttribute(
      "aria-current",
      "page",
    );

    const breadcrumb = screen
      .getAllByRole("link", { name: "Tasks" })
      .find((link) => !nav.contains(link));
    await user.click(breadcrumb as HTMLElement);

    await waitFor(() => expect(router.state.location.pathname).toBe("/tasks"));
  });

  it("marks focus and the section it belongs to", async () => {
    matchViewport(true);
    rememberToken("test-token");
    renderApp(["/focus"]);

    const nav = await screen.findByRole("navigation", { name: "Screens" });
    expect(within(nav).getByRole("link", { name: "Focus" })).toHaveAttribute(
      "aria-current",
      "page",
    );
    expect(within(nav).getByRole("link", { name: "Tasks" })).toHaveAttribute(
      "aria-current",
      "page",
    );
  });

  it("closes the phone drawer with escape and gives focus back", async () => {
    matchViewport(false);
    const user = userEvent.setup();
    rememberToken("test-token");
    renderApp(["/tasks"]);

    const toggle = await screen.findByRole("button", { name: "Open sidebar" });
    await user.click(toggle);

    await waitFor(() =>
      expect(screen.getByRole("button", { name: "Close sidebar" })).toHaveFocus(),
    );

    await user.keyboard("{Escape}");

    expect(await screen.findByRole("button", { name: "Open sidebar" })).toHaveFocus();
  });

  it("goes to a screen with a key sequence", async () => {
    matchViewport(true);
    const user = userEvent.setup();
    rememberToken("test-token");
    const { router } = renderApp(["/tasks"]);
    await screen.findByRole("navigation", { name: "Screens" });

    await user.keyboard("gi");

    await waitFor(() => expect(router.state.location.pathname).toBe("/inbox"));
  });

  it("gives every row its own key, so none is shadowed by another", () => {
    expect(duplicateSequenceKeys()).toEqual([]);
  });

  it("reaches both the drafts view and the close screen by key", async () => {
    matchViewport(true);
    const user = userEvent.setup();
    rememberToken("test-token");
    const { router } = renderApp(["/tasks"]);
    await screen.findByRole("navigation", { name: "Screens" });

    await user.keyboard("gr");
    await waitFor(() => expect(router.state.location.search).toBe("?view=drafts"));

    await user.keyboard("ge");
    await waitFor(() => expect(router.state.location.pathname).toBe("/close"));
  });

  it("names an icon button on hover", async () => {
    matchViewport(true);
    const user = userEvent.setup();
    rememberToken("test-token");
    renderApp(["/tasks"]);

    await user.hover(await screen.findByRole("button", { name: "Search" }));

    expect(await screen.findByRole("tooltip", { name: /Search/ })).toHaveTextContent(/Search/);
  });

  it("opens settings from the workspace menu", async () => {
    matchViewport(true);
    const user = userEvent.setup();
    rememberToken("test-token");
    const { router } = renderApp(["/tasks"]);

    await user.click(await screen.findByRole("button", { name: /My Workspace/ }));
    await user.click(await screen.findByRole("menuitem", { name: "Settings" }));

    await waitFor(() => expect(router.state.location.pathname).toBe("/settings"));
  });

  it("switches the theme from settings", async () => {
    matchViewport(true);
    const user = userEvent.setup();
    rememberToken("test-token");
    renderApp(["/settings?view=appearance"]);

    await user.click(await screen.findByRole("button", { name: "Dark" }));

    expect(document.documentElement).toHaveClass("dark");
    expect(localStorage.getItem("oriel.theme")).toBe("dark");
  });

  it("counts unprocessed captures on the inbox row", async () => {
    matchViewport(true);
    rememberToken("test-token");
    server.use(
      http.get("*/v1/captures", () =>
        HttpResponse.json({ captures: [{ id: "a" }, { id: "b" }], next_cursor: null }),
      ),
    );
    renderApp(["/tasks"]);

    expect(await screen.findByRole("link", { name: "Inbox, 2 unprocessed" })).toBeInTheDocument();
  });

  it("shows a running session and opens focus from it", async () => {
    matchViewport(true);
    const user = userEvent.setup();
    rememberToken("test-token");
    server.use(
      http.get("*/v1/sessions/active", () =>
        HttpResponse.json({
          id: "session-1",
          task_id: "task-1",
          planned_focus_minutes: 25,
          state: "focus",
          started_at: Date.now() - 72_000,
          ended_at: null,
          deleted_at: null,
          deletion_token: null,
          created_at: 0,
          updated_at: 0,
        }),
      ),
    );
    const { router } = renderApp(["/tasks"]);

    const bar = await screen.findByRole("link", { name: /In a session/ });
    expect(bar).toHaveTextContent("1:12");

    await user.click(bar);

    await waitFor(() => expect(router.state.location.pathname).toBe("/focus"));
  });

  it("names the task the session is on", async () => {
    matchViewport(true);
    rememberToken("test-token");
    server.use(
      http.get("*/v1/sessions/active", () => HttpResponse.json(sessionFixture({ task_id: "t1" }))),
      http.get("*/v1/tasks/:id", ({ params }) =>
        HttpResponse.json(taskFixture({ id: String(params.id), title: "Ring the dentist" })),
      ),
    );
    renderApp(["/inbox"]);

    const bar = await screen.findByRole("link", { name: /In a session/ });
    // Knowing a session is running without knowing what it is on is the thing this fixes.
    await waitFor(() => expect(bar).toHaveTextContent("Ring the dentist"));
  });

  it("still says it is paused once it names the task", async () => {
    matchViewport(true);
    rememberToken("test-token");
    server.use(
      http.get("*/v1/sessions/active", () =>
        HttpResponse.json(sessionFixture({ task_id: "t1", state: "break" })),
      ),
      http.get("*/v1/tasks/:id", ({ params }) =>
        HttpResponse.json(taskFixture({ id: String(params.id), title: "Ring the dentist" })),
      ),
    );
    renderApp(["/inbox"]);

    // The task name must not have cost the state its words: a dot alone would leave a paused
    // session looking like a running one to anyone who cannot see the colour. Asserted after the
    // title has arrived, since before that the label is there whether it survives the title or not.
    const bar = await screen.findByRole("link", { name: /session|break/ });
    await waitFor(() => expect(bar).toHaveTextContent("Ring the dentist"));
    expect(bar).toHaveTextContent("On a break");
    expect(bar).not.toHaveTextContent("In a session");
  });

  it("sends the workspace root to today", async () => {
    matchViewport(true);
    rememberToken("test-token");
    const { router } = renderApp(["/"]);

    await waitFor(() => expect(router.state.location.pathname).toBe("/tasks"));
  });
});
