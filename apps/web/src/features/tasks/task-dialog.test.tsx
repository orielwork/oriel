import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { HttpResponse, http } from "msw";
import { afterEach, describe, expect, it, vi } from "vitest";
import { rememberToken } from "@/lib/token";
import { matchViewport, renderApp } from "@/test/render";
import { server, taskFixture } from "@/test/server";

afterEach(() => vi.unstubAllGlobals());

const UUID_V7 = /^[0-9a-f]{8}-[0-9a-f]{4}-7[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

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
        {
          id: expect.stringMatching(UUID_V7),
          title: "Ring the dentist",
          first_step: "Look up the number",
          status: "open",
        },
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

  it("offers the choice on the phone Inbox header without a second capture button", async () => {
    matchViewport(false);
    rememberToken("test-token");
    const user = userEvent.setup();
    renderApp(["/inbox"]);

    expect(await screen.findByRole("button", { name: "New capture" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Capture" })).not.toBeInTheDocument();
    await user.click(await screen.findByRole("button", { name: "Capture options" }));
    await user.click(screen.getByRole("menuitem", { name: "Capture" }));

    expect(await screen.findByRole("dialog")).toHaveTextContent("Write it down now");
    await user.keyboard("{Escape}");

    await user.click(await screen.findByRole("button", { name: "Capture options" }));
    await user.click(screen.getByRole("menuitem", { name: "New task" }));
    expect(within(await screen.findByRole("dialog")).getByLabelText("Title")).toBeInTheDocument();
  });

  it("reuses its id when a refused create is sent again", async () => {
    matchViewport(true);
    rememberToken("test-token");
    const sent: unknown[] = [];
    let failing = true;
    server.use(
      http.post("*/v1/tasks", async ({ request }) => {
        sent.push(await request.json());
        if (failing) {
          return HttpResponse.json(
            { title: "Server error", status: 500, detail: "The database is busy." },
            { status: 500 },
          );
        }
        return HttpResponse.json(taskFixture({ id: "t9" }), { status: 201 });
      }),
    );
    const user = userEvent.setup();
    renderApp(["/tasks"]);

    await user.click(await screen.findByRole("button", { name: "Capture options" }));
    await user.click(screen.getByRole("menuitem", { name: "New task" }));
    const dialog = await screen.findByRole("dialog");
    await user.type(within(dialog).getByLabelText("Title"), "Ring the dentist");
    await user.type(within(dialog).getByLabelText("First step"), "Look up the number");
    await user.click(within(dialog).getByRole("button", { name: "Create task" }));
    expect(await screen.findByText("The database is busy.")).toBeInTheDocument();

    failing = false;
    await user.click(within(dialog).getByRole("button", { name: "Create task" }));
    await waitFor(() => expect(sent).toHaveLength(2));
    // The id is sent on both attempts, so the API can return the first task instead of
    // creating a second one when the first reply was lost.
    expect((sent[0] as { id: string }).id).toMatch(UUID_V7);
    expect((sent[1] as { id: string }).id).toBe((sent[0] as { id: string }).id);
    expect(sent[0]).toMatchObject({ title: "Ring the dentist", status: "open" });
  });

  it("does not let a late success close a reopened composer", async () => {
    matchViewport(true);
    rememberToken("test-token");
    let release: (() => void) | undefined;
    const held = new Promise<void>((resolve) => {
      release = resolve;
    });
    server.use(
      http.post("*/v1/tasks", async () => {
        await held;
        return HttpResponse.json(taskFixture({ id: "t9" }), { status: 201 });
      }),
    );
    const user = userEvent.setup();
    renderApp(["/tasks"]);

    await user.click(await screen.findByRole("button", { name: "Capture options" }));
    await user.click(screen.getByRole("menuitem", { name: "New task" }));
    const first = await screen.findByRole("dialog");
    await user.type(within(first).getByLabelText("Title"), "Ring the dentist");
    await user.type(within(first).getByLabelText("First step"), "Look up the number");
    await user.click(within(first).getByRole("button", { name: "Create task" }));
    await user.click(within(first).getByRole("button", { name: "Cancel" }));

    await user.click(await screen.findByRole("button", { name: "Capture options" }));
    await user.click(screen.getByRole("menuitem", { name: "New task" }));
    const reopened = await screen.findByRole("dialog");
    release?.();

    expect(await screen.findByText("Task created, in the backlog.")).toBeInTheDocument();
    expect(reopened).toBeInTheDocument();
    expect(within(reopened).getByLabelText("Title")).toHaveValue("Ring the dentist");
  });

  it("does not stack capture on top of an open dialog or menu", async () => {
    matchViewport(true);
    rememberToken("test-token");
    const user = userEvent.setup();
    renderApp(["/tasks"]);

    await user.click(await screen.findByRole("button", { name: "Capture options" }));
    await user.keyboard("c");
    expect(screen.queryByText("Write it down now")).not.toBeInTheDocument();
    await user.keyboard("{Escape}");

    await user.click(await screen.findByRole("button", { name: "Capture" }));
    expect(await screen.findByRole("dialog")).toHaveTextContent("Write it down now");
    await user.keyboard("c");
    expect(screen.getAllByRole("dialog")).toHaveLength(1);
    await user.keyboard("{Escape}");

    await user.click(await screen.findByRole("button", { name: "Capture options" }));
    await user.click(screen.getByRole("menuitem", { name: "New task" }));
    expect(await screen.findByRole("dialog")).toHaveTextContent("A task needs a first step");
    await user.keyboard("c");
    expect(screen.getAllByRole("dialog")).toHaveLength(1);
    expect(screen.getByRole("dialog")).toHaveTextContent("A task needs a first step");
  });

  it("returns focus to the caret when a menu-opened dialog closes", async () => {
    matchViewport(true);
    rememberToken("test-token");
    const user = userEvent.setup();
    renderApp(["/tasks"]);

    const caret = await screen.findByRole("button", { name: "Capture options" });
    await user.click(caret);
    await user.click(screen.getByRole("menuitem", { name: "New task" }));
    await user.click(
      within(await screen.findByRole("dialog")).getByRole("button", { name: "Cancel" }),
    );
    await waitFor(() => expect(caret).toHaveFocus());

    await user.click(caret);
    await user.click(screen.getByRole("menuitem", { name: "Capture" }));
    await user.keyboard("{Escape}");
    await waitFor(() => expect(caret).toHaveFocus());
  });
});
