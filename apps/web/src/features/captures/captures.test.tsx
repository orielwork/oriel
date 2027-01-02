import { useQueryClient } from "@tanstack/react-query";
import { act, render, renderHook, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { delay, HttpResponse, http } from "msw";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ThemeProvider } from "@/components/theme-provider";
import { AuthProvider } from "@/features/auth/auth-provider";
import { offerAgain, onReopen } from "@/features/recovery/refused-work";
import { RefusedWorkHost } from "@/features/recovery/refused-work-host";
import { unsavedDescription, useTaskEdits } from "@/features/tasks/use-edit-task";
import { rememberToken } from "@/lib/token";
import { matchViewport, Providers, renderApp } from "@/test/render";
import { captureFixture, captureList, server, taskFixture, taskList } from "@/test/server";
import { useProcessCapture } from "./use-capture-actions";
import { type CapturePages, capturesKey } from "./use-captures";

afterEach(() => vi.unstubAllGlobals());

const HOUR = 3_600_000;

function listOf(captures: Parameters<typeof captureList>[0], next: string | null = null) {
  return http.get("*/v1/captures", ({ request }) => {
    const view = new URL(request.url).searchParams.get("view") ?? "inbox";
    return HttpResponse.json(view === "inbox" ? captureList(captures, next) : captureList([]));
  });
}

async function inboxList() {
  return await screen.findByRole("list", { name: "Inbox" });
}

// Both sweep dialogs are reached from the row's own actions, so a test opens one the way a
// pointer does rather than through a menu the design no longer puts them behind.
async function sweep(user: ReturnType<typeof userEvent.setup>, action: string) {
  await user.click(within(await inboxList()).getByRole("button", { name: action }));
  return await screen.findByRole("dialog");
}

describe("inbox list", () => {
  it("lists the inbox oldest first and counts it on the sidebar row", async () => {
    matchViewport(true);
    rememberToken("test-token");
    server.use(
      listOf([
        { id: "a", text: "Older capture", created_at: Date.now() - 3 * HOUR },
        { id: "b", text: "Newer capture", created_at: Date.now() - HOUR },
      ]),
    );
    renderApp(["/inbox"]);

    const rows = within(await inboxList()).getAllByRole("listitem");
    expect(rows).toHaveLength(2);
    expect(rows[0]).toHaveTextContent("Older capture");
    expect(rows[1]).toHaveTextContent("Newer capture");

    const nav = screen.getByRole("navigation", { name: "Screens" });
    expect(within(nav).getByRole("link", { name: "Inbox, 2 unprocessed" })).toBeInTheDocument();
  });

  it("waits as rows of the list's own shape, then fades the real ones in", async () => {
    matchViewport(true);
    rememberToken("test-token");
    let release: (() => void) | undefined;
    const held = new Promise<void>((resolve) => {
      release = resolve;
    });
    server.use(
      http.get("*/v1/captures", async ({ request }) => {
        const view = new URL(request.url).searchParams.get("view") ?? "inbox";
        if (view === "inbox") {
          await held;
        }
        return HttpResponse.json(
          view === "inbox" ? captureList([{ id: "a", text: "Buy milk" }]) : captureList([]),
        );
      }),
    );
    renderApp(["/inbox"]);

    const waiting = await screen.findByText("Loading inbox");
    // The placeholder stands on the row's own geometry, so the list resolves where it stood
    // rather than arriving somewhere else.
    const rows = within(waiting.parentElement as HTMLElement).getAllByRole("listitem", {
      hidden: true,
    });
    expect(rows.length).toBeGreaterThan(1);
    expect(rows[0]).toHaveClass("h-10");

    release?.();

    expect(await screen.findByText("Buy milk")).toBeInTheDocument();
    expect(screen.queryByText("Loading inbox")).not.toBeInTheDocument();
  });

  it("says the inbox is clear when nothing is waiting", async () => {
    matchViewport(true);
    rememberToken("test-token");
    renderApp(["/inbox"]);

    expect(await screen.findByText("Nothing to process")).toBeInTheDocument();
  });

  it("retries the list after a failed load", async () => {
    matchViewport(true);
    const user = userEvent.setup();
    rememberToken("test-token");
    let failing = true;
    server.use(
      http.get("*/v1/captures", () => {
        if (failing) {
          return HttpResponse.json(
            { title: "Server error", status: 500, detail: "The database is busy." },
            { status: 500 },
          );
        }
        return HttpResponse.json(captureList([{ id: "a", text: "Buy milk" }]));
      }),
    );
    renderApp(["/inbox"]);

    expect(await screen.findByText("The database is busy.")).toBeInTheDocument();
    failing = false;
    await user.click(screen.getByRole("button", { name: "Try again" }));

    expect(await screen.findByText("Buy milk")).toBeInTheDocument();
  });

  it("shows the count up to nine and overflows past it", async () => {
    matchViewport(true);
    rememberToken("test-token");
    server.use(
      listOf(
        Array.from({ length: 9 }, (_, index) => ({ id: `c${index}`, text: `Waiting ${index}` })),
      ),
    );
    renderApp(["/inbox"]);

    const nav = screen.getByRole("navigation", { name: "Screens" });
    expect(await within(nav).findByRole("link", { name: "Inbox, 9 unprocessed" })).toBeVisible();
  });

  it("stops counting past the ceiling rather than reporting arrears", async () => {
    matchViewport(true);
    rememberToken("test-token");
    server.use(
      listOf(
        Array.from({ length: 23 }, (_, index) => ({ id: `c${index}`, text: `Waiting ${index}` })),
      ),
    );
    renderApp(["/inbox"]);

    // The badge is a cue that something is waiting, not a measure of how far behind you are, so
    // the exact figure stops at the ceiling.
    const nav = screen.getByRole("navigation", { name: "Screens" });
    expect(await within(nav).findByRole("link", { name: "Inbox, 9+ unprocessed" })).toBeVisible();
    expect(
      within(nav).queryByRole("link", { name: "Inbox, 23 unprocessed" }),
    ).not.toBeInTheDocument();
  });

  it("loads the next page from the cursor without moving the count", async () => {
    matchViewport(true);
    const user = userEvent.setup();
    rememberToken("test-token");
    server.use(
      http.get("*/v1/captures", ({ request }) => {
        const cursor = new URL(request.url).searchParams.get("cursor");
        return HttpResponse.json(
          cursor === null
            ? captureList([{ id: "a", text: "First page" }], "cursor-1")
            : captureList([{ id: "b", text: "Second page" }]),
        );
      }),
    );
    renderApp(["/inbox"]);

    const nav = screen.getByRole("navigation", { name: "Screens" });
    expect(await within(nav).findByRole("link", { name: "Inbox, 1 unprocessed" })).toBeVisible();

    await user.click(await screen.findByRole("button", { name: "Load more" }));

    expect(await screen.findByText("Second page")).toBeInTheDocument();
    // One capture per page keeps the ceiling out of this test, so summing loaded pages would
    // move the badge from 1 to 2 and fail here. This replaces the earlier contract, where
    // loading the last page turned "1+" into "2".
    expect(within(nav).getByRole("link", { name: "Inbox, 1 unprocessed" })).toBeInTheDocument();
    expect(
      within(nav).queryByRole("link", { name: "Inbox, 2 unprocessed" }),
    ).not.toBeInTheDocument();
  });
});

describe("processing", () => {
  it("processes a capture into a task with its first step", async () => {
    matchViewport(true);
    const user = userEvent.setup();
    rememberToken("test-token");
    const bodies: unknown[] = [];
    let captures = [captureFixture({ id: "a", text: "Buy milk" })];
    server.use(
      http.get("*/v1/captures", () => HttpResponse.json({ captures, next_cursor: null })),
      http.post("*/v1/captures/:id/process", async ({ request, params }) => {
        bodies.push(await request.json());
        captures = [];
        return HttpResponse.json({
          capture: captureFixture({ id: String(params.id), processed_at: 1 }),
          tasks: [],
        });
      }),
    );
    renderApp(["/inbox"]);

    const dialog = await sweep(user, "Create task");
    await user.type(within(dialog).getByLabelText("Task"), "Get milk on the way home");
    await user.type(within(dialog).getByLabelText("First step"), "Walk to the corner shop");
    await user.click(within(dialog).getByRole("button", { name: "Create task" }));

    await waitFor(() =>
      expect(bodies).toEqual([
        {
          tasks: [
            {
              title: "Get milk on the way home",
              description: "Buy milk",
              first_step: "Walk to the corner shop",
            },
          ],
        },
      ]),
    );
    await waitFor(() => expect(screen.queryByText("Buy milk")).not.toBeInTheDocument());
    expect(await screen.findByText("Task created, in the backlog.")).toBeInTheDocument();
  });

  it("asks for the title and keeps the whole capture as the description", async () => {
    matchViewport(true);
    const user = userEvent.setup();
    rememberToken("test-token");
    const bodies: unknown[] = [];
    server.use(
      listOf([{ id: "a", text: "Fix the tap\n\nIt drips overnight, worse when cold" }]),
      http.post("*/v1/captures/:id/process", async ({ request, params }) => {
        bodies.push(await request.json());
        return HttpResponse.json({
          capture: captureFixture({ id: String(params.id), processed_at: 1 }),
          tasks: [],
        });
      }),
    );
    renderApp(["/inbox"]);

    const dialog = await sweep(user, "Create task");

    // Naming the work is the thinking processing is for, so an untitled capture leaves the field
    // empty rather than offering a sentence fragment that already looks finished.
    expect(within(dialog).getByLabelText("Task")).toHaveValue("");
    // The description is an editor, not a field, so the text it was seeded with is its content,
    // and the whole capture goes in rather than whatever is left after a line is taken off it.
    expect(within(dialog).getByLabelText("Description")).toHaveTextContent("Fix the tap");
    expect(within(dialog).getByLabelText("Description")).toHaveTextContent(
      "It drips overnight, worse when cold",
    );

    await user.type(within(dialog).getByLabelText("Task"), "Fix the tap");
    await user.type(within(dialog).getByLabelText("First step"), "Find the stopcock");
    await user.click(within(dialog).getByRole("button", { name: "Create task" }));

    await waitFor(() =>
      expect(bodies).toEqual([
        {
          tasks: [
            {
              title: "Fix the tap",
              description: "Fix the tap\n\nIt drips overnight, worse when cold",
              first_step: "Find the stopcock",
            },
          ],
        },
      ]),
    );
  });

  it("sends a single held task when nothing else is entered", async () => {
    matchViewport(true);
    const user = userEvent.setup();
    rememberToken("test-token");
    const bodies: unknown[] = [];
    server.use(
      listOf([{ id: "a", text: "Sort the kitchen" }]),
      http.post("*/v1/captures/:id/process", async ({ request, params }) => {
        bodies.push(await request.json());
        return HttpResponse.json({
          capture: captureFixture({ id: String(params.id), processed_at: 1 }),
          tasks: [],
        });
      }),
    );
    renderApp(["/inbox"]);

    const dialog = await sweep(user, "Create task");
    await user.click(within(dialog).getByLabelText("Create more"));
    await user.type(within(dialog).getByLabelText("Task"), "Sort the kitchen");
    await user.type(within(dialog).getByLabelText("First step"), "Clear the counter");
    await user.click(within(dialog).getByRole("button", { name: "Save and add another" }));

    await user.click(within(dialog).getByLabelText("Create more"));
    await user.click(within(dialog).getByRole("button", { name: "Create task" }));

    await waitFor(() =>
      expect(bodies).toEqual([
        {
          tasks: [
            {
              title: "Sort the kitchen",
              description: "Sort the kitchen",
              first_step: "Clear the counter",
            },
          ],
        },
      ]),
    );
  });

  it("will not drop a half-written task when the held ones are sent", async () => {
    matchViewport(true);
    const user = userEvent.setup();
    rememberToken("test-token");
    const bodies: unknown[] = [];
    server.use(
      listOf([{ id: "a", text: "Sort the kitchen" }]),
      http.post("*/v1/captures/:id/process", async ({ request }) => {
        bodies.push(await request.json());
        return HttpResponse.json({ capture: captureFixture({ id: "a" }), tasks: [] });
      }),
    );
    renderApp(["/inbox"]);

    const dialog = await sweep(user, "Create task");
    await user.click(within(dialog).getByLabelText("Create more"));
    await user.type(within(dialog).getByLabelText("Task"), "Sort the kitchen");
    await user.type(within(dialog).getByLabelText("First step"), "Clear the counter");
    await user.click(within(dialog).getByRole("button", { name: "Save and add another" }));

    // Dismissing a capture is a row action. The form that makes a task does not also unmake one.
    expect(within(dialog).queryByRole("button", { name: "Not relevant" })).not.toBeInTheDocument();

    // A step typed without a title is a task being written, not an empty form to submit past.
    await user.type(within(dialog).getByLabelText("First step"), "Empty the freezer");
    await user.click(within(dialog).getByLabelText("Create more"));
    expect(within(dialog).getByRole("button", { name: "Create task" })).toBeDisabled();
    expect(bodies).toEqual([]);
  });

  it("adds a capture to a task chosen from the picker, which holds every page, newest first and filterable", async () => {
    matchViewport(true);
    const user = userEvent.setup();
    rememberToken("test-token");
    const bodies: unknown[] = [];
    server.use(
      listOf([{ id: "a", text: "Also mention the broken tap" }]),
      http.get("*/v1/tasks", ({ request }) => {
        const query = new URL(request.url).searchParams;
        if (query.get("view") !== "open") {
          return HttpResponse.json(taskList([]));
        }
        return HttpResponse.json(
          query.get("cursor") === "more"
            ? taskList([{ id: "t-old", title: "Reply to the landlord", created_at: 1 }])
            : {
                ...taskList([{ id: "t-new", title: "Book the dentist", created_at: 2 }]),
                next_cursor: "more",
              },
        );
      }),
      http.post("*/v1/captures/:id/process", async ({ request, params }) => {
        bodies.push(await request.json());
        return HttpResponse.json({
          capture: captureFixture({ id: String(params.id), processed_at: 1 }),
          tasks: [],
          replaced: { task_id: "t-old", previous_description: null },
        });
      }),
    );
    renderApp(["/inbox"]);

    const dialog = await sweep(user, "Add to task");
    await user.click(within(dialog).getByRole("button", { name: "Add to a task" }));

    const listed = within(await screen.findByRole("list", { name: "Tasks" })).getAllByRole(
      "listitem",
    );
    expect(listed).toHaveLength(2);
    expect(listed[0]).toHaveTextContent("Book the dentist");
    expect(listed[1]).toHaveTextContent("Reply to the landlord");

    await user.type(screen.getByLabelText("Filter tasks"), "landlord");
    const narrowed = within(screen.getByRole("list", { name: "Tasks" })).getAllByRole("listitem");
    expect(narrowed).toHaveLength(1);

    await user.click(screen.getByRole("button", { name: "Reply to the landlord" }));

    // The capture's full text is offered for the user to keep or trim before it is added.
    expect(within(dialog).getByLabelText("Description")).toHaveTextContent(
      "Also mention the broken tap",
    );
    expect(dialog).toHaveTextContent("This task has no description yet.");
    await user.click(within(dialog).getByRole("button", { name: "Add to task" }));

    await waitFor(() =>
      expect(bodies).toEqual([{ task_id: "t-old", description: "Also mention the broken tap" }]),
    );
    expect(await screen.findByText("Added to the task.")).toBeInTheDocument();
  });

  // The filter's Enter picks a task, and the composer submits on Ctrl or Cmd Enter: one keypress
  // reaching both wrote the capture's text over the task the pick was replacing.
  it("picks from the filter without submitting the task it replaces", async () => {
    matchViewport(true);
    const user = userEvent.setup();
    rememberToken("test-token");
    const bodies: unknown[] = [];
    server.use(
      listOf([{ id: "a", text: "Also mention the broken tap" }]),
      http.get("*/v1/tasks", ({ request }) => {
        const query = new URL(request.url).searchParams;
        if (query.get("view") !== "open") {
          return HttpResponse.json(taskList([]));
        }
        return HttpResponse.json(
          query.get("cursor") === "more"
            ? taskList([{ id: "t-old", title: "Reply to the landlord", created_at: 1 }])
            : {
                ...taskList([{ id: "t-new", title: "Book the dentist", created_at: 2 }]),
                next_cursor: "more",
              },
        );
      }),
      http.post("*/v1/captures/:id/process", async ({ request, params }) => {
        bodies.push(await request.json());
        return HttpResponse.json({
          capture: captureFixture({ id: String(params.id), processed_at: 1 }),
          tasks: [],
        });
      }),
    );
    renderApp(["/inbox"]);

    const dialog = await sweep(user, "Add to task");
    const picker = within(dialog).getByRole("button", { name: "Add to a task" });
    await user.click(picker);
    await user.click(await screen.findByRole("button", { name: "Book the dentist" }));
    await waitFor(() => expect(picker).toHaveTextContent("Book the dentist"));

    await user.click(picker);
    await user.type(await screen.findByLabelText("Filter tasks"), "landlord");
    await user.keyboard("{Control>}{Enter}{/Control}");

    await waitFor(() => expect(picker).toHaveTextContent("Reply to the landlord"));
    expect(bodies).toEqual([]);
  });

  it("says so when there is no open task to add to", async () => {
    matchViewport(true);
    const user = userEvent.setup();
    rememberToken("test-token");
    server.use(listOf([{ id: "a", text: "Also mention the broken tap" }]));
    renderApp(["/inbox"]);

    const dialog = await sweep(user, "Add to task");
    await user.click(within(dialog).getByRole("button", { name: "Add to a task" }));

    expect(await screen.findByText("There is no open task to add to.")).toBeInTheDocument();
  });

  it("collects several tasks behind create more and sends them in one request", async () => {
    matchViewport(true);
    const user = userEvent.setup();
    rememberToken("test-token");
    const bodies: unknown[] = [];
    server.use(
      listOf([{ id: "a", text: "Sort the kitchen" }]),
      http.post("*/v1/captures/:id/process", async ({ request, params }) => {
        bodies.push(await request.json());
        return HttpResponse.json({
          capture: captureFixture({ id: String(params.id), processed_at: 1 }),
          tasks: [],
        });
      }),
    );
    renderApp(["/inbox"]);

    const dialog = await sweep(user, "Create task");
    await user.click(within(dialog).getByLabelText("Create more"));
    await user.type(within(dialog).getByLabelText("Task"), "Sort the kitchen");
    await user.type(within(dialog).getByLabelText("First step"), "Clear the counter");
    await user.click(within(dialog).getByRole("button", { name: "Save and add another" }));

    // The first task is held, not sent, because a capture is only processed once.
    expect(bodies).toEqual([]);
    const held = within(screen.getByRole("list", { name: "Tasks to create" })).getAllByRole(
      "listitem",
    );
    expect(held).toHaveLength(1);
    expect(held[0]).toHaveTextContent("Sort the kitchen");

    await user.type(within(dialog).getByLabelText("Task"), "Defrost the freezer");
    await user.type(within(dialog).getByLabelText("First step"), "Empty it");
    await user.click(within(dialog).getByLabelText("Create more"));
    await user.click(within(dialog).getByRole("button", { name: "Create 2 tasks" }));

    await waitFor(() => expect(bodies).toHaveLength(1));
    // Only the first carries the capture's text: clearing the form for the next one empties the
    // editor with everything else.
    expect(bodies[0]).toEqual({
      tasks: [
        {
          title: "Sort the kitchen",
          description: "Sort the kitchen",
          first_step: "Clear the counter",
        },
        { title: "Defrost the freezer", first_step: "Empty it" },
      ],
    });
  });

  it("parks the tasks it is holding when the form closes unsent", async () => {
    matchViewport(true);
    const user = userEvent.setup();
    rememberToken("test-token");
    const bodies: unknown[] = [];
    const made: unknown[] = [];
    server.use(
      listOf([{ id: "a", text: "Sort the kitchen" }]),
      http.post("*/v1/tasks", async ({ request }) => {
        made.push(await request.json());
        return HttpResponse.json(taskFixture({ id: "t9" }), { status: 201 });
      }),
      http.post("*/v1/captures/:id/process", async ({ request }) => {
        bodies.push(await request.json());
        return HttpResponse.json({ capture: captureFixture({ id: "a" }), tasks: [] });
      }),
    );
    renderApp(["/inbox"]);

    const dialog = await sweep(user, "Create task");
    await user.click(within(dialog).getByLabelText("Create more"));
    await user.type(within(dialog).getByLabelText("Task"), "Sort the kitchen");
    await user.type(within(dialog).getByLabelText("First step"), "Clear the counter");
    await user.click(within(dialog).getByRole("button", { name: "Save and add another" }));

    await user.keyboard("{Escape}");

    // The held task is only ever in memory until the one process request goes, so closing before
    // it would drop it. It is written out as a draft instead.
    await waitFor(() => expect(made).toHaveLength(1));
    expect(made[0]).toMatchObject({
      title: "Sort the kitchen",
      first_step: "Clear the counter",
      status: "draft",
    });
    expect(await screen.findByText(/saved as a draft/i)).toBeInTheDocument();

    // Deciding what the capture was for is exactly what did not happen, so it is left alone.
    expect(bodies).toEqual([]);
    expect(within(await inboxList()).getByText("Sort the kitchen")).toBeInTheDocument();
  });

  it("parks nothing when closing on one task that was never set aside", async () => {
    matchViewport(true);
    const user = userEvent.setup();
    rememberToken("test-token");
    const made: unknown[] = [];
    server.use(
      listOf([{ id: "a", text: "Sort the kitchen" }]),
      http.post("*/v1/tasks", async ({ request }) => {
        made.push(await request.json());
        return HttpResponse.json(taskFixture({ id: "t9" }), { status: 201 });
      }),
    );
    renderApp(["/inbox"]);

    const dialog = await sweep(user, "Create task");
    await user.type(within(dialog).getByLabelText("Task"), "Sort the kitchen");
    await user.type(within(dialog).getByLabelText("First step"), "Clear the counter");
    await user.keyboard("{Escape}");

    // Nothing was banked behind "create more", so closing is closing: one task half-written is
    // the same as backing out of any other form.
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    expect(made).toEqual([]);
  });

  it("says a job already done was recorded, not put in the backlog", async () => {
    matchViewport(true);
    const user = userEvent.setup();
    rememberToken("test-token");
    const bodies: unknown[] = [];
    let captures = [captureFixture({ id: "a", text: "Reply to the landlord" })];
    server.use(
      http.get("*/v1/captures", () => HttpResponse.json({ captures, next_cursor: null })),
      http.post("*/v1/captures/:id/process", async ({ request, params }) => {
        bodies.push(await request.json());
        captures = [];
        return HttpResponse.json({
          capture: captureFixture({ id: String(params.id), processed_at: 1 }),
          tasks: [],
        });
      }),
    );
    renderApp(["/inbox"]);

    const dialog = await sweep(user, "Create task");
    await user.type(within(dialog).getByLabelText("Task"), "Reply to the landlord");
    await user.type(within(dialog).getByLabelText("First step"), "Send the reply");
    await user.click(within(dialog).getByLabelText("Already done"));

    // Finished work has no plan to make, so the tick takes the step away rather than leaving one
    // behind in a field it has just disabled.
    expect(within(dialog).getByLabelText("First step")).toHaveValue("");
    expect(within(dialog).getByLabelText("First step")).toBeDisabled();

    await user.click(within(dialog).getByRole("button", { name: "Record it" }));

    await waitFor(() =>
      expect(bodies).toEqual([
        {
          tasks: [
            {
              title: "Reply to the landlord",
              description: "Reply to the landlord",
              already_done: true,
            },
          ],
        },
      ]),
    );
    expect(await screen.findByText("Recorded as done.")).toBeInTheDocument();
  });

  it("records a job already done without asking for a step", async () => {
    matchViewport(true);
    const user = userEvent.setup();
    rememberToken("test-token");
    const bodies: unknown[] = [];
    let captures = [captureFixture({ id: "a", text: "Took the bins out" })];
    server.use(
      http.get("*/v1/captures", () => HttpResponse.json({ captures, next_cursor: null })),
      http.post("*/v1/captures/:id/process", async ({ request, params }) => {
        bodies.push(await request.json());
        captures = [];
        return HttpResponse.json({
          capture: captureFixture({ id: String(params.id), processed_at: 1 }),
          tasks: [],
        });
      }),
    );
    renderApp(["/inbox"]);

    const dialog = await sweep(user, "Create task");
    expect(within(dialog).getByRole("button", { name: "Create task" })).toBeDisabled();

    await user.type(within(dialog).getByLabelText("Task"), "Took the bins out");
    await user.click(within(dialog).getByLabelText("Already done"));

    const record = within(dialog).getByRole("button", { name: "Record it" });
    expect(record).toBeEnabled();
    await user.click(record);

    await waitFor(() =>
      expect(bodies).toEqual([
        {
          tasks: [
            { title: "Took the bins out", description: "Took the bins out", already_done: true },
          ],
        },
      ]),
    );
    expect(await screen.findByText("Recorded as done.")).toBeInTheDocument();
  });

  it("lets go of the row when the context menu closes", async () => {
    matchViewport(true);
    rememberToken("test-token");
    server.use(listOf([{ id: "a", text: "Buy milk" }]));
    const user = userEvent.setup();
    renderApp(["/inbox"]);

    const row = within(await inboxList()).getByRole("link", { name: /Buy milk/ });
    await user.pointer({ target: row, keys: "[MouseRight]" });
    await screen.findByRole("menu");
    await user.keyboard("{Escape}");

    // The menu hangs off an invisible point under the cursor. Handing focus back to it left the
    // row reading as held open, with its actions up and its age hidden, until something else was
    // clicked.
    await waitFor(() => expect(screen.queryByRole("menu")).not.toBeInTheDocument());
    expect(document.activeElement).toBe(document.body);
  });

  it("dismisses a capture from the row menu", async () => {
    matchViewport(true);
    const user = userEvent.setup();
    rememberToken("test-token");
    const bodies: unknown[] = [];
    let captures = [captureFixture({ id: "a", text: "A good article" })];
    server.use(
      http.get("*/v1/captures", ({ request }) => {
        const view = new URL(request.url).searchParams.get("view") ?? "inbox";
        return HttpResponse.json({ captures: view === "inbox" ? captures : [], next_cursor: null });
      }),
      http.post("*/v1/captures/:id/process", async ({ request, params }) => {
        bodies.push(await request.json());
        captures = [];
        return HttpResponse.json({
          capture: captureFixture({ id: String(params.id), processed_at: 1 }),
          tasks: [],
        });
      }),
    );
    renderApp(["/inbox"]);

    await user.pointer({
      target: within(await inboxList()).getByRole("link", { name: /A good article/ }),
      keys: "[MouseRight]",
    });
    await user.click(await screen.findByRole("menuitem", { name: "Not relevant" }));

    await waitFor(() => expect(bodies).toEqual([{ tasks: [] }]));
    expect(await screen.findByText("Marked not relevant.")).toBeInTheDocument();
  });

  it("puts the capture back when the server rejects the processing", async () => {
    matchViewport(true);
    const user = userEvent.setup();
    rememberToken("test-token");
    server.use(
      listOf([{ id: "a", text: "Buy milk" }]),
      http.post("*/v1/captures/:id/process", () =>
        HttpResponse.json(
          { title: "Unprocessable", status: 422, detail: "The title is blank." },
          { status: 422 },
        ),
      ),
    );
    renderApp(["/inbox"]);

    const dialog = await sweep(user, "Create task");
    await user.type(within(dialog).getByLabelText("Task"), "Buy milk");
    await user.type(within(dialog).getByLabelText("First step"), "Walk to the shop");
    await user.click(within(dialog).getByRole("button", { name: "Create task" }));

    expect(await screen.findByText("The title is blank.")).toBeInTheDocument();
    expect(within(await inboxList()).getByText("Buy milk")).toBeInTheDocument();
  });

  // No control sends this shape yet, so the message is driven through the mutation itself.
  it("says the capture was added to a task, not that it was dismissed", async () => {
    rememberToken("test-token");
    server.use(
      http.post("*/v1/captures/:id/process", ({ params }) =>
        HttpResponse.json({
          capture: captureFixture({ id: String(params.id), processed_at: 1 }),
          tasks: [],
          replaced: { task_id: "task-1", previous_description: "What was there before" },
        }),
      ),
    );

    const { result } = renderHook(() => useProcessCapture("inbox"), { wrapper: Providers });
    result.current.mutate({
      capture: captureFixture({ id: "a" }),
      processing: { task_id: "task-1", description: "A good article" },
    });

    expect(await screen.findByText("Added to the task.")).toBeInTheDocument();
  });
});

describe("deleting", () => {
  it("offers an undo that restores the capture without reading a token back", async () => {
    matchViewport(true);
    const user = userEvent.setup();
    rememberToken("test-token");
    const restored: unknown[] = [];
    let captures = [captureFixture({ id: "a", text: "Buy milk" })];
    server.use(
      http.get("*/v1/captures", () => HttpResponse.json({ captures, next_cursor: null })),
      http.delete("*/v1/captures/:id", () => {
        captures = [];
        return new HttpResponse(null, { status: 204 });
      }),
      http.get("*/v1/captures/:id", () => {
        throw new Error("The undo must not read the tombstone back for a token");
      }),
      http.post("*/v1/captures/:id/restore", async ({ request, params }) => {
        restored.push(request.headers.get("content-type"));
        captures = [captureFixture({ id: String(params.id), text: "Buy milk" })];
        return HttpResponse.json(captureFixture({ id: String(params.id) }));
      }),
    );
    renderApp(["/inbox"]);

    await user.pointer({
      target: within(await inboxList()).getByRole("link", { name: /Buy milk/ }),
      keys: "[MouseRight]",
    });
    await user.click(await screen.findByRole("menuitem", { name: "Delete to trash" }));

    expect(await screen.findByText("Capture deleted.")).toBeInTheDocument();
    await waitFor(() => expect(screen.queryByText("Buy milk")).not.toBeInTheDocument());

    await user.click(screen.getByRole("button", { name: "Undo" }));

    // Restoring needs no token, so the undo sends no body at all.
    await waitFor(() => expect(restored).toEqual([null]));
    expect(await screen.findByText("Buy milk")).toBeInTheDocument();
  });
});

describe("the Older and Processed views", () => {
  it("reads Older oldest first, the way the inbox does, and leaves it out of the count", async () => {
    matchViewport(true);
    rememberToken("test-token");
    server.use(
      http.get("*/v1/captures", ({ request }) => {
        const view = new URL(request.url).searchParams.get("view") ?? "inbox";
        return HttpResponse.json(
          view === "older"
            ? captureList([
                { id: "a", text: "Oldest aged out", created_at: Date.now() - 5 * HOUR },
                { id: "b", text: "Newest aged out", created_at: Date.now() - 4 * HOUR },
              ])
            : captureList([]),
        );
      }),
    );
    renderApp(["/inbox?view=older"]);

    const rows = within(await screen.findByRole("list", { name: "Older" })).getAllByRole(
      "listitem",
    );
    expect(rows).toHaveLength(2);
    expect(rows[0]).toHaveTextContent("Oldest aged out");
    expect(rows[1]).toHaveTextContent("Newest aged out");

    const nav = screen.getByRole("navigation", { name: "Screens" });
    expect(within(nav).queryByRole("link", { name: /unprocessed/ })).not.toBeInTheDocument();
  });

  it("reads Processed newest first and says when each one was processed", async () => {
    matchViewport(true);
    rememberToken("test-token");
    server.use(
      http.get("*/v1/captures", ({ request }) => {
        const view = new URL(request.url).searchParams.get("view") ?? "inbox";
        return HttpResponse.json(
          view === "processed"
            ? captureList([
                { id: "a", text: "Dealt with just now", processed_at: Date.now() - HOUR },
                { id: "b", text: "Dealt with earlier", processed_at: Date.now() - 4 * HOUR },
              ])
            : captureList([]),
        );
      }),
    );
    renderApp(["/inbox?view=processed"]);

    const rows = within(await screen.findByRole("list", { name: "Processed" })).getAllByRole(
      "listitem",
    );
    expect(rows).toHaveLength(2);
    expect(rows[0]).toHaveTextContent("Dealt with just now");
    expect(rows[1]).toHaveTextContent("Dealt with earlier");
  });

  it("lists references and reopens one", async () => {
    matchViewport(true);
    const user = userEvent.setup();
    rememberToken("test-token");
    const reopened: string[] = [];
    server.use(
      http.get("*/v1/captures", ({ request }) => {
        const view = new URL(request.url).searchParams.get("view") ?? "inbox";
        return HttpResponse.json(
          view === "processed"
            ? captureList([
                { id: "a", text: "A good article", processed_at: Date.now() - 2 * HOUR },
              ])
            : captureList([]),
        );
      }),
      http.post("*/v1/captures/:id/reopen", ({ params }) => {
        reopened.push(String(params.id));
        return HttpResponse.json(captureFixture({ id: String(params.id) }));
      }),
    );
    renderApp(["/inbox?view=processed"]);

    const list = await screen.findByRole("list", { name: "Processed" });
    expect(within(list).getByText("A good article")).toBeInTheDocument();

    await user.click(within(list).getByRole("button", { name: "Reopen" }));

    await waitFor(() => expect(reopened).toEqual(["a"]));
    expect(await screen.findByText("Reopened, and waiting to be processed.")).toBeInTheDocument();
  });
});

describe("capture detail", () => {
  it("opens a capture in a drawer on desktop", async () => {
    matchViewport(true);
    const user = userEvent.setup();
    rememberToken("test-token");
    server.use(
      listOf([{ id: "a", text: "Read https://example.com/post" }]),
      http.get("*/v1/captures/:id", ({ params }) =>
        HttpResponse.json(
          captureFixture({
            id: String(params.id),
            text: "Read https://example.com/post",
            links: ["https://example.com/post"],
          }),
        ),
      ),
    );
    const { router } = renderApp(["/inbox"]);

    await user.click(within(await inboxList()).getByRole("link", { name: /Read https/ }));

    await waitFor(() => expect(router.state.location.search).toBe("?capture=a"));
    const drawer = await screen.findByRole("region", { name: "Details" });
    expect(within(drawer).getByRole("link", { name: "https://example.com/post" })).toHaveAttribute(
      "href",
      "https://example.com/post",
    );
    await user.keyboard("{Escape}");

    await waitFor(() => expect(router.state.location.search).toBe(""));
  });

  it("opens a capture as a page on a phone", async () => {
    matchViewport(false);
    const user = userEvent.setup();
    rememberToken("test-token");
    server.use(listOf([{ id: "a", text: "Buy milk" }]));
    renderApp(["/inbox"]);

    await user.click(within(await inboxList()).getByRole("link", { name: /Buy milk/ }));

    expect(await screen.findByRole("link", { name: "Inbox" })).toBeInTheDocument();
    expect(screen.getByRole("region", { name: "Details" })).toBeInTheDocument();
    expect(screen.queryByRole("list", { name: "Inbox" })).not.toBeInTheDocument();
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });
});

describe("a refused save", () => {
  const refusal = () =>
    HttpResponse.json(
      { title: "Server error", status: 500, detail: "The database is busy." },
      { status: 500 },
    );

  async function fillTwo(user: ReturnType<typeof userEvent.setup>, dialog: HTMLElement) {
    await user.click(within(dialog).getByLabelText("Create more"));
    await user.type(within(dialog).getByLabelText("Task"), "Sort the kitchen");
    await user.type(within(dialog).getByLabelText("First step"), "Clear the counter");
    await user.click(within(dialog).getByRole("button", { name: "Save and add another" }));
    await user.type(within(dialog).getByLabelText("Task"), "Defrost the freezer");
    await user.type(within(dialog).getByLabelText("First step"), "Empty it");
  }

  it("brings back every task that was being created, ready to send again", async () => {
    matchViewport(true);
    const user = userEvent.setup();
    rememberToken("test-token");
    const bodies: unknown[] = [];
    server.use(
      listOf([{ id: "a", text: "Kitchen" }]),
      http.post("*/v1/captures/:id/process", async ({ request }) => {
        bodies.push(await request.json());
        return bodies.length === 1
          ? refusal()
          : HttpResponse.json({ capture: captureFixture({ id: "a", processed_at: 1 }), tasks: [] });
      }),
    );
    renderApp(["/inbox"]);

    const dialog = await sweep(user, "Create task");
    await fillTwo(user, dialog);
    await user.click(within(dialog).getByLabelText("Create more"));
    await user.click(within(dialog).getByRole("button", { name: "Create 2 tasks" }));

    expect(await screen.findByText("The database is busy.")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Open again" }));

    const again = await screen.findByRole("dialog");
    expect(within(again).getByLabelText("Task")).toHaveValue("Defrost the freezer");
    expect(within(again).getByLabelText("First step")).toHaveValue("Empty it");
    expect(within(again).getByRole("list", { name: "Tasks to create" })).toHaveTextContent(
      "Sort the kitchen",
    );
    await user.click(within(again).getByRole("button", { name: "Create 2 tasks" }));

    await waitFor(() => expect(bodies).toHaveLength(2));
    expect(bodies[1]).toEqual(bodies[0]);
  });

  it("brings the form back after the screen it stood on has gone", async () => {
    matchViewport(true);
    const user = userEvent.setup();
    rememberToken("test-token");
    server.use(
      listOf([{ id: "a", text: "Buy milk" }]),
      http.get("*/v1/captures/:id", () =>
        HttpResponse.json(captureFixture({ id: "a", text: "Buy milk" })),
      ),
      http.post("*/v1/captures/:id/process", refusal),
    );
    const { router } = renderApp(["/inbox?capture=a"]);

    const pane = await screen.findByRole("region", { name: "Details" });
    await user.click(await within(pane).findByRole("button", { name: "Create task" }));
    const dialog = await screen.findByRole("dialog");
    await user.type(within(dialog).getByLabelText("Task"), "Buy oat milk");
    await user.type(within(dialog).getByLabelText("First step"), "Walk to the shop");
    await user.click(within(dialog).getByRole("button", { name: "Create task" }));

    await screen.findByText("The database is busy.");
    await router.navigate("/activity");
    await user.click(await screen.findByRole("button", { name: "Open again" }));

    const again = await screen.findByRole("dialog");
    expect(within(again).getByLabelText("Task")).toHaveValue("Buy oat milk");
    expect(within(again).getByLabelText("First step")).toHaveValue("Walk to the shop");
    expect(within(again).getByLabelText("Description")).toHaveTextContent("Buy milk");
  });

  it("brings back only the drafts that failed when the others were saved", async () => {
    matchViewport(true);
    const user = userEvent.setup();
    rememberToken("test-token");
    const asked: string[] = [];
    server.use(
      listOf([{ id: "a", text: "Kitchen" }]),
      http.post("*/v1/tasks", async ({ request }) => {
        const { title } = (await request.json()) as { title: string };
        asked.push(title);
        return title === "Defrost the freezer" && asked.length <= 2
          ? refusal()
          : HttpResponse.json(taskFixture({ id: "t9" }), { status: 201 });
      }),
    );
    renderApp(["/inbox"]);

    const dialog = await sweep(user, "Create task");
    await fillTwo(user, dialog);
    await user.click(within(dialog).getByRole("button", { name: "Save as draft" }));

    expect(await screen.findByText("1 of 2 tasks were not saved.")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Open again" }));

    const again = await screen.findByRole("dialog");
    expect(within(again).getByLabelText("Task")).toHaveValue("Defrost the freezer");
    expect(within(again).queryByRole("list", { name: "Tasks to create" })).not.toBeInTheDocument();
    await user.click(within(again).getByRole("button", { name: "Save as draft" }));

    await waitFor(() => expect(asked).toHaveLength(3));
    expect(asked[2]).toBe("Defrost the freezer");
  });

  it("brings back the chosen task and what was written for it", async () => {
    matchViewport(true);
    const user = userEvent.setup();
    rememberToken("test-token");
    const bodies: unknown[] = [];
    server.use(
      listOf([{ id: "a", text: "Mention the tap" }]),
      http.get("*/v1/tasks", () =>
        HttpResponse.json(taskList([{ id: "t1", title: "Reply to the landlord" }])),
      ),
      http.post("*/v1/captures/:id/process", async ({ request }) => {
        bodies.push(await request.json());
        return refusal();
      }),
    );
    renderApp(["/inbox"]);

    const dialog = await sweep(user, "Add to task");
    await user.click(within(dialog).getByRole("button", { name: "Add to a task" }));
    await user.click(await screen.findByRole("button", { name: "Reply to the landlord" }));
    await user.click(within(dialog).getByRole("button", { name: "Add to task" }));

    await user.click(await screen.findByRole("button", { name: "Open again" }));
    const again = await screen.findByRole("dialog");
    await user.click(within(again).getByRole("button", { name: "Add to task" }));

    await waitFor(() => expect(bodies).toHaveLength(2));
    expect(bodies[1]).toEqual({ task_id: "t1", description: "Mention the tap" });
  });

  async function reopenedSweep(user: ReturnType<typeof userEvent.setup>) {
    const dialog = await sweep(user, "Create task");
    await user.type(within(dialog).getByLabelText("Task"), "Sort the kitchen");
    await user.type(within(dialog).getByLabelText("First step"), "Clear the counter");
    await user.click(within(dialog).getByRole("button", { name: "Create task" }));
    await user.click(await screen.findByRole("button", { name: "Open again" }));
    return screen.findByRole("dialog");
  }

  it("offers a reopened sweep again, with its edits, when it is closed unsaved", async () => {
    matchViewport(true);
    const user = userEvent.setup();
    rememberToken("test-token");
    server.use(
      listOf([{ id: "a", text: "Kitchen" }]),
      http.post("*/v1/captures/:id/process", refusal),
    );
    renderApp(["/inbox"]);

    const dialog = await reopenedSweep(user);
    await user.type(within(dialog).getByLabelText("First step"), " first");
    await user.keyboard("{Escape}");

    expect(await screen.findByText("That work is still not saved.")).toBeInTheDocument();
    await waitFor(() =>
      expect(screen.getAllByRole("button", { name: "Open again" })).toHaveLength(1),
    );
    await user.click(screen.getByRole("button", { name: "Open again" }));
    const again = await screen.findByRole("dialog");
    expect(within(again).getByLabelText("First step")).toHaveValue("Clear the counter first");
  });

  it("offers a reopened sweep again when signing out takes it away", async () => {
    matchViewport(true);
    const user = userEvent.setup();
    rememberToken("test-token");
    server.use(
      listOf([{ id: "a", text: "Kitchen" }]),
      http.post("*/v1/captures/:id/process", refusal),
    );
    const { rerender } = render(
      <Providers>
        <ThemeProvider>
          <AuthProvider>
            <RefusedWorkHost />
          </AuthProvider>
        </ThemeProvider>
      </Providers>,
    );
    act(() =>
      offerAgain("Not saved.", {
        kind: "process",
        capture: captureFixture({ id: "a" }),
        view: "inbox",
        tasks: [{ title: "Sort the kitchen" }],
      }),
    );
    await user.click(await screen.findByRole("button", { name: "Open again" }));
    await user.type(await screen.findByLabelText("First step"), "Clear the counter");
    rerender(<Providers>{null}</Providers>);

    expect(await screen.findByText("That work is still not saved.")).toBeInTheDocument();
    await waitFor(() =>
      expect(screen.getAllByRole("button", { name: "Open again" })).toHaveLength(1),
    );
    const opened = vi.fn();
    const stop = onReopen(opened);
    await user.click(screen.getByRole("button", { name: "Open again" }));
    stop();
    expect(opened).toHaveBeenCalledWith(
      expect.objectContaining({
        tasks: [{ title: "Sort the kitchen", first_step: "Clear the counter" }],
      }),
    );
  });

  it("offers a reopened add to task again when it is closed unsaved", async () => {
    matchViewport(true);
    const user = userEvent.setup();
    rememberToken("test-token");
    server.use(listOf([]));
    renderApp(["/inbox"]);
    await screen.findByRole("button", { name: "Create options" });
    act(() =>
      offerAgain("Not saved.", {
        kind: "add",
        capture: captureFixture({ id: "a" }),
        view: "inbox",
        task: taskFixture({ id: "t1", title: "Reply to the landlord" }),
        description: "Mention the tap",
      }),
    );
    await user.click(await screen.findByRole("button", { name: "Open again" }));
    await screen.findByRole("dialog");
    await user.keyboard("{Escape}");

    expect(await screen.findByText("That work is still not saved.")).toBeInTheDocument();
  });

  it("sends a draft again under the id it was refused with", async () => {
    matchViewport(true);
    const user = userEvent.setup();
    rememberToken("test-token");
    const ids: string[] = [];
    server.use(
      listOf([{ id: "a", text: "Kitchen" }]),
      http.post("*/v1/tasks", async ({ request }) => {
        ids.push(((await request.json()) as { id: string }).id);
        return ids.length === 1
          ? refusal()
          : HttpResponse.json(taskFixture({ id: "t9" }), { status: 201 });
      }),
    );
    renderApp(["/inbox"]);

    const dialog = await sweep(user, "Create task");
    await user.type(within(dialog).getByLabelText("Task"), "Sort the kitchen");
    await user.click(within(dialog).getByRole("button", { name: "Save as draft" }));
    await user.click(await screen.findByRole("button", { name: "Open again" }));
    const again = await screen.findByRole("dialog");
    await user.click(within(again).getByRole("button", { name: "Save as draft" }));

    await waitFor(() => expect(ids).toHaveLength(2));
    expect(ids[0]).toMatch(/^[0-9a-f-]{36}$/);
    expect(ids[1]).toBe(ids[0]);
  });

  it("saves a refused description before adding below it, so neither is lost", async () => {
    rememberToken("test-token");
    const order: unknown[] = [];
    let refusing = true;
    server.use(
      http.patch("*/v1/tasks/:id", async ({ request }) => {
        order.push(await request.json());
        return refusing ? refusal() : HttpResponse.json(taskFixture({ id: "t7" }));
      }),
      http.post("*/v1/captures/:id/process", async ({ request }) => {
        order.push(await request.json());
        return HttpResponse.json({});
      }),
    );
    const { result } = renderHook(
      () => ({ process: useProcessCapture("inbox"), edits: useTaskEdits("t7") }),
      { wrapper: Providers },
    );
    result.current.edits.save({ description: "The older words" });
    expect(await screen.findByRole("button", { name: "Try again" })).toBeInTheDocument();
    expect(unsavedDescription("t7")).toBe("The older words");

    const adding = {
      capture: captureFixture({ id: "a" }),
      processing: { task_id: "t7", description: "The newer words" },
      task: taskFixture({ id: "t7" }),
    };
    result.current.process.mutate(adding);
    await waitFor(() => expect(result.current.process.isError).toBe(true));
    expect(order).toEqual([{ description: "The older words" }, { description: "The older words" }]);

    refusing = false;
    result.current.process.mutate(adding);

    await waitFor(() => expect(unsavedDescription("t7")).toBeUndefined());
    await waitFor(() =>
      expect(order.slice(2)).toEqual([{ description: "The older words" }, adding.processing]),
    );
    await waitFor(() =>
      expect(screen.queryByRole("button", { name: "Try again" })).not.toBeInTheDocument(),
    );
  });

  it("keeps a description written while an older one is being sent again", async () => {
    rememberToken("test-token");
    const landed: string[] = [];
    let refusing = true;
    server.use(
      http.patch("*/v1/tasks/:id", async ({ request }) => {
        const { description } = (await request.json()) as { description: string };
        if (refusing) {
          return refusal();
        }
        if (description === "Older") {
          await delay(80);
        }
        landed.push(description);
        return HttpResponse.json(taskFixture({ id: "t8", description }));
      }),
      http.post("*/v1/captures/:id/process", refusal),
    );
    const { result } = renderHook(
      () => ({
        process: useProcessCapture("inbox"),
        edits: useTaskEdits("t8"),
        client: useQueryClient(),
      }),
      { wrapper: Providers },
    );
    result.current.edits.save({ description: "Older" });
    await screen.findByRole("button", { name: "Try again" });
    refusing = false;
    result.current.process.mutate({
      capture: captureFixture({ id: "a" }),
      processing: { task_id: "t8", description: "From the capture" },
      task: taskFixture({ id: "t8" }),
    });
    await delay(20);
    result.current.edits.save({ description: "Newer" });

    await waitFor(() => expect(landed).toEqual(["Older", "Newer"]));
    await waitFor(() => expect(unsavedDescription("t8")).toBeUndefined());
  });

  it("caches a description that was sent again, even when the addition is then refused", async () => {
    rememberToken("test-token");
    let refusing = true;
    server.use(
      http.patch("*/v1/tasks/:id", () =>
        refusing
          ? refusal()
          : HttpResponse.json(taskFixture({ id: "t9", description: "Written today" })),
      ),
      http.post("*/v1/captures/:id/process", refusal),
    );
    const { result } = renderHook(
      () => ({
        process: useProcessCapture("inbox"),
        edits: useTaskEdits("t9"),
        client: useQueryClient(),
      }),
      { wrapper: Providers },
    );
    const { client, edits, process } = result.current;
    client.setQueryData(["task", "t9"], taskFixture({ id: "t9", description: "Yesterday" }));
    edits.save({ description: "Written today" });
    await screen.findByRole("button", { name: "Try again" });
    refusing = false;
    process.mutate({
      capture: captureFixture({ id: "a" }),
      processing: { task_id: "t9", description: "From the capture" },
      task: taskFixture({ id: "t9" }),
    });

    await waitFor(() => expect(result.current.process.isError).toBe(true));
    expect(client.getQueryData(["task", "t9"])).toMatchObject({ description: "Written today" });
  });

  it("refreshes the task it wrote to, which can be on screen when a form is reopened", async () => {
    rememberToken("test-token");
    server.use(http.post("*/v1/captures/:id/process", () => HttpResponse.json({})));
    const { result } = renderHook(
      () => ({ process: useProcessCapture("inbox"), client: useQueryClient() }),
      { wrapper: Providers },
    );
    const { client, process } = result.current;
    client.setQueryData(["tasks", "backlog"], {});
    client.setQueryData(["task", "t1"], {});

    process.mutate({
      capture: captureFixture({ id: "a" }),
      processing: { task_id: "t1", description: "Mention the tap" },
      task: taskFixture({ id: "t1" }),
    });

    await waitFor(() => {
      expect(client.getQueryState(["tasks", "backlog"])?.isInvalidated).toBe(true);
      // Dropped rather than marked stale: the description editor is filled once, when it opens.
      expect(client.getQueryData(["task", "t1"])).toBeUndefined();
    });
  });

  it("puts a refused capture back in the list it came from, after the host moved on", async () => {
    rememberToken("test-token");
    server.use(
      http.post("*/v1/captures/:id/process", async () => {
        await delay(50);
        return refusal();
      }),
    );
    const { result, rerender } = renderHook(
      ({ view }: { view: "older" | "inbox" }) => ({
        process: useProcessCapture(view),
        client: useQueryClient(),
      }),
      { wrapper: Providers, initialProps: { view: "older" } },
    );
    const { client, process } = result.current;
    const listed = (view: "older" | "inbox") =>
      client
        .getQueryData<CapturePages>(capturesKey(view))
        ?.pages.flatMap((page) => page.captures.map((capture) => capture.id));
    const pages = (list: CapturePages["pages"][number]) => ({ pages: [list], pageParams: [] });
    client.setQueryData(capturesKey("older"), pages(captureList([{ id: "a" }, { id: "b" }])));
    client.setQueryData(capturesKey("inbox"), pages(captureList([{ id: "c" }])));
    const opened = vi.fn();
    const stop = onReopen(opened);
    process.mutate({
      capture: captureFixture({ id: "a" }),
      processing: { tasks: [{ title: "Ring the dentist" }] },
    });
    await waitFor(() => expect(listed("older")).toEqual(["b"]));
    rerender({ view: "inbox" });

    await userEvent.setup().click(await screen.findByRole("button", { name: "Open again" }));
    stop();
    expect(opened).toHaveBeenCalledWith(expect.objectContaining({ view: "older" }));
    expect(listed("older")).toEqual(["a", "b"]);
    expect(listed("inbox")).toEqual(["c"]);
  });

  it("offers nothing to reopen where nothing was typed", async () => {
    rememberToken("test-token");
    server.use(http.post("*/v1/captures/:id/process", refusal));

    const { result } = renderHook(() => useProcessCapture("inbox"), { wrapper: Providers });
    result.current.mutate({ capture: captureFixture({ id: "a" }), processing: { tasks: [] } });

    expect(await screen.findByText("The database is busy.")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Open again" })).not.toBeInTheDocument();
  });
});

describe("processing from the drawer", () => {
  it("creates a task and closes both layers", async () => {
    matchViewport(true);
    const user = userEvent.setup();
    rememberToken("test-token");
    const bodies: unknown[] = [];
    let captures = [captureFixture({ id: "a", text: "Buy milk" })];
    server.use(
      http.get("*/v1/captures", () => HttpResponse.json({ captures, next_cursor: null })),
      http.get("*/v1/captures/:id", ({ params }) =>
        HttpResponse.json(captureFixture({ id: String(params.id), text: "Buy milk" })),
      ),
      http.post("*/v1/captures/:id/process", async ({ request, params }) => {
        bodies.push(await request.json());
        captures = [];
        return HttpResponse.json({
          capture: captureFixture({ id: String(params.id), processed_at: 1 }),
          tasks: [],
        });
      }),
    );
    const { router } = renderApp(["/inbox"]);

    await user.click(within(await inboxList()).getByRole("link", { name: /Buy milk/ }));
    const drawer = await screen.findByRole("region", { name: "Details" });
    await user.click(within(drawer).getByRole("button", { name: "Create task" }));

    const dialog = await screen.findByRole("dialog");
    await user.type(within(dialog).getByLabelText("Task"), "Buy milk");
    await user.type(within(dialog).getByLabelText("First step"), "Walk to the shop");
    await user.click(within(dialog).getByRole("button", { name: "Create task" }));

    await waitFor(() =>
      expect(bodies).toEqual([
        {
          tasks: [{ title: "Buy milk", description: "Buy milk", first_step: "Walk to the shop" }],
        },
      ]),
    );
    await waitFor(() => expect(router.state.location.search).toBe(""));
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
  });
});

describe("deleting permanently", () => {
  function server404OnTombstone() {
    return http.get("*/v1/captures/:id", () =>
      HttpResponse.json({ title: "Not found", status: 404 }, { status: 404 }),
    );
  }

  it("asks first, names what goes, and only then removes it", async () => {
    matchViewport(true);
    const user = userEvent.setup();
    rememberToken("test-token");
    const removed: string[] = [];
    let captures = [captureFixture({ id: "a", text: "A password I pasted" })];
    server.use(
      http.get("*/v1/captures", () => HttpResponse.json({ captures, next_cursor: null })),
      server404OnTombstone(),
      http.delete("*/v1/captures/:id/permanent", ({ params }) => {
        removed.push(String(params.id));
        captures = [];
        return new HttpResponse(null, { status: 204 });
      }),
    );
    renderApp(["/inbox"]);

    await user.pointer({
      target: within(await inboxList()).getByRole("link", { name: /A password I pasted/ }),
      keys: "[MouseRight]",
    });
    await user.click(await screen.findByRole("menuitem", { name: "Delete permanently" }));

    // Nothing has gone yet: the question is the only thing standing in front of the data.
    expect(removed).toEqual([]);
    const dialog = await screen.findByRole("alertdialog");

    expect(within(dialog).getByText(/no undo and no trash/)).toBeInTheDocument();

    await user.click(within(dialog).getByRole("button", { name: "Delete permanently" }));

    await waitFor(() => expect(removed).toEqual(["a"]));
    expect(await screen.findByText("Capture deleted permanently.")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Undo" })).not.toBeInTheDocument();
  });

  it("removes nothing when the question is cancelled", async () => {
    matchViewport(true);
    const user = userEvent.setup();
    rememberToken("test-token");
    const removed: string[] = [];
    server.use(
      listOf([{ id: "a", text: "Keep me" }]),
      server404OnTombstone(),
      http.delete("*/v1/captures/:id/permanent", ({ params }) => {
        removed.push(String(params.id));
        return new HttpResponse(null, { status: 204 });
      }),
    );
    renderApp(["/inbox"]);

    await user.pointer({
      target: within(await inboxList()).getByRole("link", { name: /Keep me/ }),
      keys: "[MouseRight]",
    });
    await user.click(await screen.findByRole("menuitem", { name: "Delete permanently" }));
    const dialog = await screen.findByRole("alertdialog");
    await user.click(within(dialog).getByRole("button", { name: "Close" }));

    await waitFor(() => expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument());
    expect(removed).toEqual([]);
    expect(within(await inboxList()).getByText("Keep me")).toBeInTheDocument();
  });

  it("asks from the drawer too, and closes it once the capture is gone", async () => {
    matchViewport(true);
    const user = userEvent.setup();
    rememberToken("test-token");
    const removed: string[] = [];
    let captures = [captureFixture({ id: "a", text: "Open me first" })];
    server.use(
      http.get("*/v1/captures", () => HttpResponse.json({ captures, next_cursor: null })),
      http.get("*/v1/captures/:id", ({ params }) =>
        HttpResponse.json(captureFixture({ id: String(params.id), text: "Open me first" })),
      ),
      http.delete("*/v1/captures/:id/permanent", ({ params }) => {
        removed.push(String(params.id));
        captures = [];
        return new HttpResponse(null, { status: 204 });
      }),
    );
    const { router } = renderApp(["/inbox"]);

    await user.click(within(await inboxList()).getByRole("link", { name: /Open me first/ }));
    const drawer = await screen.findByRole("region", { name: "Details" });
    await user.click(within(drawer).getByRole("button", { name: "More actions" }));
    await user.click(await screen.findByRole("menuitem", { name: "Delete permanently" }));

    expect(removed).toEqual([]);
    const confirm = await screen.findByRole("alertdialog");
    await user.click(within(confirm).getByRole("button", { name: "Delete permanently" }));

    await waitFor(() => expect(removed).toEqual(["a"]));
    expect(await screen.findByText("Capture deleted permanently.")).toBeInTheDocument();

    // The name of this test is the closing, so assert it rather than the request alone.
    await waitFor(() => expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument());
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    expect(router.state.location.search).toBe("");
  });

  it("puts the capture back when the server refuses the removal", async () => {
    matchViewport(true);
    const user = userEvent.setup();
    rememberToken("test-token");
    server.use(
      listOf([{ id: "a", text: "Still here" }]),
      server404OnTombstone(),
      http.delete("*/v1/captures/:id/permanent", () =>
        HttpResponse.json(
          { title: "Conflict", status: 409, detail: "The capture is in use." },
          { status: 409 },
        ),
      ),
    );
    renderApp(["/inbox"]);

    await user.pointer({
      target: within(await inboxList()).getByRole("link", { name: /Still here/ }),
      keys: "[MouseRight]",
    });
    await user.click(await screen.findByRole("menuitem", { name: "Delete permanently" }));
    const dialog = await screen.findByRole("alertdialog");
    await user.click(within(dialog).getByRole("button", { name: "Delete permanently" }));

    expect(await screen.findByText("The capture is in use.")).toBeInTheDocument();
    expect(within(await inboxList()).getByText("Still here")).toBeInTheDocument();
  });
});

describe("what the API will not do", () => {
  it("offers to reopen a processed capture and says nothing about any task", async () => {
    matchViewport(true);
    rememberToken("test-token");
    server.use(
      http.get("*/v1/captures/:id", ({ params }) =>
        HttpResponse.json(
          captureFixture({ id: String(params.id), text: "Buy milk", processed_at: 1 }),
        ),
      ),
    );
    renderApp(["/inbox?capture=a"]);

    const drawer = await screen.findByRole("region", { name: "Details" });
    expect(await within(drawer).findByRole("button", { name: "Reopen" })).toBeInTheDocument();
    expect(within(drawer).queryByRole("button", { name: "Process" })).not.toBeInTheDocument();
    expect(within(drawer).queryByText("Tasks")).not.toBeInTheDocument();
  });

  it("closes the capture pane with Escape", async () => {
    matchViewport(true);
    const user = userEvent.setup();
    rememberToken("test-token");
    server.use(listOf([{ id: "a", text: "Buy milk" }]));
    const { router } = renderApp(["/inbox"]);

    await user.click(within(await inboxList()).getByRole("link", { name: /Buy milk/ }));
    await screen.findByRole("region", { name: "Details" });

    await user.keyboard("{Escape}");

    await waitFor(() => expect(router.state.location.search).toBe(""));
  });
});

describe("optimistic rollback", () => {
  it("puts back only the capture whose delete failed", async () => {
    matchViewport(true);
    const user = userEvent.setup();
    rememberToken("test-token");
    let captures = [
      captureFixture({ id: "a", text: "Keep me" }),
      captureFixture({ id: "b", text: "File me away" }),
    ];
    let listed = 0;
    server.use(
      http.get("*/v1/captures", async () => {
        listed += 1;
        if (listed > 1) {
          await delay(400);
        }
        return HttpResponse.json({ captures, next_cursor: null });
      }),
      http.post("*/v1/captures/:id/process", () => {
        captures = captures.filter((capture) => capture.id !== "b");
        return HttpResponse.json({
          capture: captureFixture({ id: "b", processed_at: 1 }),
          tasks: [],
        });
      }),
      http.delete("*/v1/captures/:id", async () => {
        await delay(150);
        return HttpResponse.json(
          { title: "Conflict", status: 409, detail: "The capture is in a session." },
          { status: 409 },
        );
      }),
    );
    renderApp(["/inbox"]);

    const list = await inboxList();
    const rowOf = (text: string) =>
      within(within(list).getByText(text).closest("li") as HTMLElement);

    await user.pointer({
      target: rowOf("Keep me").getByRole("link"),
      keys: "[MouseRight]",
    });
    await user.click(await screen.findByRole("menuitem", { name: "Delete to trash" }));

    await user.pointer({ target: rowOf("File me away").getByRole("link"), keys: "[MouseRight]" });
    await user.click(await screen.findByRole("menuitem", { name: "Not relevant" }));

    expect(await screen.findByText("The capture is in a session.")).toBeInTheDocument();
    const after = within(await inboxList());
    expect(after.getByText("Keep me")).toBeInTheDocument();
    expect(after.queryByText("File me away")).not.toBeInTheDocument();
  });

  it("does not let a second reopen answer for the first", async () => {
    matchViewport(true);
    const user = userEvent.setup();
    rememberToken("test-token");
    let reopens = 0;
    server.use(
      http.get("*/v1/captures", ({ request }) => {
        const view = new URL(request.url).searchParams.get("view") ?? "inbox";
        return HttpResponse.json(
          view === "processed"
            ? captureList([{ id: "a", text: "A good article", processed_at: 1 }])
            : captureList([]),
        );
      }),
      http.post("*/v1/captures/:id/reopen", async () => {
        reopens += 1;
        await delay(200);
        return HttpResponse.json(captureFixture({ id: "a" }));
      }),
    );
    renderApp(["/inbox?view=processed"]);

    const reopen = await screen.findByRole("button", { name: "Reopen" });
    await user.click(reopen);

    await waitFor(() => expect(reopen).toBeDisabled());
    await user.click(reopen);

    expect(await screen.findByText("Reopened, and waiting to be processed.")).toBeInTheDocument();
    expect(reopens).toBe(1);
  });
});

describe("clearing the processed captures", () => {
  it("asks before it clears, then says how many went", async () => {
    matchViewport(true);
    const user = userEvent.setup();
    rememberToken("test-token");
    let cleared = 0;
    server.use(
      http.get("*/v1/captures", ({ request }) => {
        const view = new URL(request.url).searchParams.get("view");
        return HttpResponse.json(
          captureList(
            view === "processed" ? [{ id: "p1", text: "Already dealt with", processed_at: 1 }] : [],
          ),
        );
      }),
      http.post("*/v1/captures/clear-processed", () => {
        cleared += 1;
        return HttpResponse.json({ cleared: 3, deletion_token: "cleared-token" });
      }),
    );
    renderApp(["/inbox?view=processed"]);

    await user.click(await screen.findByRole("button", { name: "Inbox actions" }));
    await user.click(await screen.findByRole("menuitem", { name: "Clear processed" }));

    expect(await screen.findByText("Clear processed captures?")).toBeInTheDocument();
    expect(cleared).toBe(0);

    await user.click(screen.getByRole("button", { name: "Clear processed" }));

    await waitFor(() => expect(cleared).toBe(1));
    expect(await screen.findByText("3 processed captures moved to the trash.")).toBeInTheDocument();
  });

  it("stays inert while there is nothing processed to clear", async () => {
    matchViewport(true);
    const user = userEvent.setup();
    rememberToken("test-token");
    let cleared = 0;
    server.use(
      http.post("*/v1/captures/clear-processed", () => {
        cleared += 1;
        return HttpResponse.json({ cleared: 0, deletion_token: null });
      }),
    );
    renderApp(["/inbox?view=processed"]);

    await user.click(await screen.findByRole("button", { name: "Inbox actions" }));
    const item = await screen.findByRole("menuitem", { name: "Clear processed" });

    // The probe answers for one row, so the control goes inert once the answer is in rather than
    // offering a clear whose only possible report is that there was nothing.
    await waitFor(() => expect(item).toHaveAttribute("aria-disabled", "true"));

    await user.click(item);
    expect(screen.queryByText("Clear processed captures?")).toBeNull();
    expect(cleared).toBe(0);
  });

  it("keeps the captures when the question is dismissed", async () => {
    matchViewport(true);
    const user = userEvent.setup();
    rememberToken("test-token");
    let cleared = 0;
    server.use(
      http.get("*/v1/captures", ({ request }) => {
        const view = new URL(request.url).searchParams.get("view");
        return HttpResponse.json(
          captureList(
            view === "processed" ? [{ id: "p1", text: "Already dealt with", processed_at: 1 }] : [],
          ),
        );
      }),
      http.post("*/v1/captures/clear-processed", () => {
        cleared += 1;
        return HttpResponse.json({ cleared: 1, deletion_token: null });
      }),
    );
    renderApp(["/inbox?view=processed"]);

    await user.click(await screen.findByRole("button", { name: "Inbox actions" }));
    await user.click(await screen.findByRole("menuitem", { name: "Clear processed" }));
    await user.click(await screen.findByRole("button", { name: "Close" }));

    await waitFor(() => expect(screen.queryByText("Clear processed captures?")).toBeNull());
    expect(cleared).toBe(0);
  });
});

describe("link previews", () => {
  function captureWithLinks(links: string[]) {
    return http.get("*/v1/captures/:id", ({ params }) =>
      HttpResponse.json(captureFixture({ id: String(params.id), text: links.join("\n"), links })),
    );
  }

  it("names the kind of a file the link points at and previews an image with itself", async () => {
    matchViewport(true);
    rememberToken("test-token");
    server.use(captureWithLinks(["https://files.example.com/plans/kitchen.png"]));
    renderApp(["/inbox?capture=a"]);

    const drawer = await screen.findByRole("region", { name: "Details" });
    expect(await within(drawer).findByText("kitchen.png")).toBeInTheDocument();
    expect(within(drawer).getByText("PNG image · files.example.com")).toBeInTheDocument();
    // The preview carries no alt text, since the card already says what it is in words.
    expect(
      drawer.querySelector('img[src="https://files.example.com/plans/kitchen.png"]'),
    ).not.toBeNull();
  });

  it("shows a kind for a file it cannot render, with nothing to preview it with", async () => {
    matchViewport(true);
    rememberToken("test-token");
    server.use(captureWithLinks(["https://files.example.com/tax/2026.zip"]));
    renderApp(["/inbox?capture=a"]);

    const drawer = await screen.findByRole("region", { name: "Details" });
    expect(await within(drawer).findByText("2026.zip")).toBeInTheDocument();
    expect(within(drawer).getByText("ZIP archive · files.example.com")).toBeInTheDocument();
  });

  it("describes a page from its own metadata when a page is what the link is", async () => {
    matchViewport(true);
    rememberToken("test-token");
    server.use(
      captureWithLinks(["https://example.com/posts/attention"]),
      http.get("https://api.microlink.io/", () =>
        HttpResponse.json({
          status: "success",
          data: {
            title: "Attention, and where it goes",
            description: "A long read about the shape of a working day.",
            image: { url: "https://example.com/card.png" },
          },
        }),
      ),
    );
    renderApp(["/inbox?capture=a"]);

    const drawer = await screen.findByRole("region", { name: "Details" });
    expect(await within(drawer).findByText("Attention, and where it goes")).toBeInTheDocument();
    expect(
      within(drawer).getByText("A long read about the shape of a working day."),
    ).toBeInTheDocument();
    expect(within(drawer).getByText("Web page · example.com")).toBeInTheDocument();
  });

  it("falls back to the host when a page answers with no metadata at all", async () => {
    matchViewport(true);
    rememberToken("test-token");
    server.use(captureWithLinks(["https://example.com/posts/attention"]));
    renderApp(["/inbox?capture=a"]);

    const drawer = await screen.findByRole("region", { name: "Details" });
    expect(await within(drawer).findByText("Web page · example.com")).toBeInTheDocument();
  });
});

// Nothing is ticked until the mode starts, and the row's own menu is the door into it. A row
// carries two triggers under that name: the visible ellipsis and the invisible point the
// right-click menu hangs off, and the first is the one a pointer reaches.
async function startSelecting(user: ReturnType<typeof userEvent.setup>, label: string) {
  const row = screen.getByText(label).closest("li") as HTMLElement;
  await user.click(
    within(row).getAllByRole("button", { name: "Capture actions" })[0] as HTMLElement,
  );
  await user.click(await screen.findByRole("menuitem", { name: "Select" }));
}

describe("selecting captures", () => {
  it("keeps the box off the rows until the mode starts, then puts one on every row", async () => {
    matchViewport(true);
    rememberToken("test-token");
    server.use(
      listOf([
        { id: "a", text: "Buy stamps" },
        { id: "b", text: "Call the bank" },
      ]),
    );
    const user = userEvent.setup();
    renderApp(["/inbox"]);

    const list = await inboxList();
    // Out of the mode the label stands flush at the row's edge, with nothing to the left of it.
    expect(within(list).queryAllByRole("checkbox")).toHaveLength(0);
    expect(within(list).getByRole("link", { name: "Buy stamps" })).toBeInTheDocument();

    await startSelecting(user, "Buy stamps");

    expect(await screen.findByText("1 selected")).toBeInTheDocument();
    expect(within(list).getAllByRole("checkbox")).toHaveLength(2);
    expect(screen.getByRole("checkbox", { name: "Select Buy stamps" })).toBeChecked();
    expect(screen.getByRole("checkbox", { name: "Select Call the bank" })).not.toBeChecked();
    // In the mode the row answers to the pick rather than opening the capture.
    expect(within(list).queryByRole("link", { name: "Buy stamps" })).not.toBeInTheDocument();

    // Escape leaves the mode, which is the nearer thing to leave than the screen.
    await user.keyboard("{Escape}");
    await waitFor(() => expect(within(list).queryAllByRole("checkbox")).toHaveLength(0));
  });

  it("dismisses every held capture in one go, counting what went", async () => {
    matchViewport(true);
    rememberToken("test-token");
    const processed: string[] = [];
    server.use(
      listOf([
        { id: "a", text: "Buy stamps" },
        { id: "b", text: "Call the bank" },
        { id: "c", text: "Find the receipt" },
      ]),
      http.post("*/v1/captures/:id/process", async ({ params }) => {
        processed.push(String(params.id));
        return HttpResponse.json({
          capture: captureFixture({ id: String(params.id), processed_at: 1 }),
          tasks: [],
        });
      }),
    );
    const user = userEvent.setup();
    renderApp(["/inbox"]);

    await screen.findByText("Buy stamps");
    await startSelecting(user, "Buy stamps");
    await user.click(await screen.findByRole("checkbox", { name: "Select Find the receipt" }));

    expect(await screen.findByText("2 selected")).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Dismiss selected" }));

    await waitFor(() => expect(processed.sort()).toEqual(["a", "c"]));
    expect(await screen.findByText("2 captures dismissed.")).toBeInTheDocument();
    // The action is what ends the mode: there is nothing left to pick for.
    expect(screen.queryByText("2 selected")).not.toBeInTheDocument();
  });

  it("runs an action on the held rows that can take it, and leaves the rest alone", async () => {
    matchViewport(true);
    rememberToken("test-token");
    const deleted: string[] = [];
    server.use(
      listOf([
        { id: "a", text: "Buy stamps" },
        { id: "b", text: "Call the bank" },
      ]),
      http.delete("*/v1/captures/:id", ({ params }) => {
        deleted.push(String(params.id));
        return new HttpResponse(null, { status: 204 });
      }),
    );
    const user = userEvent.setup();
    renderApp(["/inbox"]);

    await screen.findByText("Buy stamps");
    await startSelecting(user, "Buy stamps");
    await user.click(await screen.findByRole("button", { name: "Select all" }));

    expect(await screen.findByText("2 selected")).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Delete to trash" }));

    await waitFor(() => expect(deleted.sort()).toEqual(["a", "b"]));
    expect(await screen.findByText("2 captures moved to the trash.")).toBeInTheDocument();
  });
});
