import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { HttpResponse, http } from "msw";
import { afterEach, describe, expect, it, vi } from "vitest";
import { rememberToken } from "@/lib/token";
import { matchViewport, renderApp } from "@/test/render";
import { server, taskFixture, taskList } from "@/test/server";

afterEach(() => vi.unstubAllGlobals());

function listOf(byView: Record<string, Parameters<typeof taskList>[0]>) {
  return http.get("*/v1/tasks", ({ request }) => {
    const view = new URL(request.url).searchParams.get("view") ?? "planned";
    return HttpResponse.json(taskList(byView[view] ?? []));
  });
}

describe("the Tasks screen", () => {
  it("lists today in the order the server returns, with the cue and not the next action", async () => {
    matchViewport(true);
    rememberToken("test-token");
    server.use(
      listOf({
        planned: [
          {
            id: "t1",
            title: "First by rank",
            rank: "a0",
            next_action: "Open the letter",
            trigger: "I sit down with coffee",
          },
          { id: "t2", title: "Second by rank", rank: "a1", next_action: "Ring the office" },
        ],
      }),
    );
    renderApp(["/tasks"]);

    const rows = within(await screen.findByRole("list", { name: "Planned" })).getAllByRole(
      "listitem",
    );
    expect(rows).toHaveLength(2);
    expect(rows[0]).toHaveTextContent("First by rank");
    // A list is read for when each thing starts; the next action only repeated the first step.
    // The cue is shown as the user wrote it: a prefix here read as part of their own sentence.
    expect(rows[0]).toHaveTextContent("I sit down with coffee");
    expect(rows[0]).not.toHaveTextContent("When I sit down with coffee");
    expect(rows[0]).not.toHaveTextContent("Open the letter");
    expect(rows[1]).toHaveTextContent("Second by rank");
    expect(rows[1]).not.toHaveTextContent("Ring the office");

    // Only Inbox may carry a count, so Tasks must not grow one.
    const nav = screen.getByRole("navigation", { name: "Screens" });
    expect(within(nav).getByRole("link", { name: "Planned" })).toBeInTheDocument();
  });

  it("reads each view from its own query, drafts included", async () => {
    matchViewport(true);
    const user = userEvent.setup();
    rememberToken("test-token");
    const views: string[] = [];
    server.use(
      http.get("*/v1/tasks", ({ request }) => {
        const view = new URL(request.url).searchParams.get("view") ?? "planned";
        views.push(view);
        return HttpResponse.json(
          taskList(
            view === "drafts"
              ? [
                  {
                    id: "d1",
                    title: "Half an idea",
                    status: "draft",
                    created_at: Date.now() - 2 * 86_400_000,
                  },
                ]
              : [],
          ),
        );
      }),
    );
    renderApp(["/tasks"]);

    await waitFor(() => expect(views).toContain("planned"));
    const nav = await screen.findByRole("navigation", { name: "Screens" });
    await user.click(within(nav).getByRole("link", { name: /Drafts/ }));

    const rows = within(await screen.findByRole("list", { name: "Drafts" })).getAllByRole(
      "listitem",
    );
    expect(rows[0]).toHaveTextContent("Half an idea");
    // The view is what says these are drafts, so the row spends its one slot on when this one
    // was written rather than repeating the word.
    expect(rows[0]).toHaveTextContent("2d ago");
    expect(rows[0]).not.toHaveTextContent("Unfinished");
    expect(views).toContain("drafts");
  });

  it("names a deadline inside a day and marks it, and dates anything further out", async () => {
    matchViewport(true);
    rememberToken("test-token");
    server.use(
      listOf({
        planned: [
          { id: "t1", title: "Due today", rank: "a0", deadline: "2026-12-19" },
          { id: "t2", title: "Due tomorrow", rank: "a1", deadline: "2026-12-20" },
          { id: "t3", title: "Due later", rank: "a2", deadline: "2027-01-15" },
        ],
      }),
    );
    renderApp(["/tasks"]);

    const rows = within(await screen.findByRole("list", { name: "Planned" })).getAllByRole(
      "listitem",
    );
    // Inside a day is the one case a deadline stops being a fact and starts being news.
    expect(rows[0]).toHaveTextContent("Today");
    expect(rows[1]).toHaveTextContent("Tomorrow");
    expect(rows[2]).not.toHaveTextContent(/Today|Tomorrow/);
    expect(rows[0]?.querySelector(".text-destructive")).not.toBeNull();
    expect(rows[2]?.querySelector(".text-destructive")).toBeNull();
  });

  it("reports when a finished task finished rather than saying that it is done", async () => {
    matchViewport(true);
    rememberToken("test-token");
    server.use(
      listOf({
        done: [
          {
            id: "t1",
            title: "Rang the office",
            status: "done",
            completed_at: Date.now() - 3 * 3_600_000,
          },
        ],
      }),
    );
    renderApp(["/tasks?view=done"]);

    const rows = within(await screen.findByRole("list", { name: "Done" })).getAllByRole("listitem");
    // The circle is already a tick, so the slot spends itself on the one fact it does not carry.
    expect(rows[0]).toHaveTextContent("3h ago");
    expect(rows[0]).not.toHaveTextContent("Done");
  });

  it("orders the day from a row's handle, and goes inert at the ends", async () => {
    matchViewport(true);
    const user = userEvent.setup();
    rememberToken("test-token");
    const moves: unknown[] = [];
    server.use(
      listOf({
        planned: [
          { id: "t1", title: "First by rank", rank: "a0" },
          { id: "t2", title: "Second by rank", rank: "a1" },
        ],
      }),
      http.patch("*/v1/tasks/:id", async ({ request, params }) => {
        moves.push({ id: params.id, ...((await request.json()) as object) });
        return HttpResponse.json(taskFixture({ id: String(params.id) }));
      }),
    );
    renderApp(["/tasks"]);

    const rowsIn = async () =>
      within(await screen.findByRole("list", { name: "Planned" })).getAllByRole("listitem");
    const second = (await rowsIn())[1];
    if (second === undefined) {
      throw new Error("Expected a second task row");
    }

    await user.click(within(second).getByRole("button", { name: "Move Second by rank" }));
    await user.click(await screen.findByRole("menuitem", { name: "Move up" }));
    // The server places a task against the neighbour it is going before, not at an index.
    await waitFor(() => expect(moves).toEqual([{ id: "t2", position: { before: "t1" } }]));

    const first = (await rowsIn())[0];
    if (first === undefined) {
      throw new Error("Expected a first task row");
    }
    await user.click(within(first).getByRole("button", { name: "Move First by rank" }));
    expect(await screen.findByRole("menuitem", { name: "Move up" })).toHaveAttribute(
      "data-disabled",
    );
  });

  it("plans a task for a day other than today, from the row's own menu", async () => {
    matchViewport(true);
    const user = userEvent.setup();
    rememberToken("test-token");
    const patches: unknown[] = [];
    server.use(
      listOf({ backlog: [{ id: "t1", title: "Ring the office" }] }),
      http.patch("*/v1/tasks/:id", async ({ request, params }) => {
        patches.push({ id: params.id, ...((await request.json()) as object) });
        return HttpResponse.json(taskFixture({ id: String(params.id) }));
      }),
    );
    renderApp(["/tasks?view=backlog"]);

    const list = await screen.findByRole("list", { name: "Backlog" });
    await user.pointer({
      target: within(list).getAllByRole("link")[0] as HTMLElement,
      keys: "[MouseRight]",
    });
    await user.click(await screen.findByRole("menuitem", { name: "Plan for a day..." }));
    await user.click(await screen.findByRole("button", { name: "Tomorrow" }));

    // The workspace owns what today is, so tomorrow counts from its day rather than the clock,
    // and the task joins the end of that day because an order is the planner's to decide.
    await waitFor(() =>
      expect(patches).toEqual([{ id: "t1", planned_for: "2026-12-20", position: "end" }]),
    );
  });

  it("reads another day's plan from the day nav, asking the server for that date", async () => {
    matchViewport(true);
    const user = userEvent.setup();
    rememberToken("test-token");
    const dates: (string | null)[] = [];
    server.use(
      http.get("*/v1/tasks", ({ request }) => {
        const url = new URL(request.url);
        if ((url.searchParams.get("view") ?? "planned") === "planned") {
          dates.push(url.searchParams.get("date"));
        }
        return HttpResponse.json(taskList([{ id: "t1", title: "Reply to the landlord" }]));
      }),
    );
    renderApp(["/tasks"]);

    await screen.findByRole("list", { name: "Planned" });
    // The workspace's own day needs no saying, so today's plan is the request every other screen
    // already shares rather than a second one keyed by date.
    expect(dates).toContain(null);

    await user.click(screen.getByRole("button", { name: "The day after" }));
    await waitFor(() => expect(dates).toContain("2026-12-20"));
    expect(screen.queryByRole("button", { name: "Today" })).not.toBeInTheDocument();

    // Coming back needs no request: today was read under the key every screen shares, so the
    // cache answers and the control is simply named for the day again.
    await user.click(screen.getByRole("button", { name: "The day before" }));
    expect(await screen.findByRole("button", { name: "Today" })).toBeInTheDocument();
  });

  it("shows a planned task's cue in place of its next action", async () => {
    matchViewport(true);
    rememberToken("test-token");
    server.use(
      listOf({
        planned: [
          {
            id: "t1",
            title: "Reply to the landlord",
            next_action: "Open the letter",
            trigger: "I sit down with coffee",
          },
        ],
      }),
    );
    renderApp(["/tasks"]);

    const rows = within(await screen.findByRole("list", { name: "Planned" })).getAllByRole(
      "listitem",
    );
    // The day is read for when each thing starts, which is the one fact the panel does not
    // already have a line for.
    expect(rows[0]).toHaveTextContent("I sit down with coffee");
    expect(rows[0]).not.toHaveTextContent("Open the letter");
  });

  it("takes a task off the day and writes a cue, both from the row's menu", async () => {
    matchViewport(true);
    const user = userEvent.setup();
    rememberToken("test-token");
    const patches: unknown[] = [];
    server.use(
      listOf({
        planned: [{ id: "t1", title: "Reply to the landlord", planned_for: "2026-12-19" }],
      }),
      http.patch("*/v1/tasks/:id", async ({ request, params }) => {
        patches.push({ id: params.id, ...((await request.json()) as object) });
        return HttpResponse.json(taskFixture({ id: String(params.id) }));
      }),
    );
    renderApp(["/tasks"]);

    const list = await screen.findByRole("list", { name: "Planned" });
    await user.pointer({
      target: within(list).getAllByRole("link")[0] as HTMLElement,
      keys: "[MouseRight]",
    });
    await user.click(await screen.findByRole("menuitem", { name: "Set a cue..." }));
    await user.type(
      await screen.findByRole("textbox", { name: "Cue for Reply to the landlord" }),
      "after lunch",
    );
    // The dialog carries its own control, so Enter is not the only way out of it.
    await user.click(screen.getByRole("button", { name: "Save the cue" }));
    await waitFor(() => expect(patches).toEqual([{ id: "t1", trigger: "after lunch" }]));

    await user.pointer({
      target: within(await screen.findByRole("list", { name: "Planned" })).getAllByRole(
        "link",
      )[0] as HTMLElement,
      keys: "[MouseRight]",
    });
    await user.click(await screen.findByRole("menuitem", { name: "Take off the day" }));
    await waitFor(() =>
      expect(patches).toEqual([
        { id: "t1", trigger: "after lunch" },
        { id: "t1", planned_for: null },
      ]),
    );
  });

  it("completes a task and drops one, and offers reopen only where it applies", async () => {
    matchViewport(true);
    const user = userEvent.setup();
    rememberToken("test-token");
    const calls: string[] = [];
    server.use(
      listOf({ planned: [{ id: "t1", title: "Reply to the landlord" }] }),
      http.post("*/v1/tasks/:id/:action", ({ params }) => {
        calls.push(`${params.action} ${params.id}`);
        return HttpResponse.json(taskFixture({ id: String(params.id), status: "done" }));
      }),
    );
    renderApp(["/tasks"]);

    const rows = within(await screen.findByRole("list", { name: "Planned" })).getAllByRole(
      "listitem",
    );
    const row = rows[0];
    if (row === undefined) {
      throw new Error("Expected a task row");
    }

    await user.click(within(row).getByRole("button", { name: "Complete Reply to the landlord" }));
    await waitFor(() => expect(calls).toEqual(["complete t1"]));
    expect(await screen.findByText("Task completed.")).toBeInTheDocument();

    await user.pointer({ target: within(row).getByRole("link"), keys: "[MouseRight]" });
    await user.click(await screen.findByRole("menuitem", { name: "Cancel task" }));
    await waitFor(() => expect(calls).toEqual(["complete t1", "drop t1"]));

    // Reopen belongs to the Done view, where a finished task is what you are looking at.
    expect(screen.queryByRole("menuitem", { name: "Reopen" })).not.toBeInTheDocument();
  });

  it("promotes a draft, which is the one place a first step is demanded", async () => {
    matchViewport(true);
    const user = userEvent.setup();
    rememberToken("test-token");
    const calls: string[] = [];
    server.use(
      listOf({ drafts: [{ id: "d1", title: "Half an idea", status: "draft" }] }),
      http.post("*/v1/tasks/:id/:action", ({ params }) => {
        calls.push(`${params.action} ${params.id}`);
        return HttpResponse.json(
          { title: "Conflict", status: 409, detail: "The task needs a first step." },
          { status: 409 },
        );
      }),
    );
    renderApp(["/tasks?view=drafts"]);

    await user.click(await screen.findByRole("button", { name: "Promote Half an idea" }));

    await waitFor(() => expect(calls).toEqual(["promote d1"]));
    expect(await screen.findByText("The task needs a first step.")).toBeInTheDocument();
  });

  it("says each empty view is empty in its own words", async () => {
    matchViewport(true);
    rememberToken("test-token");
    server.use(listOf({}));
    renderApp(["/tasks?view=backlog"]);

    expect(await screen.findByText("The backlog is empty")).toBeInTheDocument();
  });

  it("opens a task in a panel rather than over the list, and Escape closes it", async () => {
    matchViewport(true);
    const user = userEvent.setup();
    rememberToken("test-token");
    server.use(
      listOf({ planned: [{ id: "t1", title: "Reply to the landlord" }] }),
      http.get("*/v1/tasks/:id", ({ params }) =>
        HttpResponse.json(taskFixture({ id: String(params.id), title: "Reply to the landlord" })),
      ),
      http.get("*/v1/tasks/:id/steps", () => HttpResponse.json({ steps: [] })),
    );
    const { router } = renderApp(["/tasks"]);

    const list = await screen.findByRole("list", { name: "Planned" });
    await user.click(within(list).getByRole("link", { name: /Reply to the landlord/ }));

    await waitFor(() => expect(router.state.location.search).toBe("?task=t1"));
    expect(await screen.findByRole("region", { name: "Details" })).toBeInTheDocument();
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();

    await user.keyboard("{Escape}");
    await waitFor(() => expect(router.state.location.search).toBe(""));
  });
});

describe("selecting tasks", () => {
  it("starts the mode from a row's menu and spends the status slot on the box", async () => {
    matchViewport(true);
    rememberToken("test-token");
    server.use(
      listOf({
        planned: [
          { id: "t1", title: "Reply to the landlord" },
          { id: "t2", title: "Book the train" },
        ],
      }),
    );
    const user = userEvent.setup();
    renderApp(["/tasks"]);

    const list = await screen.findByRole("list", { name: "Planned" });
    expect(within(list).queryAllByRole("checkbox")).toHaveLength(0);
    expect(
      within(list).getByRole("button", { name: "Complete Reply to the landlord" }),
    ).toBeInTheDocument();

    // A right-click is the pointer's door into the row's actions, and Select is the first of them.
    await user.pointer({
      target: within(list).getAllByRole("link")[0] as HTMLElement,
      keys: "[MouseRight]",
    });
    await user.click(await screen.findByRole("menuitem", { name: "Select" }));

    expect(await screen.findByText("1 selected")).toBeInTheDocument();
    expect(within(list).getAllByRole("checkbox")).toHaveLength(2);
    // The box takes the slot the completion circle was in, so the row keeps its geometry.
    expect(
      within(list).queryByRole("button", { name: "Complete Reply to the landlord" }),
    ).not.toBeInTheDocument();
  });

  it("plans every held task for one chosen day", async () => {
    matchViewport(true);
    rememberToken("test-token");
    const patches: unknown[] = [];
    server.use(
      listOf({
        backlog: [
          { id: "t1", title: "Ring the office" },
          { id: "t2", title: "Post the form" },
        ],
      }),
      http.patch("*/v1/tasks/:id", async ({ request, params }) => {
        patches.push({ id: params.id, ...((await request.json()) as object) });
        return HttpResponse.json(taskFixture({ id: String(params.id) }));
      }),
    );
    const user = userEvent.setup();
    renderApp(["/tasks?view=backlog"]);

    const list = await screen.findByRole("list", { name: "Backlog" });
    await user.pointer({
      target: within(list).getAllByRole("link")[0] as HTMLElement,
      keys: "[MouseRight]",
    });
    await user.click(await screen.findByRole("menuitem", { name: "Select" }));
    await user.click(await screen.findByRole("button", { name: "Select all" }));
    await user.click(screen.getByRole("button", { name: "Move to a day" }));
    await user.click(await screen.findByRole("button", { name: "Next week" }));

    // One request per row, settled rather than raced, so the second cannot hide the first.
    await waitFor(() => expect(patches).toHaveLength(2));
    expect(patches).toEqual(
      expect.arrayContaining([
        { id: "t1", planned_for: "2026-12-26", position: "end" },
        { id: "t2", planned_for: "2026-12-26", position: "end" },
      ]),
    );
  });

  it("completes every held task in one go", async () => {
    matchViewport(true);
    rememberToken("test-token");
    const calls: string[] = [];
    server.use(
      listOf({
        planned: [
          { id: "t1", title: "Reply to the landlord" },
          { id: "t2", title: "Book the train" },
        ],
      }),
      http.post("*/v1/tasks/:id/:action", ({ params }) => {
        calls.push(`${params.action} ${params.id}`);
        return HttpResponse.json(taskFixture({ id: String(params.id), status: "done" }));
      }),
    );
    const user = userEvent.setup();
    renderApp(["/tasks"]);

    const list = await screen.findByRole("list", { name: "Planned" });
    await user.pointer({
      target: within(list).getAllByRole("link")[0] as HTMLElement,
      keys: "[MouseRight]",
    });
    await user.click(await screen.findByRole("menuitem", { name: "Select" }));
    await user.click(await screen.findByRole("checkbox", { name: "Select Book the train" }));

    expect(await screen.findByText("2 selected")).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Complete selected" }));

    await waitFor(() => expect(calls.sort()).toEqual(["complete t1", "complete t2"]));
    expect(await screen.findByText("2 tasks completed.")).toBeInTheDocument();
  });
});
