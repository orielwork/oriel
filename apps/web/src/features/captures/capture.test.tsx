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
    await user.type(await screen.findByLabelText("What is on your mind?"), "Buy milk");
    await user.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Capture" }));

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
    await user.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Capture" }));

    expect(await screen.findByText("The text is too long.")).toBeInTheDocument();
  });

  it("captures from the screen header on a phone", async () => {
    matchViewport(false);
    const user = userEvent.setup();
    rememberToken("test-token");
    renderApp(["/stats"]);

    await user.click(await screen.findByRole("button", { name: "Capture" }));

    expect(await screen.findByLabelText("What is on your mind?")).toBeInTheDocument();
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
