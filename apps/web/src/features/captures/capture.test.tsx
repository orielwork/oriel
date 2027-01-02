import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { HttpResponse, http } from "msw";
import { describe, expect, it, vi } from "vitest";
import { rememberToken } from "@/lib/token";
import { matchViewport, renderApp } from "@/test/render";
import { server } from "@/test/server";

describe("capture", () => {
  it("captures a capture from the sidebar and from the shortcut", async () => {
    matchViewport(true);
    const user = userEvent.setup();
    const captured: string[] = [];
    rememberToken("test-token");
    server.use(
      http.post("*/v1/captures", async ({ request }) => {
        const body = (await request.json()) as { text: string };
        captured.push(body.text);
        return HttpResponse.json({ id: "capture-1", text: body.text }, { status: 201 });
      }),
    );
    renderApp(["/tasks"]);

    await user.click(await screen.findByRole("button", { name: "Capture" }));
    const dialog = await screen.findByRole("dialog");
    expect(within(dialog).getByLabelText("Title")).toHaveValue("");
    await waitFor(() => expect(screen.getByLabelText("What is on your mind?")).toHaveFocus());
    await user.type(screen.getByLabelText("What is on your mind?"), "Buy milk");
    await user.click(within(dialog).getByRole("button", { name: "Create capture" }));

    await waitFor(() => expect(captured).toEqual(["Buy milk"]));
    await waitFor(() =>
      expect(screen.queryByLabelText("What is on your mind?")).not.toBeInTheDocument(),
    );

    await user.keyboard("c");
    expect(await screen.findByLabelText("What is on your mind?")).toBeInTheDocument();
  });

  it("reports a capture the server rejects", async () => {
    matchViewport(true);
    const user = userEvent.setup();
    vi.spyOn(console, "error").mockImplementation(() => {});
    rememberToken("test-token");
    server.use(
      http.post("*/v1/captures", () =>
        HttpResponse.json(
          { title: "Too long", status: 422, detail: "The text is too long." },
          { status: 422 },
        ),
      ),
    );
    renderApp(["/tasks"]);

    await user.click(await screen.findByRole("button", { name: "Capture" }));
    await user.type(await screen.findByLabelText("What is on your mind?"), "Buy milk");
    await user.click(
      within(screen.getByRole("dialog")).getByRole("button", { name: "Create capture" }),
    );

    expect(await screen.findByText("The text is too long.")).toBeInTheDocument();
  });

  it("expands the body for longer writing", async () => {
    matchViewport(true);
    const user = userEvent.setup();
    rememberToken("test-token");
    renderApp(["/tasks"]);

    await user.click(await screen.findByRole("button", { name: "Capture" }));
    const body = await screen.findByLabelText("What is on your mind?");
    const editor = body.closest(".composer-editor");
    expect(editor).toHaveAttribute("data-expanded", "false");

    await user.click(screen.getByRole("button", { name: "Expand" }));
    expect(editor).toHaveAttribute("data-expanded", "true");

    await user.click(screen.getByRole("button", { name: "Collapse" }));
    expect(editor).toHaveAttribute("data-expanded", "false");
  });

  it("renders the editor menus outside the writing area", async () => {
    matchViewport(true);
    const user = userEvent.setup();
    rememberToken("test-token");
    renderApp(["/tasks"]);

    await user.click(await screen.findByRole("button", { name: "Capture" }));
    const writingArea = (await screen.findByLabelText("What is on your mind?")).closest(
      ".composer-editor",
    );
    const dialog = screen.getByRole("dialog");

    await waitFor(() =>
      expect(
        [...dialog.querySelectorAll(".bn-root.markdown-surface")].some(
          (node) => !writingArea?.contains(node),
        ),
      ).toBe(true),
    );
  });

  it("captures from the screen header on a phone", async () => {
    matchViewport(false);
    const user = userEvent.setup();
    rememberToken("test-token");
    renderApp(["/activity"]);

    await user.click(await screen.findByRole("button", { name: "Capture" }));

    expect(await screen.findByLabelText("What is on your mind?")).toBeInTheDocument();
  });

  it("applies an embed without submitting the composer it was opened from", async () => {
    matchViewport(true);
    const user = userEvent.setup();
    const captured: string[] = [];
    rememberToken("test-token");
    server.use(
      http.post("*/v1/captures", async ({ request }) => {
        const body = (await request.json()) as { text: string };
        captured.push(body.text);
        return HttpResponse.json({ id: "capture-1", text: body.text }, { status: 201 });
      }),
    );
    renderApp(["/tasks"]);

    await user.click(await screen.findByRole("button", { name: "Capture" }));
    const dialog = await screen.findByRole("dialog");
    await user.click(within(dialog).getByRole("button", { name: "Add attachment" }));
    await user.click(await screen.findByRole("menuitem", { name: /Image/ }));

    const url = await screen.findByPlaceholderText("Enter URL");
    const panel = url.closest(".bn-panel");
    expect(url.closest("form")?.parentElement?.closest("form")).toBeNull();
    await user.type(url, "not-a-url");
    panel?.querySelector("button")?.click();

    await waitFor(() => expect(screen.getByRole("dialog")).toBeInTheDocument());
    expect(captured).toEqual([]);
  });
});

describe("capture layering", () => {
  it("leaves navigation sequences to the workspace while the composer is open", async () => {
    matchViewport(true);
    const user = userEvent.setup();
    rememberToken("test-token");
    const { router } = renderApp(["/tasks"]);

    await user.click(await screen.findByRole("button", { name: "Capture" }));
    await screen.findByLabelText("What is on your mind?");

    await user.keyboard("gi");

    expect(router.state.location.pathname).toBe("/tasks");
    expect(screen.getByLabelText("What is on your mind?")).toBeInTheDocument();
  });

  it("gives focus back to the control that opened the composer", async () => {
    matchViewport(true);
    const user = userEvent.setup();
    rememberToken("test-token");
    renderApp(["/tasks"]);

    const trigger = await screen.findByRole("button", { name: "Capture" });
    await user.click(trigger);
    await screen.findByLabelText("What is on your mind?");

    await user.keyboard("{Escape}");

    await waitFor(() => expect(trigger).toHaveFocus());
  });
});
