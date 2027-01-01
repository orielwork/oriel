import { act, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { HttpResponse, http } from "msw";
import { afterEach, describe, expect, it, vi } from "vitest";
import { readSidebarPreference, SIDEBAR_STORAGE_KEY } from "@/lib/sidebar-preference";
import { rememberToken } from "@/lib/token";
import { duplicateSequenceKeys } from "@/routes/screens";
import { matchViewport, renderApp, widenViewport } from "@/test/render";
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

    await user.click(await screen.findByRole("link", { name: "Activity" }));

    await waitFor(() => expect(router.state.location.pathname).toBe("/activity"));
    expect(screen.getByRole("heading", { name: "Activity" })).toBeInTheDocument();
  });

  it("keeps the screen row marked while one of its views is open", async () => {
    matchViewport(true);
    const user = userEvent.setup();
    rememberToken("test-token");
    const { router } = renderApp(["/tasks"]);

    const nav = await screen.findByRole("navigation", { name: "Screens" });
    const tasks = within(nav).getByRole("link", { name: "Planned" });
    expect(tasks).toHaveAttribute("aria-current", "page");

    await user.click(within(nav).getByRole("link", { name: "Backlog" }));

    await waitFor(() => expect(router.state.location.search).toBe("?view=backlog"));
    // A change of view fades the one being left out before the next rises in, so the copy it
    // arrives with is awaited rather than read off the same tick as the url.
    expect(await screen.findByText(/waiting for a day/)).toBeInTheDocument();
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

  it("lists the settings sections in the drawer on a phone", async () => {
    matchViewport(false);
    const user = userEvent.setup();
    rememberToken("test-token");
    const { router } = renderApp(["/settings"]);

    await user.click(await screen.findByRole("button", { name: "Open sidebar" }));
    expect(screen.queryByRole("dialog", { name: "Settings" })).not.toBeInTheDocument();
    const nav = await screen.findByRole("navigation", { name: "Screens" });
    expect(within(nav).queryByRole("link", { name: "Inbox" })).not.toBeInTheDocument();

    await user.click(within(nav).getByRole("link", { name: "Appearance" }));
    await waitFor(() => expect(router.state.location.search).toBe("?view=appearance"));
    expect(
      await screen.findByRole("heading", { name: "Appearance", level: 2 }),
    ).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Open sidebar" }));
    await user.click(within(nav).getByRole("link", { name: "Back to Oriel" }));
    await waitFor(() => expect(router.state.location.pathname).toBe("/tasks"));
  });

  it("floats settings over the screen it was opened from, and goes back to it", async () => {
    widenViewport();
    matchViewport(true);
    const user = userEvent.setup();
    rememberToken("test-token");
    const { router } = renderApp(["/inbox?view=older&capture=missing"]);
    await screen.findByRole("navigation", { name: "Screens" });

    await user.keyboard("gs");
    const settings = await screen.findByRole("dialog", { name: "Settings" });
    expect(router.state.location.pathname).toBe("/settings");
    expect(
      screen.getAllByRole("link", { name: /^Older/, current: "page", hidden: true }),
    ).not.toHaveLength(0);

    await user.click(within(settings).getByRole("link", { name: "Appearance" }));
    expect(
      await within(settings).findByRole("heading", { name: "Appearance", level: 2 }),
    ).toBeInTheDocument();
    expect(router.state.location.search).toBe("?view=appearance");

    await user.keyboard("{Escape}");
    await waitFor(() => expect(router.state.location.pathname).toBe("/inbox"));
    expect(router.state.location.search).toBe("?view=older&capture=missing");
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
  });

  it("hands focus back to the workspace menu when settings was opened from it", async () => {
    widenViewport();
    matchViewport(true);
    const user = userEvent.setup();
    rememberToken("test-token");
    renderApp(["/inbox"]);
    const menu = await screen.findByRole("button", { name: /My Workspace/ });

    await user.click(menu);
    await user.click(await screen.findByRole("menuitem", { name: /Settings/ }));
    await screen.findByRole("dialog", { name: "Settings" });
    await user.keyboard("{Escape}");

    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    expect(menu).toHaveFocus();
  });

  it("hands focus to the sidebar's toggle when the sidebar is collapsed", async () => {
    widenViewport();
    matchViewport(true);
    const user = userEvent.setup();
    rememberToken("test-token");
    renderApp(["/inbox"]);
    await user.click(await screen.findByRole("button", { name: "Close sidebar" }));
    act(() => (document.activeElement as HTMLElement | null)?.blur());

    await user.keyboard("gs");
    await screen.findByRole("dialog", { name: "Settings" });
    await user.keyboard("{Escape}");

    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    expect(screen.getByRole("button", { name: "Open sidebar" })).toHaveFocus();
  });

  it("keeps settings open when the record behind it turns out to be gone", async () => {
    widenViewport();
    matchViewport(true);
    const user = userEvent.setup();
    rememberToken("test-token");
    let answer = () => {};
    const asked = new Promise<void>((resolve) => {
      answer = resolve;
    });
    let answered = 0;
    server.use(
      http.get("*/v1/captures/:id", async () => {
        await asked;
        answered += 1;
        return HttpResponse.json(
          { title: "Not found", status: 404, detail: "Capture not found" },
          { status: 404 },
        );
      }),
    );
    const { router } = renderApp(["/inbox?capture=gone"]);
    await screen.findByRole("navigation", { name: "Screens" });
    await user.keyboard("gs");
    await screen.findByRole("dialog", { name: "Settings" });

    answer();
    // The client asks once more before it believes the record is gone.
    await waitFor(() => expect(answered).toBe(2), { timeout: 5000 });
    await act(() => new Promise((resolve) => setTimeout(resolve, 100)));
    expect(router.state.location.pathname).toBe("/settings");

    await user.keyboard("{Escape}");
    await waitFor(() => expect(router.state.location.search).toBe(""));
    expect(router.state.location.pathname).toBe("/inbox");
  });

  it("keeps settings open when a session started behind it gets its answer", async () => {
    widenViewport();
    matchViewport(true);
    const user = userEvent.setup();
    rememberToken("test-token");
    let answer = () => {};
    const asked = new Promise<void>((resolve) => {
      answer = resolve;
    });
    let refreshed = 0;
    server.use(
      http.get("*/v1/tasks/:id", ({ params }) =>
        HttpResponse.json(taskFixture({ id: String(params.id) })),
      ),
      http.get("*/v1/sessions/active", () => {
        refreshed += 1;
        return HttpResponse.json({ title: "Not found", status: 404 }, { status: 404 });
      }),
      http.post("*/v1/sessions", async () => {
        await asked;
        return HttpResponse.json(sessionFixture(), { status: 201 });
      }),
    );
    const { router } = renderApp(["/tasks?view=backlog&task=task-1"]);
    await user.click(await screen.findByRole("button", { name: "Start a session" }));
    act(() => (document.activeElement as HTMLElement | null)?.blur());
    await user.keyboard("gs");
    await screen.findByRole("dialog", { name: "Settings" });

    const before = refreshed;
    answer();
    await waitFor(() => expect(refreshed).toBeGreaterThan(before));
    await act(() => new Promise((resolve) => setTimeout(resolve, 100)));
    expect(router.state.location.pathname).toBe("/settings");
  });

  it("floats settings for every address the router takes as its own, and no other", async () => {
    matchViewport(true);
    rememberToken("test-token");
    const { unmount } = renderApp(["/SETTINGS"]);
    expect(await screen.findByRole("dialog", { name: "Settings" })).toBeInTheDocument();
    unmount();

    renderApp(["/settings/missing"]);
    await screen.findByRole("navigation", { name: "Screens" });
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("opens settings from its own address over Tasks", async () => {
    matchViewport(true);
    const user = userEvent.setup();
    rememberToken("test-token");
    const { router } = renderApp(["/settings?view=workspace"]);

    const settings = await screen.findByRole("dialog", { name: "Settings" });
    expect(within(settings).getByRole("link", { name: "Workspace" })).toHaveFocus();

    await user.click(within(settings).getByRole("button", { name: "Close" }));
    await waitFor(() => expect(router.state.location.pathname).toBe("/tasks"));
  });

  it("keeps a screen's owner reachable from the header", async () => {
    matchViewport(true);
    const user = userEvent.setup();
    rememberToken("test-token");
    const { router } = renderApp(["/tasks"]);

    const nav = await screen.findByRole("navigation", { name: "Screens" });
    await user.click(within(nav).getByRole("link", { name: "Focus" }));

    await waitFor(() => expect(router.state.location.pathname).toBe("/focus"));
    expect(within(nav).getByRole("link", { name: "Focus" })).toHaveAttribute(
      "aria-current",
      "page",
    );

    const breadcrumb = screen
      .getAllByRole("link", { name: "Planned" })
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
    expect(within(nav).getByRole("link", { name: "Planned" })).toHaveAttribute(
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

  it("reaches both a view and a screen of its own by key", async () => {
    matchViewport(true);
    const user = userEvent.setup();
    rememberToken("test-token");
    const { router } = renderApp(["/tasks"]);
    await screen.findByRole("navigation", { name: "Screens" });

    await user.keyboard("gr");
    await waitFor(() => expect(router.state.location.search).toBe("?view=drafts"));

    await user.keyboard("gf");
    await waitFor(() => expect(router.state.location.pathname).toBe("/focus"));
  });

  it("names an icon button on hover", async () => {
    matchViewport(true);
    const user = userEvent.setup();
    rememberToken("test-token");
    renderApp(["/tasks"]);

    await user.hover(await screen.findByRole("button", { name: "Capture" }));

    expect(await screen.findByRole("tooltip", { name: /Capture/ })).toHaveTextContent(/Capture/);
  });

  it("opens settings from the workspace menu", async () => {
    matchViewport(true);
    const user = userEvent.setup();
    rememberToken("test-token");
    const { router } = renderApp(["/tasks"]);

    await user.click(await screen.findByRole("button", { name: /My Workspace/ }));
    await user.click(await screen.findByRole("menuitem", { name: /Settings/ }));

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
    expect(bar).toHaveTextContent(/\d+:\d+/);

    await user.click(bar);

    await waitFor(() => expect(router.state.location.pathname).toBe("/focus"));
  });

  it("does not name the task the session is on", async () => {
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
    await waitFor(() => expect(bar).toHaveTextContent(/\d+:\d+/));
    expect(bar).not.toHaveTextContent("Ring the dentist");
  });

  it("still says it is paused", async () => {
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

    // The paused state keeps its words so a paused session does not look like a running one.
    const bar = await screen.findByRole("link", { name: /On a break/ });
    await waitFor(() => expect(bar).toHaveTextContent(/\d+:\d+/));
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
