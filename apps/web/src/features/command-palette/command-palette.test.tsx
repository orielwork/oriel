import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { rememberToken } from "@/lib/token";
import { matchViewport, renderApp } from "@/test/render";

afterEach(() => vi.unstubAllGlobals());

describe("command palette", () => {
  it("opens from the search control and lists every screen and view", async () => {
    matchViewport(true);
    rememberToken("test-token");
    const user = userEvent.setup();
    const { router } = renderApp(["/tasks"]);

    await user.click(await screen.findByRole("button", { name: "Search" }));

    const dialog = await screen.findByRole("dialog");
    expect(screen.getByPlaceholderText("Search...")).toBeInTheDocument();

    for (const label of [
      "Inbox",
      "Tasks",
      "Focus",
      "Close",
      "Stats",
      "Settings",
      "Older",
      "Processed",
      "Deleted",
      "Today",
      "Backlog",
      "Done",
      "Drafts",
      "General",
      "Appearance",
      "Workspace",
      "Activity",
    ]) {
      expect(within(dialog).getByText(label)).toBeInTheDocument();
    }

    await user.click(within(dialog).getByText("Stats"));

    await waitFor(() => expect(router.state.location.pathname).toBe("/stats"));
  });

  it("narrows the list to the matches for the query", async () => {
    matchViewport(true);
    rememberToken("test-token");
    const user = userEvent.setup();
    renderApp(["/tasks"]);

    await user.click(await screen.findByRole("button", { name: "Search" }));
    const dialog = await screen.findByRole("dialog");

    const input = within(dialog).getByPlaceholderText("Search...");
    await user.type(input, "stat");

    expect(input).toHaveValue("stat");
    await waitFor(() => {
      expect(within(dialog).queryByText("Inbox")).not.toBeInTheDocument();
    });
    expect(await within(dialog).findByText("Stats")).toBeInTheDocument();
  });

  it("shows an empty state when nothing matches", async () => {
    matchViewport(true);
    rememberToken("test-token");
    const user = userEvent.setup();
    renderApp(["/tasks"]);

    await user.click(await screen.findByRole("button", { name: "Search" }));
    const dialog = await screen.findByRole("dialog");

    await user.type(within(dialog).getByPlaceholderText("Search..."), "zzzzzz");

    expect(await within(dialog).findByText("No results found.")).toBeInTheDocument();
  });

  it("opens from the search shortcut", async () => {
    matchViewport(true);
    rememberToken("test-token");
    renderApp(["/tasks"]);

    fireEvent.keyDown(window, { key: "k", ctrlKey: true });

    expect(await screen.findByRole("dialog")).toBeInTheDocument();
  });

  it("searches loaded captures and tasks and navigates to them", async () => {
    matchViewport(true);
    rememberToken("test-token");
    const user = userEvent.setup();
    const { router, queryClient } = renderApp(["/stats"]);

    queryClient.setQueryData(["captures", { view: "older" }], {
      pages: [
        {
          captures: [
            {
              id: "cap-1",
              title: null,
              text: "buy milk",
              processed_at: null,
              deleted_at: null,
              created_at: 1,
              updated_at: 1,
            },
          ],
          next_cursor: null,
        },
      ],
      pageParams: [null],
    } as never);
    queryClient.setQueryData(["tasks", { view: "planned", date: null }], {
      pages: [
        {
          tasks: [
            {
              id: "task-1",
              title: "Write report",
              status: "open",
              planned_for: "2026-12-25",
              rank: "a",
              deleted_at: null,
              created_at: 1,
              updated_at: 1,
            },
          ],
          next_cursor: null,
        },
      ],
      pageParams: [null],
    } as never);

    await user.click(await screen.findByRole("button", { name: "Search" }));
    const dialog = await screen.findByRole("dialog");

    expect(within(dialog).getByText("buy milk")).toBeInTheDocument();
    expect(within(dialog).getByText("Write report")).toBeInTheDocument();

    await user.type(within(dialog).getByPlaceholderText("Search..."), "milk");
    await waitFor(() => {
      expect(within(dialog).queryByText("Write report")).not.toBeInTheDocument();
    });

    await user.click(within(dialog).getByText("buy milk"));
    await waitFor(() =>
      expect(router.state.location.pathname + router.state.location.search).toBe(
        "/inbox?view=older&capture=cap-1",
      ),
    );
  });

  it("navigates to a loaded task from the palette", async () => {
    matchViewport(true);
    rememberToken("test-token");
    const user = userEvent.setup();
    const { router, queryClient } = renderApp(["/inbox"]);

    const task = {
      id: "task-9",
      title: "Call dentist",
      status: "open",
      planned_for: "2026-12-25",
      rank: "a",
      deleted_at: null,
      created_at: 1,
      updated_at: 1,
    };
    queryClient.setQueryData(["tasks", { view: "planned", date: null }], {
      pages: [{ tasks: [task], next_cursor: null }],
      pageParams: [null],
    } as never);
    queryClient.setQueryData(["task", "task-9"], task as never);

    await user.click(await screen.findByRole("button", { name: "Search" }));
    const dialog = await screen.findByRole("dialog");
    await user.click(within(dialog).getByText("Call dentist"));

    await waitFor(() =>
      expect(router.state.location.pathname + router.state.location.search).toBe(
        "/tasks?task=task-9",
      ),
    );
  });
});
