import { act, fireEvent, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { LEAVE_MS } from "@/components/layout/view-transition";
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

    // Recorded as it happens: on a busy machine the exit is over before the click returns.
    let left: { text: string | null; marked: string | null } | undefined;
    const observer = new MutationObserver(() => {
      const leaving = container.querySelector(".screen-leave");
      if (leaving !== null && left === undefined) {
        left = {
          text: leaving.textContent,
          marked: within(nav).getByRole("link", { name: "Inbox" }).getAttribute("aria-current"),
        };
      }
    });
    observer.observe(container, { subtree: true, childList: true, attributes: true });

    await user.click(within(nav).getByRole("link", { name: "Inbox" }));

    expect(router.state.location.pathname).toBe("/inbox");
    expect(await screen.findByText("Select a capture to see its details.")).toBeInTheDocument();
    expect(screen.queryByText("Select a task to see its details.")).not.toBeInTheDocument();
    expect(container.querySelector(".screen-leave")).toBeNull();
    observer.disconnect();
    expect(left?.text).toContain("Select a task to see its details.");
    expect(left?.marked).toBe("page");
  });

  it("times the exit from the first move, and ignores Escape meant for the screen it left", async () => {
    wideWithMotion();
    rememberToken("test-token");
    const { router, container } = renderApp(["/tasks?view=backlog&task=task-1"]);
    await screen.findByRole("navigation", { name: "Screens" });

    vi.useFakeTimers();
    try {
      await act(() => router.navigate("/inbox"));
      expect(container.querySelector(".screen-leave")).not.toBeNull();
      act(() => vi.advanceTimersByTime(LEAVE_MS - 40));
      fireEvent.keyDown(document.body, { key: "Escape" });
      expect(router.state.location.pathname).toBe("/inbox");

      await act(() => router.navigate("/activity"));
      act(() => vi.advanceTimersByTime(40));
      expect(container.querySelector(".screen-leave")).toBeNull();
      expect(router.state.location.pathname).toBe("/activity");
    } finally {
      vi.useRealTimers();
    }
  });

  it.each(["/inbox/", "/Inbox", "/%69nbox"])(
    "draws the screen for every address the router takes as its own: %s",
    async (address) => {
      widenViewport();
      matchViewport(true);
      rememberToken("test-token");
      renderApp([address]);

      expect(await screen.findByText("Select a capture to see its details.")).toBeInTheDocument();
    },
  );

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
