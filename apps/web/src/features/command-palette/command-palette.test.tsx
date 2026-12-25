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
});
