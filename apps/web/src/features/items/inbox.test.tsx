import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { delay, HttpResponse, http } from "msw";
import { afterEach, describe, expect, it, vi } from "vitest";
import { rememberToken } from "@/lib/token";
import { matchViewport, renderApp } from "@/test/render";
import { itemDetail, itemFixture, itemList, server } from "@/test/server";

afterEach(() => vi.unstubAllGlobals());

const HOUR = 3_600_000;

function listOf(items: Parameters<typeof itemList>[0], next: string | null = null) {
  return http.get("*/v1/items", ({ request }) => {
    const view = new URL(request.url).searchParams.get("view") ?? "inbox";
    return HttpResponse.json(view === "inbox" ? itemList(items, next) : itemList([]));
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
      http.get("*/v1/items", () => {
        if (failing) {
          return HttpResponse.json(
            { title: "Server error", status: 500, detail: "The database is busy." },
            { status: 500 },
          );
        }
        return HttpResponse.json(itemList([{ id: "a", text: "Buy milk" }]));
      }),
    );
    renderApp(["/inbox"]);

    expect(
      await screen.findByText("The database is busy.", {}, { timeout: 5000 }),
    ).toBeInTheDocument();
    failing = false;
    await user.click(screen.getByRole("button", { name: "Try again" }));

    expect(await screen.findByText("Buy milk")).toBeInTheDocument();
  });

  it("loads the next page from the cursor and caps the count until then", async () => {
    matchViewport(true);
    const user = userEvent.setup();
    rememberToken("test-token");
    server.use(
      http.get("*/v1/items", ({ request }) => {
        const cursor = new URL(request.url).searchParams.get("cursor");
        return HttpResponse.json(
          cursor === null
            ? itemList([{ id: "a", text: "First page" }], "cursor-1")
            : itemList([{ id: "b", text: "Second page" }]),
        );
      }),
    );
    renderApp(["/inbox"]);

    const nav = screen.getByRole("navigation", { name: "Screens" });
    expect(await within(nav).findByRole("link", { name: "Inbox, 1+ unprocessed" })).toBeVisible();

    await user.click(await screen.findByRole("button", { name: "Load more" }));

    expect(await screen.findByText("Second page")).toBeInTheDocument();
    expect(within(nav).getByRole("link", { name: "Inbox, 2 unprocessed" })).toBeInTheDocument();
  });
});

describe("processing", () => {
  it("processes an item into a task with its next action", async () => {
    matchViewport(true);
    const user = userEvent.setup();
    rememberToken("test-token");
    const bodies: unknown[] = [];
    let items = [itemFixture({ id: "a", text: "Buy milk" })];
    server.use(
      http.get("*/v1/items", () => HttpResponse.json({ items, next_cursor: null })),
      http.post("*/v1/items/:id/process", async ({ request, params }) => {
        bodies.push(await request.json());
        items = [];
        return HttpResponse.json(itemDetail({ id: String(params.id), outcome: "task" }));
      }),
    );
    renderApp(["/inbox"]);

    await user.click(await screen.findByRole("button", { name: "Process" }));
    await user.type(await screen.findByLabelText("Next action"), "Walk to the corner shop");
    await user.click(screen.getByRole("button", { name: "Create task" }));

    await waitFor(() =>
      expect(bodies).toEqual([
        {
          outcome: "task",
          tasks: [{ title: "Buy milk", next_action: "Walk to the corner shop" }],
        },
      ]),
    );
    await waitFor(() => expect(screen.queryByText("Buy milk")).not.toBeInTheDocument());
    expect(await screen.findByText("Task created, in the backlog.")).toBeInTheDocument();
  });

  it("keeps an item as a reference from the row menu", async () => {
    matchViewport(true);
    const user = userEvent.setup();
    rememberToken("test-token");
    const bodies: unknown[] = [];
    let items = [itemFixture({ id: "a", text: "A good article" })];
    server.use(
      http.get("*/v1/items", ({ request }) => {
        const view = new URL(request.url).searchParams.get("view") ?? "inbox";
        return HttpResponse.json({ items: view === "inbox" ? items : [], next_cursor: null });
      }),
      http.post("*/v1/items/:id/process", async ({ request, params }) => {
        bodies.push(await request.json());
        items = [];
        return HttpResponse.json(itemDetail({ id: String(params.id), outcome: "reference" }));
      }),
    );
    renderApp(["/inbox"]);

    await user.click(await screen.findByRole("button", { name: "Item actions" }));
    await user.click(await screen.findByRole("menuitem", { name: "Keep as a reference" }));

    await waitFor(() => expect(bodies).toEqual([{ outcome: "reference" }]));
    expect(await screen.findByText("Kept as a reference, in the Archive.")).toBeInTheDocument();
  });

  it("puts the item back when the server rejects the processing", async () => {
    matchViewport(true);
    const user = userEvent.setup();
    rememberToken("test-token");
    server.use(
      listOf([{ id: "a", text: "Buy milk" }]),
      http.post("*/v1/items/:id/process", () =>
        HttpResponse.json(
          { title: "Unprocessable", status: 422, detail: "The title is blank." },
          { status: 422 },
        ),
      ),
    );
    renderApp(["/inbox"]);

    await user.click(await screen.findByRole("button", { name: "Process" }));
    await user.click(await screen.findByRole("button", { name: "Create task" }));

    expect(await screen.findByText("The title is blank.")).toBeInTheDocument();
    expect(within(await inboxList()).getByText("Buy milk")).toBeInTheDocument();
  });
});

describe("deleting", () => {
  it("offers an undo that restores the item with its deletion token", async () => {
    matchViewport(true);
    const user = userEvent.setup();
    rememberToken("test-token");
    const restored: unknown[] = [];
    let items = [itemFixture({ id: "a", text: "Buy milk" })];
    server.use(
      http.get("*/v1/items", () => HttpResponse.json({ items, next_cursor: null })),
      http.delete("*/v1/items/:id", () => {
        items = [];
        return new HttpResponse(null, { status: 204 });
      }),
      http.post("*/v1/items/:id/restore", async ({ request, params }) => {
        restored.push(await request.json());
        items = [itemFixture({ id: String(params.id), text: "Buy milk" })];
        return HttpResponse.json(itemFixture({ id: String(params.id) }));
      }),
    );
    renderApp(["/inbox"]);

    await user.click(await screen.findByRole("button", { name: "Item actions" }));
    await user.click(await screen.findByRole("menuitem", { name: "Delete" }));

    expect(await screen.findByText("Item deleted.")).toBeInTheDocument();
    await waitFor(() => expect(screen.queryByText("Buy milk")).not.toBeInTheDocument());

    await user.click(screen.getByRole("button", { name: "Undo" }));

    await waitFor(() => expect(restored).toEqual([{ deletion_token: "token-1" }]));
    expect(await screen.findByText("Buy milk")).toBeInTheDocument();
  });
});

describe("archive", () => {
  it("lists references and reopens one", async () => {
    matchViewport(true);
    const user = userEvent.setup();
    rememberToken("test-token");
    const reopened: string[] = [];
    server.use(
      http.get("*/v1/items", ({ request }) => {
        const view = new URL(request.url).searchParams.get("view") ?? "inbox";
        return HttpResponse.json(
          view === "archive"
            ? itemList([{ id: "a", text: "A good article", outcome: "reference", processed_at: 1 }])
            : itemList([]),
        );
      }),
      http.post("*/v1/items/:id/reopen", ({ params }) => {
        reopened.push(String(params.id));
        return HttpResponse.json(itemDetail({ id: String(params.id) }));
      }),
    );
    renderApp(["/inbox?view=archive"]);

    const list = await screen.findByRole("list", { name: "Archive" });
    expect(within(list).getByText("A good article")).toBeInTheDocument();
    expect(within(list).getByText("Reference")).toBeInTheDocument();

    await user.click(within(list).getByRole("button", { name: "Reopen" }));

    await waitFor(() => expect(reopened).toEqual(["a"]));
    expect(await screen.findByText("Reopened, and waiting to be processed.")).toBeInTheDocument();
  });
});

describe("item detail", () => {
  it("opens an item in a drawer on desktop", async () => {
    matchViewport(true);
    const user = userEvent.setup();
    rememberToken("test-token");
    server.use(
      listOf([{ id: "a", text: "Read https://example.com/post" }]),
      http.get("*/v1/items/:id", ({ params }) =>
        HttpResponse.json(
          itemDetail({
            id: String(params.id),
            text: "Read https://example.com/post",
            links: ["https://example.com/post"],
          }),
        ),
      ),
    );
    const { router } = renderApp(["/inbox"]);

    await user.click(within(await inboxList()).getByRole("link", { name: /Read https/ }));

    await waitFor(() => expect(router.state.location.search).toBe("?item=a"));
    const drawer = await screen.findByRole("dialog");
    expect(within(drawer).getByRole("link", { name: "https://example.com/post" })).toHaveAttribute(
      "href",
      "https://example.com/post",
    );
    await user.click(within(drawer).getByRole("button", { name: "Close" }));

    await waitFor(() => expect(router.state.location.search).toBe(""));
  });

  it("opens an item as a page on a phone", async () => {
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
    let items = [itemFixture({ id: "a", text: "Buy milk" })];
    server.use(
      http.get("*/v1/items", () => HttpResponse.json({ items, next_cursor: null })),
      http.get("*/v1/items/:id", ({ params }) =>
        HttpResponse.json(itemDetail({ id: String(params.id), text: "Buy milk" })),
      ),
      http.post("*/v1/items/:id/process", async ({ request, params }) => {
        bodies.push(await request.json());
        items = [];
        return HttpResponse.json(itemDetail({ id: String(params.id), outcome: "task" }));
      }),
    );
    const { router } = renderApp(["/inbox"]);

    await user.click(within(await inboxList()).getByRole("link", { name: /Buy milk/ }));
    const drawer = await screen.findByRole("dialog");
    await user.click(within(drawer).getByRole("button", { name: "Process" }));

    await user.type(await screen.findByLabelText("Next action"), "Walk to the shop");
    await user.click(screen.getByRole("button", { name: "Create task" }));

    await waitFor(() =>
      expect(bodies).toEqual([
        { outcome: "task", tasks: [{ title: "Buy milk", next_action: "Walk to the shop" }] },
      ]),
    );
    await waitFor(() => expect(router.state.location.search).toBe(""));
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
  });
});

describe("what the API will not do", () => {
  it("keeps a delete whose tombstone read fails, without offering an undo", async () => {
    matchViewport(true);
    const user = userEvent.setup();
    rememberToken("test-token");
    let items = [itemFixture({ id: "a", text: "Buy milk" })];
    server.use(
      http.get("*/v1/items", () => HttpResponse.json({ items, next_cursor: null })),
      http.delete("*/v1/items/:id", () => {
        items = [];
        return new HttpResponse(null, { status: 204 });
      }),
      http.get("*/v1/items/:id", () => HttpResponse.error()),
    );
    renderApp(["/inbox"]);

    await user.click(await screen.findByRole("button", { name: "Item actions" }));
    await user.click(await screen.findByRole("menuitem", { name: "Delete" }));

    expect(await screen.findByText("Item deleted. Undo is not available.")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Undo" })).not.toBeInTheDocument();
    await waitFor(() => expect(screen.queryByText("Buy milk")).not.toBeInTheDocument());
  });

  it("does not offer to reopen an item that became a task", async () => {
    matchViewport(true);
    rememberToken("test-token");
    server.use(
      http.get("*/v1/items/:id", ({ params }) =>
        HttpResponse.json(
          itemDetail({
            id: String(params.id),
            outcome: "task",
            processed_at: 1,
            tasks: [
              {
                id: "task-1",
                item_id: "a",
                title: "Buy milk",
                next_action: "Walk to the corner shop",
                trigger: null,
                deadline: null,
                planned_for: null,
                rank: null,
                status: "open",
                times_carried: 0,
                completed_at: null,
                deleted_at: null,
                deletion_token: null,
                created_at: 0,
                updated_at: 0,
              },
            ],
          }),
        ),
      ),
    );
    renderApp(["/inbox?item=a"]);

    const drawer = await screen.findByRole("dialog");
    expect(await within(drawer).findByText("Walk to the corner shop")).toBeInTheDocument();
    expect(within(drawer).queryByRole("button", { name: "Reopen" })).not.toBeInTheDocument();
    expect(within(drawer).queryByRole("button", { name: "Process" })).not.toBeInTheDocument();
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
  it("puts back only the item whose delete failed", async () => {
    matchViewport(true);
    const user = userEvent.setup();
    rememberToken("test-token");
    let items = [
      itemFixture({ id: "a", text: "Keep me" }),
      itemFixture({ id: "b", text: "File me away" }),
    ];
    let listed = 0;
    server.use(
      http.get("*/v1/items", async () => {
        listed += 1;
        if (listed > 1) {
          await delay(400);
        }
        return HttpResponse.json({ items, next_cursor: null });
      }),
      http.post("*/v1/items/:id/process", () => {
        items = items.filter((item) => item.id !== "b");
        return HttpResponse.json(itemDetail({ id: "b", outcome: "reference" }));
      }),
      http.delete("*/v1/items/:id", async () => {
        await delay(150);
        return HttpResponse.json(
          { title: "Conflict", status: 409, detail: "The item is in a session." },
          { status: 409 },
        );
      }),
    );
    renderApp(["/inbox"]);

    const list = await inboxList();
    const rowOf = (text: string) =>
      within(within(list).getByText(text).closest("li") as HTMLElement);

    await user.click(rowOf("Keep me").getByRole("button", { name: "Item actions" }));
    await user.click(await screen.findByRole("menuitem", { name: "Delete" }));

    await user.click(rowOf("File me away").getByRole("button", { name: "Item actions" }));
    await user.click(await screen.findByRole("menuitem", { name: "Keep as a reference" }));

    expect(await screen.findByText("The item is in a session.")).toBeInTheDocument();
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
      http.get("*/v1/items", ({ request }) => {
        const view = new URL(request.url).searchParams.get("view") ?? "inbox";
        return HttpResponse.json(
          view === "archive"
            ? itemList([{ id: "a", text: "A good article", outcome: "reference" }])
            : itemList([]),
        );
      }),
      http.post("*/v1/items/:id/reopen", async () => {
        reopens += 1;
        await delay(200);
        return HttpResponse.json(itemDetail({ id: "a" }));
      }),
    );
    renderApp(["/inbox?view=archive"]);

    const reopen = await screen.findByRole("button", { name: "Reopen" });
    await user.click(reopen);

    await waitFor(() => expect(reopen).toBeDisabled());
    await user.click(reopen);

    expect(await screen.findByText("Reopened, and waiting to be processed.")).toBeInTheDocument();
    expect(reopens).toBe(1);
  });
});
