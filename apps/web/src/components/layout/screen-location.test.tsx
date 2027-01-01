import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { rememberToken } from "@/lib/token";
import { matchViewport, renderApp, widenViewport } from "@/test/render";

afterEach(() => vi.unstubAllGlobals());

// Wide, and with motion on: `matchViewport(true)` answers yes to reduced motion as well.
function wideWithMotion() {
  widenViewport();
  matchViewport(false);
  const none = window.matchMedia("");
  vi.stubGlobal("matchMedia", (query: string) => ({
    ...none,
    media: query,
    matches: query.includes("min-width"),
  }));
}

describe("moving between screens", () => {
  it("lets the screen being left go before the next arrives, and marks the sidebar at once", async () => {
    wideWithMotion();
    const user = userEvent.setup();
    rememberToken("test-token");
    const { router, container } = renderApp(["/tasks?view=backlog"]);
    const nav = await screen.findByRole("navigation", { name: "Screens" });
    await screen.findByText("Select a task to see its details.");

    await user.click(within(nav).getByRole("link", { name: "Inbox" }));

    expect(router.state.location.pathname).toBe("/inbox");
    const leaving = container.querySelector<HTMLElement>(".screen-leave");
    expect(leaving).not.toBeNull();
    expect(
      within(leaving as HTMLElement).getByText("Select a task to see its details."),
    ).toBeInTheDocument();
    expect(within(nav).getByRole("link", { name: "Inbox" })).toHaveAttribute(
      "aria-current",
      "page",
    );

    expect(await screen.findByText("Select a capture to see its details.")).toBeInTheDocument();
    expect(screen.queryByText("Select a task to see its details.")).not.toBeInTheDocument();
    expect(container.querySelector(".screen-leave")).toBeNull();
  });

  it("does not wait for an animation that reduced motion has turned off", async () => {
    widenViewport();
    matchViewport(true);
    const user = userEvent.setup();
    rememberToken("test-token");
    const { container } = renderApp(["/tasks"]);
    const nav = await screen.findByRole("navigation", { name: "Screens" });

    await user.click(within(nav).getByRole("link", { name: "Inbox" }));

    expect(container.querySelector(".screen-leave")).toBeNull();
    await waitFor(() =>
      expect(screen.getByText("Select a capture to see its details.")).toBeInTheDocument(),
    );
  });
});
