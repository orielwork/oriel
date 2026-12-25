import { renderHook, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { delay, HttpResponse, http } from "msw";
import { afterEach, describe, expect, it, vi } from "vitest";
import { rememberToken } from "@/lib/token";
import { matchViewport, Providers, renderApp } from "@/test/render";
import { captureFixture, captureList, server, taskList } from "@/test/server";
import { useProcessCapture } from "./use-capture-actions";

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
    expect(rows[0]).toHaveTextContent("3 hours ago");

    const nav = screen.getByRole("navigation", { name: "Screens" });
    expect(within(nav).getByRole("link", { name: "Inbox, 2 unprocessed" })).toBeInTheDocument();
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

describe("inbox filter", () => {
  it("filters loaded captures by text and clears the filter", async () => {
    matchViewport(true);
    rememberToken("test-token");
    const user = userEvent.setup();
    server.use(
      listOf([
        { id: "a", text: "Buy milk", created_at: Date.now() - 2 * HOUR },
        { id: "b", text: "Call dentist", created_at: Date.now() - HOUR },
      ]),
    );
    const { router } = renderApp(["/inbox"]);

    await inboxList();
    const filter = screen.getByRole("textbox", { name: "Filter loaded rows" });
    await user.type(filter, "milk");

    expect(screen.getByText("Buy milk")).toBeInTheDocument();
    expect(screen.queryByText("Call dentist")).not.toBeInTheDocument();
    expect(screen.getByText("Filtering loaded rows")).toBeInTheDocument();

    await user.click(screen.getByText("Buy milk"));
    await waitFor(() => {
      expect(router.state.location.search).toContain("q=milk");
      expect(router.state.location.search).toContain("capture=a");
    });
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

    await user.click(await screen.findByRole("button", { name: "Process" }));
    await user.type(await screen.findByLabelText("First step"), "Walk to the corner shop");
    await user.click(screen.getByRole("button", { name: "Create task" }));

    await waitFor(() =>
      expect(bodies).toEqual([
        { tasks: [{ title: "Buy milk", first_step: "Walk to the corner shop" }] },
      ]),
    );
    await waitFor(() => expect(screen.queryByText("Buy milk")).not.toBeInTheDocument());
    expect(await screen.findByText("Task created, in the backlog.")).toBeInTheDocument();
  });

  it("pre-fills the title from the first line and the description from the rest", async () => {
    matchViewport(true);
    const user = userEvent.setup();
    rememberToken("test-token");
    const bodies: unknown[] = [];
    server.use(
      listOf([{ id: "a", text: "Fix the tap\nIt drips overnight, worse when cold" }]),
      http.post("*/v1/captures/:id/process", async ({ request, params }) => {
        bodies.push(await request.json());
        return HttpResponse.json({
          capture: captureFixture({ id: String(params.id), processed_at: 1 }),
          tasks: [],
        });
      }),
    );
    renderApp(["/inbox"]);

    await user.click(await screen.findByRole("button", { name: "Process" }));

    expect(await screen.findByLabelText("Task")).toHaveValue("Fix the tap");
    expect(screen.getByLabelText("Description")).toHaveValue("It drips overnight, worse when cold");

    await user.type(screen.getByLabelText("First step"), "Find the stopcock");
    await user.click(screen.getByRole("button", { name: "Create task" }));

    await waitFor(() =>
      expect(bodies).toEqual([
        {
          tasks: [
            {
              title: "Fix the tap",
              description: "It drips overnight, worse when cold",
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

    await user.click(await screen.findByRole("button", { name: "Process" }));
    await user.click(screen.getByLabelText("Create more"));
    await user.type(screen.getByLabelText("First step"), "Clear the counter");
    await user.click(screen.getByRole("button", { name: "Save and add another" }));

    await user.click(screen.getByLabelText("Create more"));
    await user.click(screen.getByRole("button", { name: "Create task" }));

    await waitFor(() =>
      expect(bodies).toEqual([
        { tasks: [{ title: "Sort the kitchen", first_step: "Clear the counter" }] },
      ]),
    );
  });

  it("will not dismiss a capture while tasks are held, or drop a half-written one", async () => {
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

    await user.click(await screen.findByRole("button", { name: "Process" }));
    await user.click(screen.getByLabelText("Create more"));
    await user.type(screen.getByLabelText("First step"), "Clear the counter");
    await user.click(screen.getByRole("button", { name: "Save and add another" }));

    // Dismissing creates nothing, so it must not quietly throw the held task away.
    expect(screen.getByRole("button", { name: "Not relevant" })).toBeDisabled();

    // A step typed without a title is a task being written, not an empty form to submit past.
    await user.type(screen.getByLabelText("First step"), "Empty the freezer");
    await user.click(screen.getByLabelText("Create more"));
    expect(screen.getByRole("button", { name: "Create task" })).toBeDisabled();
    expect(bodies).toEqual([]);
  });

  it("adds a capture to a task chosen from the picker, newest first and filterable", async () => {
    matchViewport(true);
    const user = userEvent.setup();
    rememberToken("test-token");
    const bodies: unknown[] = [];
    server.use(
      listOf([{ id: "a", text: "Also mention the broken tap" }]),
      http.get("*/v1/tasks", ({ request }) => {
        const view = new URL(request.url).searchParams.get("view");
        return HttpResponse.json(
          view === "planned"
            ? taskList([{ id: "t-old", title: "Reply to the landlord", created_at: 1 }])
            : taskList([{ id: "t-new", title: "Book the dentist", created_at: 2 }]),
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

    await user.click(await screen.findByRole("button", { name: "Process" }));
    await user.click(screen.getByRole("button", { name: "Add to a task" }));

    const listed = within(await screen.findByRole("list", { name: "Tasks" })).getAllByRole(
      "listitem",
    );
    expect(listed).toHaveLength(2);
    expect(listed[0]).toHaveTextContent("Book the dentist");
    expect(listed[1]).toHaveTextContent("Reply to the landlord");

    await user.type(screen.getByLabelText("Add to a task"), "landlord");
    const narrowed = within(screen.getByRole("list", { name: "Tasks" })).getAllByRole("listitem");
    expect(narrowed).toHaveLength(1);

    await user.click(screen.getByRole("button", { name: "Reply to the landlord" }));

    // The capture's full text is offered for the user to keep or trim, never appended silently.
    const written = await screen.findByLabelText("Reply to the landlord");
    expect(written).toHaveValue("Also mention the broken tap");
    await user.clear(written);
    await user.type(written, "The tap drips");
    await user.click(screen.getByRole("button", { name: "Add to task" }));

    await waitFor(() =>
      expect(bodies).toEqual([{ task_id: "t-old", description: "The tap drips" }]),
    );
    expect(await screen.findByText("Added to the task.")).toBeInTheDocument();
  });

  it("says so when there is no open task to add to", async () => {
    matchViewport(true);
    const user = userEvent.setup();
    rememberToken("test-token");
    server.use(listOf([{ id: "a", text: "Also mention the broken tap" }]));
    renderApp(["/inbox"]);

    await user.click(await screen.findByRole("button", { name: "Process" }));
    await user.click(screen.getByRole("button", { name: "Add to a task" }));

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

    await user.click(await screen.findByRole("button", { name: "Process" }));
    await user.click(screen.getByLabelText("Create more"));
    await user.type(screen.getByLabelText("First step"), "Clear the counter");
    await user.click(screen.getByRole("button", { name: "Save and add another" }));

    // The first task is held, not sent, because a capture is only processed once.
    expect(bodies).toEqual([]);
    const held = within(screen.getByRole("list", { name: "Tasks to create" })).getAllByRole(
      "listitem",
    );
    expect(held).toHaveLength(1);
    expect(held[0]).toHaveTextContent("Sort the kitchen");

    await user.type(screen.getByLabelText("Task"), "Defrost the freezer");
    await user.type(screen.getByLabelText("First step"), "Empty it");
    await user.click(screen.getByLabelText("Create more"));
    await user.click(screen.getByRole("button", { name: "Create 2 tasks" }));

    await waitFor(() => expect(bodies).toHaveLength(1));
    expect(bodies[0]).toEqual({
      tasks: [
        { title: "Sort the kitchen", first_step: "Clear the counter" },
        { title: "Defrost the freezer", first_step: "Empty it" },
      ],
    });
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

    await user.click(await screen.findByRole("button", { name: "Process" }));
    await user.type(await screen.findByLabelText("First step"), "Send the reply");
    await user.click(screen.getByLabelText("Already done"));
    await user.click(screen.getByRole("button", { name: "Record it" }));

    await waitFor(() =>
      expect(bodies).toEqual([
        {
          tasks: [
            { title: "Reply to the landlord", first_step: "Send the reply", already_done: true },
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

    await user.click(await screen.findByRole("button", { name: "Process" }));
    expect(screen.getByRole("button", { name: "Create task" })).toBeDisabled();

    await user.click(screen.getByLabelText("Already done"));

    const record = screen.getByRole("button", { name: "Record it" });
    expect(record).toBeEnabled();
    await user.click(record);

    await waitFor(() =>
      expect(bodies).toEqual([{ tasks: [{ title: "Took the bins out", already_done: true }] }]),
    );
    expect(await screen.findByText("Recorded as done.")).toBeInTheDocument();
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

    await user.click(await screen.findByRole("button", { name: "Capture actions" }));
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

    await user.click(await screen.findByRole("button", { name: "Process" }));
    await user.type(await screen.findByLabelText("First step"), "Walk to the shop");
    await user.click(await screen.findByRole("button", { name: "Create task" }));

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
      id: "a",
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

    await user.click(await screen.findByRole("button", { name: "Capture actions" }));
    await user.click(await screen.findByRole("menuitem", { name: "Delete" }));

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
    expect(rows[0]).toHaveTextContent("Processed 1 hour ago");
    expect(rows[1]).toHaveTextContent("Dealt with earlier");
    expect(rows[1]).toHaveTextContent("Processed 4 hours ago");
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
    expect(within(list).getByText("Processed 2 hours ago")).toBeInTheDocument();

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
    const drawer = await screen.findByRole("dialog");
    expect(within(drawer).getByRole("link", { name: "https://example.com/post" })).toHaveAttribute(
      "href",
      "https://example.com/post",
    );
    await user.click(within(drawer).getByRole("button", { name: "Close" }));

    await waitFor(() => expect(router.state.location.search).toBe(""));
  });

  it("opens a capture as a page on a phone", async () => {
    matchViewport(false);
    const user = userEvent.setup();
    rememberToken("test-token");
    server.use(listOf([{ id: "a", text: "Buy milk" }]));
    renderApp(["/inbox"]);

    await user.click(within(await inboxList()).getByRole("link", { name: /Buy milk/ }));

    const main = screen.getByRole("main");
    expect(await within(main).findByRole("link", { name: "Inbox" })).toBeInTheDocument();
    expect(screen.queryByRole("list", { name: "Inbox" })).not.toBeInTheDocument();
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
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
    const drawer = await screen.findByRole("dialog");
    await user.click(within(drawer).getByRole("button", { name: "Process" }));

    await user.type(await screen.findByLabelText("First step"), "Walk to the shop");
    await user.click(screen.getByRole("button", { name: "Create task" }));

    await waitFor(() =>
      expect(bodies).toEqual([{ tasks: [{ title: "Buy milk", first_step: "Walk to the shop" }] }]),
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

    await user.click(await screen.findByRole("button", { name: "Capture actions" }));
    await user.click(await screen.findByRole("menuitem", { name: "Delete permanently" }));

    // Nothing has gone yet: the question is the only thing standing in front of the data.
    expect(removed).toEqual([]);
    const dialog = await screen.findByRole("alertdialog");
    expect(within(dialog).getByText("A password I pasted")).toBeInTheDocument();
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

    await user.click(await screen.findByRole("button", { name: "Capture actions" }));
    await user.click(await screen.findByRole("menuitem", { name: "Delete permanently" }));
    const dialog = await screen.findByRole("alertdialog");
    await user.click(within(dialog).getByRole("button", { name: "Cancel" }));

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
    const drawer = await screen.findByRole("dialog");
    await user.click(within(drawer).getByRole("button", { name: "Delete permanently" }));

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

    await user.click(await screen.findByRole("button", { name: "Capture actions" }));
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

    const drawer = await screen.findByRole("dialog");
    expect(await within(drawer).findByRole("button", { name: "Reopen" })).toBeInTheDocument();
    expect(within(drawer).queryByRole("button", { name: "Process" })).not.toBeInTheDocument();
    expect(within(drawer).queryByText("Tasks")).not.toBeInTheDocument();
  });

  it("gives focus back to the row when the drawer closes", async () => {
    matchViewport(true);
    const user = userEvent.setup();
    rememberToken("test-token");
    server.use(listOf([{ id: "a", text: "Buy milk" }]));
    renderApp(["/inbox"]);

    const row = within(await inboxList()).getByRole("link", { name: /Buy milk/ });
    await user.click(row);
    await screen.findByRole("dialog");

    await user.keyboard("{Escape}");

    await waitFor(() => expect(row).toHaveFocus());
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

    await user.click(rowOf("Keep me").getByRole("button", { name: "Capture actions" }));
    await user.click(await screen.findByRole("menuitem", { name: "Delete" }));

    await user.click(rowOf("File me away").getByRole("button", { name: "Capture actions" }));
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
