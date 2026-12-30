import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { HttpResponse, http } from "msw";
import { afterEach, describe, expect, it, vi } from "vitest";
import { rememberToken } from "@/lib/token";
import { matchViewport, renderApp } from "@/test/render";
import { captureFixture, captureList, server, taskFixture, taskList } from "@/test/server";

afterEach(() => vi.unstubAllGlobals());

function trash(captures: Parameters<typeof captureList>[0], tasks: Parameters<typeof taskList>[0]) {
  return [
    http.get("*/v1/captures", ({ request }) => {
      const view = new URL(request.url).searchParams.get("view");
      return HttpResponse.json(captureList(view === "deleted" ? captures : []));
    }),
    http.get("*/v1/tasks", ({ request }) => {
      const view = new URL(request.url).searchParams.get("view");
      return HttpResponse.json(taskList(view === "deleted" ? tasks : []));
    }),
  ];
}

// Nothing is ticked until the mode starts, and the row's own menu is the door into it. A row
// carries two triggers under that name: the visible ellipsis and the invisible point the
// right-click menu hangs off, and the first is the one a pointer reaches.
async function startSelecting(
  user: ReturnType<typeof userEvent.setup>,
  label: string,
  actions: string,
) {
  const row = screen.getByText(label).closest("li") as HTMLElement;
  await user.click(within(row).getAllByRole("button", { name: actions })[0] as HTMLElement);
  await user.click(await screen.findByRole("menuitem", { name: "Select" }));
}

const oneOfEach = trash(
  [{ id: "c1", text: "Buy stamps", deleted_at: 5, deletion_token: "tok-1" }],
  [{ id: "t1", title: "Ring the dentist", deleted_at: 5, deletion_token: "tok-2" }],
);

describe("the deleted screen", () => {
  it("is reachable from the sidebar", async () => {
    matchViewport(true);
    rememberToken("test-token");
    server.use(...oneOfEach);
    const user = userEvent.setup();
    const { router } = renderApp(["/inbox"]);

    const nav = await screen.findByRole("navigation", { name: "Screens" });
    await user.click(within(nav).getByRole("link", { name: "Deleted" }));

    await waitFor(() => expect(router.state.location.pathname).toBe("/trash"));
  });

  it("splits the two kinds into views rather than stacking them in one scroll", async () => {
    matchViewport(true);
    rememberToken("test-token");
    server.use(...oneOfEach);
    const user = userEvent.setup();
    const { router } = renderApp(["/trash"]);

    // Captures is the first view, so the trash opens on it and the tasks stay behind their tab.
    expect(await screen.findByText("Buy stamps")).toBeInTheDocument();
    expect(screen.queryByText("Ring the dentist")).not.toBeInTheDocument();

    await user.click(screen.getByRole("link", { name: "Tasks" }));

    await waitFor(() => expect(router.state.location.search).toBe("?view=tasks"));
    expect(await screen.findByText("Ring the dentist")).toBeInTheDocument();
    expect(screen.queryByText("Buy stamps")).not.toBeInTheDocument();
  });

  it("previews a deleted capture on the trash screen rather than sending it to the Inbox", async () => {
    matchViewport(true);
    rememberToken("test-token");
    const asked: (string | null)[] = [];
    server.use(
      ...oneOfEach,
      http.get("*/v1/captures/:id", ({ request, params }) => {
        const deleted = new URL(request.url).searchParams.get("deleted");
        asked.push(deleted);
        // The API hides a tombstone from a request that did not ask for one.
        if (deleted !== "true") {
          return HttpResponse.json(
            { title: "Not found", status: 404, detail: "The capture does not exist" },
            { status: 404 },
          );
        }
        return HttpResponse.json(
          captureFixture({ id: String(params.id), text: "Buy stamps", deleted_at: 5 }),
        );
      }),
    );
    const user = userEvent.setup();
    const { router } = renderApp(["/trash"]);

    await user.click(await screen.findByRole("link", { name: /Buy stamps/ }));

    // The row stays on the trash screen: the Inbox answers for what is live.
    await waitFor(() => expect(router.state.location.pathname).toBe("/trash"));
    expect(router.state.location.search).toBe("?item=c1");
    await waitFor(() => expect(asked).toContain("true"));
    expect(asked).not.toContain(null);

    const panel = await screen.findByRole("region", { name: "Details" });
    expect(within(panel).getByRole("button", { name: "Restore" })).toBeInTheDocument();
    await user.click(within(panel).getByRole("button", { name: "More actions" }));
    expect(await screen.findByRole("menuitem", { name: "Delete permanently" })).toBeInTheDocument();
    expect(screen.queryByRole("menuitem", { name: "Delete to trash" })).not.toBeInTheDocument();
  });

  it("previews a deleted task in the same pane, asking for its tombstone", async () => {
    matchViewport(true);
    rememberToken("test-token");
    const asked: (string | null)[] = [];
    server.use(
      ...oneOfEach,
      http.get("*/v1/tasks/:id", ({ request, params }) => {
        const deleted = new URL(request.url).searchParams.get("deleted");
        asked.push(deleted);
        if (deleted !== "true") {
          return HttpResponse.json(
            { title: "Not found", status: 404, detail: "The task does not exist" },
            { status: 404 },
          );
        }
        return HttpResponse.json(
          taskFixture({
            id: String(params.id),
            title: "Ring the dentist",
            description: "Ask about the referral",
            deleted_at: 5,
          }),
        );
      }),
    );
    const user = userEvent.setup();
    const { router } = renderApp(["/trash?view=tasks"]);

    await user.click(await screen.findByRole("link", { name: /Ring the dentist/ }));

    await waitFor(() => expect(router.state.location.pathname).toBe("/trash"));
    await waitFor(() => expect(asked).toContain("true"));
    expect(asked).not.toContain(null);

    const panel = await screen.findByRole("region", { name: "Details" });
    expect(await within(panel).findByText("Ask about the referral")).toBeInTheDocument();
    expect(within(panel).getByRole("button", { name: "Restore" })).toBeInTheDocument();
  });

  it("offers a capture in the trash restoring, and not deleting it again", async () => {
    matchViewport(true);
    rememberToken("test-token");
    const restored: string[] = [];
    server.use(
      ...oneOfEach,
      http.post("*/v1/captures/:id/restore", ({ params }) => {
        restored.push(String(params.id));
        return HttpResponse.json({});
      }),
    );
    const user = userEvent.setup();
    renderApp(["/trash"]);

    await screen.findByText("Buy stamps");

    // Asserted before the menu opens: an open dropdown marks the rest of the page aria-hidden, so
    // a role query would find no row buttons either way and prove nothing.
    expect(screen.queryByRole("button", { name: "Process" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Reopen" })).not.toBeInTheDocument();

    await user.pointer({
      target: screen.getByRole("link", { name: /Buy stamps/ }),
      keys: "[MouseRight]",
    });

    // Deleting a row that is already deleted, or processing it, are not things the trash offers.
    expect(screen.queryByRole("menuitem", { name: "Delete to trash" })).not.toBeInTheDocument();
    expect(screen.queryByRole("menuitem", { name: "Not relevant" })).not.toBeInTheDocument();
    expect(screen.getByRole("menuitem", { name: "Delete permanently" })).toBeInTheDocument();

    await user.click(screen.getByRole("menuitem", { name: "Restore" }));

    await waitFor(() => expect(restored).toEqual(["c1"]));
  });

  it("selects several captures and restores them together", async () => {
    matchViewport(true);
    rememberToken("test-token");
    const restored: string[] = [];
    server.use(
      ...trash(
        [
          { id: "c1", text: "Buy stamps", deleted_at: 5 },
          { id: "c2", text: "Call the bank", deleted_at: 6 },
          { id: "c3", text: "Find the receipt", deleted_at: 7 },
        ],
        [],
      ),
      http.post("*/v1/captures/:id/restore", ({ params }) => {
        restored.push(String(params.id));
        return HttpResponse.json({});
      }),
    );
    const user = userEvent.setup();
    renderApp(["/trash"]);

    await screen.findByText("Buy stamps");
    await startSelecting(user, "Buy stamps", "Capture actions");
    await user.click(await screen.findByRole("checkbox", { name: "Select Find the receipt" }));

    expect(await screen.findByText("2 selected")).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Restore selected" }));

    await waitFor(() => expect(restored.sort()).toEqual(["c1", "c3"]));
    expect(await screen.findByText("2 captures restored.")).toBeInTheDocument();
  });

  it("selects several tasks and deletes them for good, after asking", async () => {
    matchViewport(true);
    rememberToken("test-token");
    const gone: string[] = [];
    server.use(
      ...trash(
        [],
        [
          { id: "t1", title: "Ring the dentist", deleted_at: 5 },
          { id: "t2", title: "Book the train", deleted_at: 6 },
        ],
      ),
      http.delete("*/v1/tasks/:id/permanent", ({ params }) => {
        gone.push(String(params.id));
        return new HttpResponse(null, { status: 204 });
      }),
    );
    const user = userEvent.setup();
    renderApp(["/trash?view=tasks"]);

    await screen.findByText("Ring the dentist");
    // The tasks view spends its status slot on the box, which is where the capture row puts its
    // own, so the two views of the trash stay one geometry.
    await startSelecting(user, "Ring the dentist", "Task actions");
    await user.click(await screen.findByRole("checkbox", { name: "Select Book the train" }));

    expect(await screen.findByText("2 selected")).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Delete permanently" }));
    const dialog = await screen.findByRole("alertdialog");
    expect(within(dialog).getByText(/steps and any sessions they recorded/)).toBeInTheDocument();
    expect(gone).toEqual([]);

    await user.click(within(dialog).getByRole("button", { name: "Delete permanently" }));

    await waitFor(() => expect(gone.sort()).toEqual(["t1", "t2"]));
  });

  it("holds every row at once, and lets the selection go", async () => {
    matchViewport(true);
    rememberToken("test-token");
    server.use(
      ...trash(
        [
          { id: "c1", text: "Buy stamps", deleted_at: 5 },
          { id: "c2", text: "Call the bank", deleted_at: 6 },
        ],
        [],
      ),
    );
    const user = userEvent.setup();
    renderApp(["/trash"]);

    await screen.findByText("Buy stamps");
    await startSelecting(user, "Buy stamps", "Capture actions");
    await user.click(await screen.findByRole("button", { name: "Select all" }));

    expect(await screen.findByText("2 selected")).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Invert" }));

    // The mode is its own state, so inverting a full selection empties it and leaves the bar
    // standing: a column of boxes that vanished under the pointer would be the worse answer.
    expect(await screen.findByText("0 selected")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Select all" })).toBeInTheDocument();

    // Leaving the mode is what puts the view tabs back.
    await user.click(screen.getByRole("button", { name: "Clear selection" }));
    await waitFor(() =>
      expect(screen.queryByRole("button", { name: "Select all" })).not.toBeInTheDocument(),
    );
    expect(screen.getByRole("link", { name: "Tasks" })).toBeInTheDocument();
  });

  it("drops a selection made in one view rather than carrying it into the other", async () => {
    matchViewport(true);
    rememberToken("test-token");
    server.use(...oneOfEach);
    const user = userEvent.setup();
    renderApp(["/trash"]);

    await screen.findByText("Buy stamps");
    await startSelecting(user, "Buy stamps", "Capture actions");
    expect(await screen.findByText("1 selected")).toBeInTheDocument();

    // The tab row carries the bar while rows are held, so the tabs come back with the reset.
    await user.click(screen.getByRole("button", { name: "Clear selection" }));
    await user.click(await screen.findByRole("link", { name: "Tasks" }));

    await screen.findByText("Ring the dentist");
    // An id means one thing in one view, so nothing arrives here already held.
    expect(screen.queryByText("1 selected")).not.toBeInTheDocument();
  });

  it("restores a task without being given a token", async () => {
    matchViewport(true);
    rememberToken("test-token");
    const bodies: unknown[] = [];
    server.use(
      ...oneOfEach,
      http.post("*/v1/tasks/:id/restore", async ({ request }) => {
        bodies.push(await request.text());
        return HttpResponse.json({});
      }),
    );
    const user = userEvent.setup();
    renderApp(["/trash?view=tasks"]);

    await screen.findByText("Ring the dentist");
    await user.click(screen.getByRole("button", { name: "Restore Ring the dentist" }));

    // Picking a row identifies the record, so the restore carries no token.
    await waitFor(() => expect(bodies).toEqual([""]));
  });

  it("asks before removing a task for good, and names what goes with it", async () => {
    matchViewport(true);
    rememberToken("test-token");
    const gone: string[] = [];
    server.use(
      ...oneOfEach,
      http.delete("*/v1/tasks/:id/permanent", ({ params }) => {
        gone.push(String(params.id));
        return new HttpResponse(null, { status: 204 });
      }),
    );
    const user = userEvent.setup();
    renderApp(["/trash?view=tasks"]);

    await screen.findByText("Ring the dentist");
    // A row carries two triggers under that name: the visible ellipsis and the invisible point
    // the right-click menu hangs off. The first is the one a pointer reaches.
    await user.click(screen.getAllByRole("button", { name: "Task actions" })[0] as HTMLElement);
    await user.click(screen.getByRole("menuitem", { name: "Delete permanently" }));

    const dialog = await screen.findByRole("alertdialog");
    expect(within(dialog).getByText(/steps and any sessions it recorded/)).toBeInTheDocument();
    expect(gone).toEqual([]);

    await user.click(within(dialog).getByRole("button", { name: "Delete permanently" }));

    await waitFor(() => expect(gone).toEqual(["t1"]));
  });

  it("offers a deleted task none of the actions a live one has", async () => {
    matchViewport(true);
    rememberToken("test-token");
    server.use(
      ...trash([], [{ id: "t1", title: "Ring the dentist", status: "open", deleted_at: 5 }]),
    );
    renderApp(["/trash?view=tasks"]);

    await screen.findByText("Ring the dentist");

    // A deleted task keeps the status it was deleted with, so nothing may read that status as
    // permission to work on it.
    expect(
      screen.queryByRole("button", { name: "Start a session on Ring the dentist" }),
    ).not.toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: "Complete Ring the dentist" }),
    ).not.toBeInTheDocument();
  });

  it("takes a restored task out of the trash before the request answers", async () => {
    matchViewport(true);
    rememberToken("test-token");
    let release: (() => void) | undefined;
    const held = new Promise<void>((resolve) => {
      release = resolve;
    });
    server.use(
      ...oneOfEach,
      http.post("*/v1/tasks/:id/restore", async () => {
        await held;
        return HttpResponse.json({});
      }),
    );
    const user = userEvent.setup();
    renderApp(["/trash?view=tasks"]);

    await screen.findByText("Ring the dentist");
    await user.click(screen.getByRole("button", { name: "Restore Ring the dentist" }));

    // The list it is leaving is the only place the action is visible, so the row goes at once
    // rather than sitting there looking untouched until the request lands.
    await waitFor(() => expect(screen.queryByText("Ring the dentist")).not.toBeInTheDocument());
    release?.();
  });

  it("puts a task back when the restore is refused", async () => {
    matchViewport(true);
    rememberToken("test-token");
    server.use(
      ...oneOfEach,
      http.post("*/v1/tasks/:id/restore", () =>
        HttpResponse.json(
          { title: "Conflict", status: 409, detail: "The task is not deleted." },
          { status: 409 },
        ),
      ),
    );
    const user = userEvent.setup();
    renderApp(["/trash?view=tasks"]);

    await screen.findByText("Ring the dentist");
    await user.click(screen.getByRole("button", { name: "Restore Ring the dentist" }));

    expect(await screen.findByText("The task is not deleted.")).toBeInTheDocument();
    await waitFor(() => expect(screen.getByText("Ring the dentist")).toBeInTheDocument());
  });

  it("empties the whole trash in one request, after asking", async () => {
    matchViewport(true);
    rememberToken("test-token");
    let calls = 0;
    server.use(
      ...oneOfEach,
      http.post("*/v1/trash/empty", () => {
        calls += 1;
        return HttpResponse.json({ captures: 1, tasks: 1, sessions: 0 });
      }),
    );
    const user = userEvent.setup();
    renderApp(["/trash"]);

    await screen.findByText("Buy stamps");
    await user.click(screen.getByRole("button", { name: "Deleted actions" }));
    await user.click(screen.getByRole("menuitem", { name: "Empty trash" }));

    const dialog = await screen.findByRole("alertdialog");
    expect(within(dialog).getByText(/no undo/)).toBeInTheDocument();
    expect(calls).toBe(0);

    await user.click(within(dialog).getByRole("button", { name: "Empty trash" }));

    // One bounded request the server owns, not one per row.
    await waitFor(() => expect(calls).toBe(1));
    expect(await screen.findByText("1 capture and 1 task deleted for good.")).toBeInTheDocument();
  });

  it("says nothing went when the trash was already empty", async () => {
    matchViewport(true);
    rememberToken("test-token");
    server.use(
      ...trash([], []),
      http.post("*/v1/trash/empty", () =>
        HttpResponse.json({ captures: 0, tasks: 0, sessions: 0 }),
      ),
    );
    const user = userEvent.setup();
    renderApp(["/trash"]);

    await screen.findByText("The trash is empty");
    await user.click(screen.getByRole("button", { name: "Deleted actions" }));
    await user.click(screen.getByRole("menuitem", { name: "Empty trash" }));
    const dialog = await screen.findByRole("alertdialog");
    await user.click(within(dialog).getByRole("button", { name: "Empty trash" }));

    expect(await screen.findByText("The trash was already empty.")).toBeInTheDocument();
  });

  it("reads the retention from the workspace rather than promising a sweep", async () => {
    matchViewport(true);
    rememberToken("test-token");
    server.use(...oneOfEach);
    renderApp(["/trash"]);

    // The default workspace purges nothing, and must not be told that it does.
    expect(await screen.findByText(/Nothing here is removed on a timer/)).toBeInTheDocument();
  });

  it("lets the retention notice be dismissed, and remembers that it was", async () => {
    matchViewport(true);
    const user = userEvent.setup();
    rememberToken("test-token");
    server.use(...trash([], []));
    const { unmount } = renderApp(["/trash"]);

    expect(await screen.findByText(/Nothing here is removed on a timer/)).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Dismiss retention notice" }));
    expect(screen.queryByText(/Nothing here is removed on a timer/)).not.toBeInTheDocument();

    // A notice that explains how a screen works is read once and is noise every time after.
    unmount();
    renderApp(["/trash"]);
    await screen.findByText("The trash is empty");
    expect(screen.queryByText(/Nothing here is removed on a timer/)).not.toBeInTheDocument();
  });

  it("keeps the retention in view once the last record has gone", async () => {
    matchViewport(true);
    rememberToken("test-token");
    server.use(...trash([], []));
    renderApp(["/trash"]);

    // What happens to the next thing deleted is worth knowing when there is nothing here yet.
    expect(await screen.findByText(/Nothing here is removed on a timer/)).toBeInTheDocument();
  });
});
