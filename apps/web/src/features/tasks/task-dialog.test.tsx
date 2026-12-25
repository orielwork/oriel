import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { HttpResponse, http } from "msw";
import { afterEach, describe, expect, it, vi } from "vitest";
import { rememberToken } from "@/lib/token";
import { matchViewport, renderApp } from "@/test/render";
import { server, taskFixture } from "@/test/server";

afterEach(() => vi.unstubAllGlobals());

function creating(sent: unknown[]) {
  return http.post("*/v1/tasks", async ({ request }) => {
    sent.push(await request.json());
    return HttpResponse.json(taskFixture({ id: "t9" }), { status: 201 });
  });
}

describe("capturing a task instead of a capture", () => {
  it("keeps the button on capture and puts the choice behind the caret", async () => {
    matchViewport(true);
    rememberToken("test-token");
    const user = userEvent.setup();
    renderApp(["/tasks"]);

    // Capture takes seconds and involves no decisions, so the button itself never asks one.
    await user.click(await screen.findByRole("button", { name: "Capture" }));
    expect(await screen.findByRole("dialog")).toHaveTextContent("Write it down now");
    await user.keyboard("{Escape}");

    await user.click(await screen.findByRole("button", { name: "Capture options" }));
    expect(screen.getByRole("menuitem", { name: "Capture" })).toBeInTheDocument();
    expect(screen.getByRole("menuitem", { name: "New task" })).toBeInTheDocument();
  });

  it("still sends the shortcut straight to capture", async () => {
    matchViewport(true);
    rememberToken("test-token");
    const user = userEvent.setup();
    renderApp(["/tasks"]);
    await screen.findByRole("navigation", { name: "Screens" });

    await user.keyboard("c");

    // The fast path stays one keystroke, not a keystroke and then a decision.
    expect(await screen.findByRole("dialog")).toHaveTextContent("Write it down now");
  });

  it("creates a task from the caret with a title and a first step", async () => {
    matchViewport(true);
    rememberToken("test-token");
    const sent: unknown[] = [];
    server.use(creating(sent));
    const user = userEvent.setup();
    renderApp(["/tasks"]);

    await user.click(await screen.findByRole("button", { name: "Capture options" }));
    await user.click(screen.getByRole("menuitem", { name: "New task" }));

    const dialog = await screen.findByRole("dialog");
    await user.type(within(dialog).getByLabelText("Title"), "Ring the dentist");
    await user.type(within(dialog).getByLabelText("First step"), "Look up the number");
    await user.click(within(dialog).getByRole("button", { name: "Create task" }));

    await waitFor(() =>
      expect(sent).toEqual([
        { title: "Ring the dentist", first_step: "Look up the number", status: "open" },
      ]),
    );
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
  });

  it("will not create a task without the step it cannot open without", async () => {
    matchViewport(true);
    rememberToken("test-token");
    const sent: unknown[] = [];
    server.use(creating(sent));
    const user = userEvent.setup();
    renderApp(["/tasks"]);

    await user.click(await screen.findByRole("button", { name: "Capture options" }));
    await user.click(screen.getByRole("menuitem", { name: "New task" }));

    const dialog = await screen.findByRole("dialog");
    await user.type(within(dialog).getByLabelText("Title"), "Ring the dentist");

    // The first step is what lets a task be open at all, so the form cannot send one without it.
    expect(within(dialog).getByRole("button", { name: "Create task" })).toBeDisabled();
    expect(sent).toEqual([]);
  });

  it("opens the composer from the Tasks header instead of explaining itself", async () => {
    matchViewport(true);
    rememberToken("test-token");
    const user = userEvent.setup();
    renderApp(["/tasks"]);

    await user.click(await screen.findByRole("button", { name: "New task" }));

    const dialog = await screen.findByRole("dialog");
    expect(within(dialog).getByLabelText("First step")).toBeInTheDocument();
    expect(screen.queryByText(/arrives with the Tasks screen/)).not.toBeInTheDocument();
  });

  it("offers the same choice from the phone header", async () => {
    matchViewport(false);
    rememberToken("test-token");
    const user = userEvent.setup();
    renderApp(["/tasks"]);

    // The sidebar is a closed drawer here, so the screen header is the only way to either.
    expect(screen.queryByRole("navigation", { name: "Screens" })).not.toBeInTheDocument();
    await user.click(await screen.findByRole("button", { name: "Capture options" }));

    expect(screen.getByRole("menuitem", { name: "Capture" })).toBeInTheDocument();
    await user.click(screen.getByRole("menuitem", { name: "New task" }));

    expect(within(await screen.findByRole("dialog")).getByLabelText("Title")).toBeInTheDocument();
  });
});
