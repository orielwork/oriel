import { act, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { HttpResponse, http } from "msw";
import { afterEach, describe, expect, it, vi } from "vitest";
import { Toaster } from "@/components/ui/sonner";
import { offerAgain, onReopen } from "@/features/recovery/refused-work";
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

    await user.click(await screen.findByRole("button", { name: "Create options" }));
    expect(screen.getByRole("menuitem", { name: /Capture/ })).toBeInTheDocument();
    expect(screen.getByRole("menuitem", { name: /New task/ })).toBeInTheDocument();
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

    await user.click(await screen.findByRole("button", { name: "Create options" }));
    await user.click(screen.getByRole("menuitem", { name: /New task/ }));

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

  it("sends a deadline from the token, read off the workspace's own day", async () => {
    matchViewport(true);
    rememberToken("test-token");
    const sent: unknown[] = [];
    server.use(creating(sent));
    const user = userEvent.setup();
    renderApp(["/tasks"]);

    await user.click(await screen.findByRole("button", { name: "New task" }));
    const dialog = await screen.findByRole("dialog");
    await user.type(within(dialog).getByLabelText("Title"), "Ring the dentist");
    await user.type(within(dialog).getByLabelText("First step"), "Look up the number");

    await user.click(within(dialog).getByRole("button", { name: "Set deadline" }));
    // The workspace owns what today is, so the quick options count from its day and not from
    // whatever the browser's clock says.
    await user.click(await screen.findByRole("button", { name: "Tomorrow" }));

    await waitFor(() =>
      expect(within(dialog).getByRole("button", { name: "Clear deadline" })).toBeInTheDocument(),
    );
    await user.click(within(dialog).getByRole("button", { name: "Create task" }));

    await waitFor(() => expect(sent).toHaveLength(1));
    expect(sent[0]).toMatchObject({ deadline: "2026-12-20" });
  });

  it("parks what is written as a draft, from the button and from the button only", async () => {
    matchViewport(true);
    rememberToken("test-token");
    const sent: unknown[] = [];
    server.use(creating(sent));
    const user = userEvent.setup();
    renderApp(["/tasks"]);

    await user.click(await screen.findByRole("button", { name: "New task" }));
    let dialog = await screen.findByRole("dialog");
    // Nothing is named yet, so there is nothing that could be parked and no button offering to.
    expect(within(dialog).queryByRole("button", { name: "Save as draft" })).not.toBeInTheDocument();

    await user.type(within(dialog).getByLabelText("Title"), "Ring the dentist");
    await user.click(within(dialog).getByRole("button", { name: "Save as draft" }));

    await waitFor(() => expect(sent).toHaveLength(1));
    // A draft needs no first step and sits out of every working view, which is what makes it
    // safe to write for someone who has not finished deciding.
    expect(sent[0]).toMatchObject({ title: "Ring the dentist", status: "draft" });
    expect(sent[0]).not.toHaveProperty("first_step");
    expect(await screen.findByText("Saved as a draft.")).toBeInTheDocument();
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());

    await user.click(await screen.findByRole("button", { name: "New task" }));
    dialog = await screen.findByRole("dialog");
    // Parking emptied the form, so the draft it filed is not still sitting here to be filed again.
    expect(within(dialog).getByLabelText("Title")).toHaveValue("");

    await user.type(within(dialog).getByLabelText("Title"), "Book the plumber");
    await user.keyboard("{Escape}");

    // Closing is not parking. It leaves the form alone, which is what lets you shut the composer
    // to go and look something up.
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    expect(sent).toHaveLength(1);

    await user.click(await screen.findByRole("button", { name: "New task" }));
    expect(within(await screen.findByRole("dialog")).getByLabelText("Title")).toHaveValue(
      "Book the plumber",
    );
  });

  it("brings a refused draft back without touching what is in the composer since", async () => {
    matchViewport(true);
    rememberToken("test-token");
    const sent: { title: string }[] = [];
    server.use(
      http.post("*/v1/tasks", async ({ request }) => {
        sent.push((await request.json()) as { title: string });
        return sent.length === 1
          ? HttpResponse.json({ title: "Server error", status: 500 }, { status: 500 })
          : HttpResponse.json(taskFixture({ id: "t9" }), { status: 201 });
      }),
    );
    const user = userEvent.setup();
    renderApp(["/tasks"]);

    await user.click(await screen.findByRole("button", { name: "New task" }));
    let dialog = await screen.findByRole("dialog");
    await user.type(within(dialog).getByLabelText("Title"), "Ring the dentist");
    await user.type(within(dialog).getByLabelText("First step"), "Look up the number");
    await user.click(within(dialog).getByRole("button", { name: "Save as draft" }));
    await screen.findByRole("button", { name: "Open again" });

    await user.click(await screen.findByRole("button", { name: "New task" }));
    dialog = await screen.findByRole("dialog");
    await user.type(within(dialog).getByLabelText("Title"), "Something else");
    await user.keyboard("{Escape}");
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());

    await user.click(screen.getByRole("button", { name: "Open again" }));
    dialog = await screen.findByRole("dialog");
    expect(within(dialog).getByLabelText("Title")).toHaveValue("Ring the dentist");
    expect(within(dialog).getByLabelText("First step")).toHaveValue("Look up the number");
    await user.click(within(dialog).getByRole("button", { name: "Save as draft" }));
    await waitFor(() => expect(sent).toHaveLength(2));
    expect(sent[1]).toMatchObject({ title: "Ring the dentist", status: "draft" });
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());

    await user.click(await screen.findByRole("button", { name: "New task" }));
    dialog = await screen.findByRole("dialog");
    expect(within(dialog).getByLabelText("Title")).toHaveValue("Something else");
  });

  it("offers a recovered draft again, with its edits, when it is closed unsaved", async () => {
    matchViewport(true);
    rememberToken("test-token");
    let asked = 0;
    server.use(
      http.post("*/v1/tasks", () => {
        asked += 1;
        return asked === 1
          ? HttpResponse.json({ title: "Server error", status: 500 }, { status: 500 })
          : HttpResponse.json(taskFixture({ id: "t9" }), { status: 201 });
      }),
    );
    const user = userEvent.setup();
    renderApp(["/tasks"]);

    await user.click(await screen.findByRole("button", { name: "New task" }));
    let dialog = await screen.findByRole("dialog");
    await user.type(within(dialog).getByLabelText("Title"), "Ring the dentist");
    await user.click(within(dialog).getByRole("button", { name: "Save as draft" }));

    await user.click(await screen.findByRole("button", { name: "Open again" }));
    dialog = await screen.findByRole("dialog");
    await user.type(within(dialog).getByLabelText("First step"), "Look up the number");
    await user.keyboard("{Escape}");

    expect(await screen.findByText("That task is still not saved.")).toBeInTheDocument();
    await waitFor(() =>
      expect(screen.getAllByRole("button", { name: "Open again" })).toHaveLength(1),
    );
    await user.click(screen.getByRole("button", { name: "Open again" }));
    dialog = await screen.findByRole("dialog");
    expect(within(dialog).getByLabelText("Title")).toHaveValue("Ring the dentist");
    expect(within(dialog).getByLabelText("First step")).toHaveValue("Look up the number");

    await user.click(within(dialog).getByRole("button", { name: "Create task" }));
    await screen.findByText("Task created, in the backlog.");
    await waitFor(() =>
      expect(screen.queryByRole("button", { name: "Open again" })).not.toBeInTheDocument(),
    );
  });

  it("keeps the offer when there is no signed-in screen to open it on", async () => {
    const user = userEvent.setup();
    render(<Toaster />);
    act(() => offerAgain("Not saved.", { kind: "task", task: { title: "Ring the dentist" } }));

    await user.click(await screen.findByRole("button", { name: "Open again" }));
    expect(await screen.findByText("Sign in first, then open it again.")).toBeInTheDocument();

    const opened = vi.fn();
    const stop = onReopen(opened);
    await user.click(screen.getByRole("button", { name: "Open again" }));
    stop();
    expect(opened).toHaveBeenCalledWith({ kind: "task", task: { title: "Ring the dentist" } });
  });

  it("does not park a task it has just created", async () => {
    matchViewport(true);
    rememberToken("test-token");
    const sent: unknown[] = [];
    server.use(creating(sent));
    const user = userEvent.setup();
    renderApp(["/tasks"]);

    await user.click(await screen.findByRole("button", { name: "New task" }));
    const dialog = await screen.findByRole("dialog");
    await user.type(within(dialog).getByLabelText("Title"), "Ring the dentist");
    await user.type(within(dialog).getByLabelText("First step"), "Look up the number");
    await user.click(within(dialog).getByRole("button", { name: "Create task" }));

    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    // The composer closes itself on success, and the form it closes on is already empty: a
    // second write here would file a draft copy of every task ever created.
    expect(sent).toHaveLength(1);
    expect(sent[0]).toMatchObject({ status: "open" });
  });

  it("picks a deadline off the calendar without submitting the composer", async () => {
    matchViewport(true);
    rememberToken("test-token");
    const sent: unknown[] = [];
    server.use(creating(sent));
    const user = userEvent.setup();
    renderApp(["/tasks"]);

    await user.click(await screen.findByRole("button", { name: "New task" }));
    const dialog = await screen.findByRole("dialog");
    await user.type(within(dialog).getByLabelText("Title"), "Ring the dentist");
    await user.type(within(dialog).getByLabelText("First step"), "Look up the number");

    await user.click(within(dialog).getByRole("button", { name: "Set deadline" }));
    // The grid opens on the workspace's own day, so December 2026 is the month on screen.
    await user.click(await screen.findByRole("button", { name: /December 31st, 2026/ }));

    // Every button the grid renders is a `type="button"`, so choosing a day settles the token and
    // nothing else: the composer has already been broken once by a popover submitting it.
    expect(sent).toEqual([]);
    await waitFor(() =>
      expect(within(dialog).getByRole("button", { name: "Deadline" })).toBeInTheDocument(),
    );

    await user.click(within(dialog).getByRole("button", { name: "Create task" }));
    await waitFor(() => expect(sent).toHaveLength(1));
    expect(sent[0]).toMatchObject({ deadline: "2026-12-31" });
  });

  it("clears a deadline it has already taken", async () => {
    matchViewport(true);
    rememberToken("test-token");
    const sent: unknown[] = [];
    server.use(creating(sent));
    const user = userEvent.setup();
    renderApp(["/tasks"]);

    await user.click(await screen.findByRole("button", { name: "New task" }));
    const dialog = await screen.findByRole("dialog");
    await user.type(within(dialog).getByLabelText("Title"), "Ring the dentist");
    await user.type(within(dialog).getByLabelText("First step"), "Look up the number");

    await user.click(within(dialog).getByRole("button", { name: "Set deadline" }));
    await user.click(await screen.findByRole("button", { name: "Today" }));
    await user.click(await within(dialog).findByRole("button", { name: "Clear deadline" }));

    await user.click(within(dialog).getByRole("button", { name: "Create task" }));
    await waitFor(() => expect(sent).toHaveLength(1));
    // An absent deadline is an absent key, not a null: the route reads the two differently.
    expect(sent[0]).not.toHaveProperty("deadline");
  });

  it("keeps the composer open and empty behind create more", async () => {
    matchViewport(true);
    rememberToken("test-token");
    const sent: unknown[] = [];
    server.use(creating(sent));
    const user = userEvent.setup();
    renderApp(["/tasks"]);

    await user.click(await screen.findByRole("button", { name: "New task" }));
    const dialog = await screen.findByRole("dialog");
    await user.click(within(dialog).getByLabelText("Create more"));
    await user.type(within(dialog).getByLabelText("Title"), "Ring the dentist");
    await user.type(within(dialog).getByLabelText("First step"), "Look up the number");
    await user.click(within(dialog).getByRole("button", { name: "Create task" }));

    await waitFor(() => expect(sent).toHaveLength(1));
    expect(dialog).toBeInTheDocument();
    await waitFor(() => expect(within(dialog).getByLabelText("Title")).toHaveValue(""));
    expect(within(dialog).getByLabelText("First step")).toHaveValue("");

    await user.type(within(dialog).getByLabelText("Title"), "Book the plumber");
    await user.type(within(dialog).getByLabelText("First step"), "Find the number");
    await user.click(within(dialog).getByRole("button", { name: "Create task" }));

    await waitFor(() => expect(sent).toHaveLength(2));
    // A second task is a second record, so the id that makes a retry idempotent is minted again
    // once the first create has landed.
    const made = sent as { id: string; title: string }[];
    expect(made[1]?.title).toBe("Book the plumber");
    expect(made[1]?.id).not.toBe(made[0]?.id);
  });

  it("will not create a task without the step it cannot open without", async () => {
    matchViewport(true);
    rememberToken("test-token");
    const sent: unknown[] = [];
    server.use(creating(sent));
    const user = userEvent.setup();
    renderApp(["/tasks"]);

    await user.click(await screen.findByRole("button", { name: "Create options" }));
    await user.click(screen.getByRole("menuitem", { name: /New task/ }));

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
    await user.click(await screen.findByRole("button", { name: "Create options" }));

    expect(screen.getByRole("menuitem", { name: /Capture/ })).toBeInTheDocument();
    await user.click(screen.getByRole("menuitem", { name: /New task/ }));

    expect(within(await screen.findByRole("dialog")).getByLabelText("Title")).toBeInTheDocument();
  });

  it("offers the choice on the phone Inbox header without a second capture button", async () => {
    matchViewport(false);
    rememberToken("test-token");
    const user = userEvent.setup();
    renderApp(["/inbox"]);

    expect(await screen.findByRole("button", { name: "New capture" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Capture" })).not.toBeInTheDocument();
    await user.click(await screen.findByRole("button", { name: "Create options" }));
    await user.click(screen.getByRole("menuitem", { name: /Capture/ }));

    expect(await screen.findByRole("dialog")).toHaveTextContent("Write it down now");
    await user.keyboard("{Escape}");

    await user.click(await screen.findByRole("button", { name: "Create options" }));
    await user.click(screen.getByRole("menuitem", { name: /New task/ }));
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

    await user.click(await screen.findByRole("button", { name: "Create options" }));
    await user.click(screen.getByRole("menuitem", { name: /New task/ }));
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

    await user.click(await screen.findByRole("button", { name: "Create options" }));
    await user.click(screen.getByRole("menuitem", { name: /New task/ }));
    const first = await screen.findByRole("dialog");
    await user.type(within(first).getByLabelText("Title"), "Ring the dentist");
    await user.type(within(first).getByLabelText("First step"), "Look up the number");
    await user.click(within(first).getByRole("button", { name: "Create task" }));
    await user.click(within(first).getByRole("button", { name: "Close" }));

    await user.click(await screen.findByRole("button", { name: "Create options" }));
    await user.click(screen.getByRole("menuitem", { name: /New task/ }));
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

    await user.click(await screen.findByRole("button", { name: "Create options" }));
    await user.keyboard("c");
    expect(screen.queryByText("Write it down now")).not.toBeInTheDocument();
    await user.keyboard("{Escape}");

    await user.click(await screen.findByRole("button", { name: "Capture" }));
    expect(await screen.findByRole("dialog")).toHaveTextContent("Write it down now");
    await user.keyboard("c");
    expect(screen.getAllByRole("dialog")).toHaveLength(1);
    await user.keyboard("{Escape}");

    await user.click(await screen.findByRole("button", { name: "Create options" }));
    await user.click(screen.getByRole("menuitem", { name: /New task/ }));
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

    const caret = await screen.findByRole("button", { name: "Create options" });
    await user.click(caret);
    await user.click(screen.getByRole("menuitem", { name: /New task/ }));
    await user.click(
      within(await screen.findByRole("dialog")).getByRole("button", { name: "Close" }),
    );
    await waitFor(() => expect(caret).toHaveFocus());

    await user.click(caret);
    await user.click(screen.getByRole("menuitem", { name: /Capture/ }));
    await user.keyboard("{Escape}");
    await waitFor(() => expect(caret).toHaveFocus());
  });
});
