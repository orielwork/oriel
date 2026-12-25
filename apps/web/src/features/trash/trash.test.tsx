import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { HttpResponse, http } from "msw";
import { afterEach, describe, expect, it, vi } from "vitest";
import { rememberToken } from "@/lib/token";
import { matchViewport, renderApp } from "@/test/render";
import { captureList, server, taskList } from "@/test/server";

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

const oneOfEach = trash(
  [{ id: "c1", text: "Buy stamps", deleted_at: 5, deletion_token: "tok-1" }],
  [{ id: "t1", title: "Ring the dentist", deleted_at: 5, deletion_token: "tok-2" }],
);

describe("the deleted view", () => {
  it("is reachable from the sidebar", async () => {
    matchViewport(true);
    rememberToken("test-token");
    server.use(...oneOfEach);
    const user = userEvent.setup();
    const { router } = renderApp(["/inbox"]);

    const nav = await screen.findByRole("navigation", { name: "Screens" });
    await user.click(within(nav).getByRole("link", { name: "Deleted" }));

    await waitFor(() => expect(router.state.location.search).toBe("?view=deleted"));
  });

  it("holds deleted captures and deleted tasks together", async () => {
    matchViewport(true);
    rememberToken("test-token");
    server.use(...oneOfEach);
    renderApp(["/inbox?view=deleted"]);

    // One view holding both kinds, which is what makes it the trash rather than two half-trashes.
    expect(await screen.findByText("Buy stamps")).toBeInTheDocument();
    expect(await screen.findByText("Ring the dentist")).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Captures" })).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Tasks" })).toBeInTheDocument();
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
    renderApp(["/inbox?view=deleted"]);

    await screen.findByText("Buy stamps");
    await user.click(screen.getByRole("button", { name: "Capture actions" }));

    // Deleting a row that is already deleted, or processing it, are not things the trash offers.
    expect(screen.queryByRole("menuitem", { name: "Delete" })).not.toBeInTheDocument();
    expect(screen.queryByRole("menuitem", { name: "Not relevant" })).not.toBeInTheDocument();
    expect(screen.getByRole("menuitem", { name: "Delete permanently" })).toBeInTheDocument();

    await user.click(screen.getByRole("menuitem", { name: "Restore" }));

    await waitFor(() => expect(restored).toEqual(["c1"]));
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
    renderApp(["/inbox?view=deleted"]);

    await screen.findByText("Ring the dentist");
    await user.click(screen.getByRole("button", { name: "Task actions" }));
    await user.click(screen.getByRole("menuitem", { name: "Restore" }));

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
    renderApp(["/inbox?view=deleted"]);

    await screen.findByText("Ring the dentist");
    await user.click(screen.getByRole("button", { name: "Task actions" }));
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
    renderApp(["/inbox?view=deleted"]);

    await screen.findByText("Ring the dentist");

    // A deleted task keeps the status it was deleted with, so nothing may read that status as
    // permission to work on it.
    expect(
      screen.queryByRole("button", { name: "Start a session on Ring the dentist" }),
    ).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Done" })).not.toBeInTheDocument();
  });

  it("says the trash is empty once, not once for each half", async () => {
    matchViewport(true);
    rememberToken("test-token");
    server.use(...trash([], []));
    renderApp(["/inbox?view=deleted"]);

    // Asserted on the combined panel's own words, because each list carries an empty state of its
    // own that says much the same thing while it is still settling.
    expect(
      await screen.findByText(
        "Deleted captures and tasks wait here, and can be put back at any time.",
      ),
    ).toBeInTheDocument();
    await waitFor(() => expect(screen.getAllByText("The trash is empty")).toHaveLength(1));
    expect(screen.queryByText("Nothing to process")).not.toBeInTheDocument();
    expect(
      screen.queryByText("Deleted tasks stay here until you remove them for good."),
    ).toBeNull();
  });

  it("reads the retention from the workspace rather than promising a sweep", async () => {
    matchViewport(true);
    rememberToken("test-token");
    server.use(...oneOfEach);
    renderApp(["/inbox?view=deleted"]);

    // The default workspace purges nothing, and must not be told that it does.
    expect(await screen.findByText(/Nothing here is removed on a timer/)).toBeInTheDocument();
  });
});
